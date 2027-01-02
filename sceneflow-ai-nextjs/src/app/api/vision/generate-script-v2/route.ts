import { NextRequest, NextResponse, after } from 'next/server'
import Project from '../../../../models/Project'
import GenerationJob from '@/models/GenerationJob'
import {
  cancelActiveJobsForProject,
  createGenerationJob,
  findActiveJob,
  notifyUser,
  updateGenerationJob,
} from '@/lib/jobs/jobService'
import {
  buildScriptChunkPlanSignature,
  isActiveScriptGenerationJobFresh,
  prioritizeFirstSceneChunk,
  restoreCompletedChunksFromCheckpoint,
} from '@/lib/script/scriptGenerationCheckpoint'
import { sequelize } from '../../../../config/database'
import { v4 as uuidv4 } from 'uuid'
import { toCanonicalName, generateAliases } from '@/lib/character/canonical'
import { buildCharacterDialogueExamples } from '@/lib/character/characterNamingPrompt'
import { SubscriptionService } from '../../../../services/SubscriptionService'
import { quoteScriptGenerationCredits } from '@/lib/credits/quoteGenerationCredits'
import { resolveActiveUserTier } from '@/lib/credits/resolveUserTier'
import { runScriptQA, autoFixScript } from '@/lib/script/qualityAssurance'
import { generateText, generateTextCacheAware } from '@/lib/vertexai/gemini'
import { getScriptGenerationModel, type GeminiThinkingLevel } from '@/lib/config/modelConfig'
import { buildVoiceFingerprintPromptBlock } from '@/lib/blueprint/continuityManifest'
import {
  buildProductionStrategyPromptBlock,
  resolveProductionStrategyFromMetadata,
  type ProductionStrategyProfile,
} from '@/lib/production/productionStrategy'
import { buildScriptKlingActionEscalationBlock } from '@/lib/script/klingActionDirectives'
import {
  createEmptyContinuityLedger,
  formatContinuityLedgerBlock,
  selectAdaptiveThinkingLevelForChunk,
  updateContinuityLedgerDeterministic,
  type ContinuityLedger,
} from '@/lib/script/continuityLedger'
import { getSettingsForFormat, getScriptProgressStatuses, buildScriptConstraintPrompt } from '@/lib/script/scriptGenerationRules'
import {
  extractBlueprintBeats,
  formatBlueprintBeatsForPrompt,
  formatDecompositionPromptBlock,
  planSceneDecomposition,
  renumberScenes,
  splitOversizedScenes,
  MAX_BEATS_PER_SCENE,
  TARGET_BEATS_PER_SCENE,
  TARGET_SCENE_SECONDS,
  type SceneDecompositionPlan,
} from '@/lib/script/sceneDecomposition'
import {
  buildFallbackSceneChunks,
  buildSceneChunks,
  halveChunk,
  summarizeChunkYield,
  type SceneChunk,
} from '@/lib/script/sceneChunkPlan'
import {
  consolidateFragmentedScenes,
  consolidateToTargetCount,
} from '@/lib/script/sceneConsolidation'
import { runWithConcurrencyLimit } from '@/lib/utils/concurrency'
import { resolveContentIntentFromMetadata, buildPacingPhilosophyBlock } from '@/lib/content/contentIntent'
import { migrateProjectToSegmented } from '@/lib/script/migrateToSegmented'
import { normalizeDialogueToProductionLineTargets } from '@/lib/script/segmentScript'
import { MAX_SCENE_MOVEMENTS } from '@/lib/script/sceneMovements'
import { MAX_BEATS_PER_MUSIC_CUE, MAX_MUSIC_CUES } from '@/lib/script/sceneMusicCues'
import {
  ensureSceneBeats,
  embedCharacterIdsInSceneBeats,
  migrateProjectToBeats,
  migrateProjectBeatsToStartFrameOnly,
} from '@/lib/script/beatMigration'
import {
  creditLinesJsonForPrompt,
  ensureCinematicBookends,
} from '@/lib/script/cinematicBookends'
import { ensureEstablishingShotsAcrossScenes } from '@/lib/script/establishingShots'
import { readFilmingStyleFromMetadata } from '@/lib/script/filmingStyle'
import {
  formatScoreBiblePromptBlock,
  resolveFilmScoreBible,
  type FilmScoreBible,
} from '@/lib/audio/scoreBible'
import { isUnconfirmedScriptShrink } from '@/lib/script/scriptShrinkGuard'
import {
  buildBeatDirectionPromptBlock,
  buildBeatDirectionSchemaExample,
  buildBeatTimelineNarrationRules,
  buildNarrationPromptSection,
  buildNarrationSchemaExample,
  enforceNarrationPolicyOnScenes,
  resolveNarrationPolicy,
  type NarrationPolicy,
} from '@/lib/script/narrationPolicy'
import { adaptPromptForLyria, LYRIA_MUSIC_PROMPT_RULES } from '@/lib/audio/lyriaPromptAdapter'
import { loadContinuityContextForProject } from '@/lib/series/continuityContext'
import { resolveStoryLocale } from '@/i18n/server/storyLocale'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'
import { DIALOGUE_PERFORMANCE_DIRECTION_RULES } from '@/lib/prompts/dialoguePerformanceDirection'
import {
  buildFoundationPromptBlock,
  getArtStylePresetName,
  resolveVariantArtStyle,
  resolveVariantAspectRatio,
} from '@/lib/treatment/blueprintFoundation'
import {
  buildLongformScriptLengthBlock,
  buildScriptCraftPromptBlock,
} from '@/lib/script/scriptCraftPrompt'
import { buildVisionPhaseContinuityFromVariant } from '@/lib/blueprint/blueprintContinuity'
import { extractCharactersFromScenes } from '@/lib/character/detection'
import {
  characterNeedsBaselineEnrichment,
  isPoisonedPlaceholderImagePrompt,
} from '@/lib/character/characterIntelligence'
import { enrichEnsembleCastWithIntelligence } from '@/lib/character/characterIntelligence.server'
import { loadBlueprintARFromMetadata } from '@/lib/types/audienceResonance'
import { CreditService } from '../../../../services/CreditService'
import { BLUEPRINT_CREDITS, TEXT_CREDITS } from '@/lib/credits/creditCosts'
export const runtime = 'nodejs'
export const maxDuration = 600  // 10 minutes for large script generation (requires Vercel Pro)

export async function POST(request: NextRequest) {
  const encoder = new TextEncoder()
  let backgroundTaskPromise: Promise<void> | null = null
  let streamClosed = false

  const stream = new ReadableStream({
    async start(controller) {
      const safeEmit = (payload: Record<string, unknown>) => {
        if (streamClosed) return
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`))
        } catch {
          streamClosed = true
        }
      }
      const safeClose = () => {
        if (streamClosed) return
        streamClosed = true
        try {
          controller.close()
        } catch {
          // Ignore close after cancel
        }
      }

      const runTask = async () => {
        let scriptJobId: string | null = null
        let ownerUserId = ''
        let activeProjectId = ''
        let projectTitleForNotice = 'Your project'
        try {
          const { projectId, confirmScriptReplace } = await request.json()
          activeProjectId = projectId || ''

          if (!projectId) {
            safeEmit({
              type: 'error',
              error: 'projectId required',
            })
            safeClose()
            return
          }

          await sequelize.authenticate()
          let project = await Project.findByPk(projectId)

          if (!project) {
            safeEmit({
              type: 'error',
              error: 'Project not found',
            })
            safeClose()
            return
          }

          ownerUserId = (project as any).user_id ? String((project as any).user_id) : ''
          projectTitleForNotice = project.title || 'Your project'

          const existingStoredScenes =
            project.metadata?.visionPhase?.script?.script?.scenes ||
            project.metadata?.visionPhase?.scenes ||
            []
          const initialExistingSceneCount =
            project.metadata?.visionPhase?.scriptGenerated && Array.isArray(existingStoredScenes)
              ? existingStoredScenes.length
              : 0

          if (
            !confirmScriptReplace &&
            project.metadata?.visionPhase?.scriptGenerated === true &&
            initialExistingSceneCount > 0 &&
            !project.metadata?.visionPhase?.scriptGenerationCheckpoint
          ) {
            const existingDuration =
              Number(project.metadata?.visionPhase?.script?.totalDuration) ||
              Number(project.duration) ||
              0
            console.log(
              `[Script Gen V2] Script already generated (${initialExistingSceneCount} scenes) for project ${projectId}; skipping duplicate generation.`
            )
            safeEmit({
              type: 'complete',
              totalScenes: initialExistingSceneCount,
              totalDuration: existingDuration,
              partial: false,
              expectedScenes: initialExistingSceneCount,
              projectId,
              alreadyGenerated: true,
            })
            safeClose()
            return
          }

          // If a background script_generation job is already actively running for
          // this project (e.g. the user reloaded the page mid-generation), attach
          // to that running job instead of starting a duplicate run from Scene 1.
          if (ownerUserId && !confirmScriptReplace) {
            try {
              const existingJob = await findActiveJob({
                userId: ownerUserId,
                projectId,
                jobType: 'script_generation',
              })
              if (existingJob && isActiveScriptGenerationJobFresh(existingJob)) {
                console.log(
                  `[Script Gen V2] Re-attaching to active script_generation job ${existingJob.id} for project ${projectId}`
                )
                const attachStart = Date.now()
                let lastPersistedScenes = 0
                while (!streamClosed && Date.now() - attachStart < 580_000) {
                  const latest = await GenerationJob.findByPk(existingJob.id)
                  if (!latest) break
                  const payload = (latest.payload ?? {}) as Record<string, any>
                  if (latest.status === 'completed') {
                    const result = (latest.result ?? {}) as Record<string, any>
                    const totalScenes = Number(result.totalScenes ?? payload.totalScenes ?? 0)
                    const totalDuration = Number(result.totalDuration ?? 0)
                    safeEmit({
                      type: 'complete',
                      totalScenes,
                      totalDuration,
                      partial: false,
                      expectedScenes: totalScenes,
                      projectId,
                      jobId: latest.id,
                      ...(result.sceneLimitWarning ? { sceneLimitWarning: result.sceneLimitWarning } : {}),
                    })
                    safeClose()
                    return
                  }
                  if (latest.status === 'failed' || latest.status === 'cancelled') {
                    safeEmit({
                      type: 'error',
                      error: latest.error || 'Script generation failed',
                    })
                    safeClose()
                    return
                  }
                  if (!isActiveScriptGenerationJobFresh(latest)) {
                    console.warn(
                      `[Script Gen V2] Attached job ${latest.id} became stale; taking over from checkpoint`
                    )
                    break
                  }
                  const persistedScenesCount = Number(payload.persistedScenesCount ?? 0)
                  if (persistedScenesCount > lastPersistedScenes) {
                    const eventType = lastPersistedScenes === 0 ? 'first-scene-ready' : 'scenes-updated'
                    lastPersistedScenes = persistedScenesCount
                    safeEmit({
                      type: eventType,
                      scenesGenerated: Number(payload.scenesGenerated ?? persistedScenesCount),
                      persistedScenesCount,
                      totalScenes: Number(payload.totalScenes ?? 0),
                      progress: Number(latest.progress ?? 15),
                      jobId: latest.id,
                    })
                  }
                  safeEmit({
                    type: 'progress',
                    status: payload.status || 'Writing scenes in background...',
                    batch: Number(payload.batch ?? 1),
                    scenesGenerated: Number(payload.scenesGenerated ?? 0),
                    totalScenes: Number(payload.totalScenes ?? 0),
                    elapsedSeconds: Number(payload.elapsedSeconds ?? Math.floor((Date.now() - attachStart) / 1000)),
                    estimatedRemainingSeconds: Number(payload.estimatedRemainingSeconds ?? 45),
                    progress: Number(latest.progress ?? 15),
                    jobId: latest.id,
                  })
                  await new Promise((r) => setTimeout(r, 2000))
                }
                if (streamClosed) {
                  return
                }
              }
              if (existingJob) {
                await cancelActiveJobsForProject({
                  userId: ownerUserId,
                  projectId,
                  jobType: 'script_generation',
                }).catch(() => {})
              }
            } catch (attachErr) {
              console.warn('[Script Gen V2] Active job check failed (continuing):', attachErr)
            }
          } else if (ownerUserId && confirmScriptReplace) {
            await cancelActiveJobsForProject({
              userId: ownerUserId,
              projectId,
              jobType: 'script_generation',
            }).catch(() => {})
          }

          // Claim the active script_generation job slot immediately so concurrent
          // duplicate requests cannot race through the 1–3s setup window before
          // chunk execution begins.
          if (ownerUserId) {
            try {
              const { job } = await createGenerationJob({
                userId: ownerUserId,
                projectId,
                jobType: 'script_generation',
                payload: {
                  projectTitle: projectTitleForNotice,
                  totalScenes: 0,
                  scenesGenerated: 0,
                  persistedScenesCount: 0,
                  batch: 1,
                  totalBatches: 1,
                  status: 'Analyzing story structure...',
                },
                dispatch: false,
              })
              scriptJobId = job.id
              await updateGenerationJob(job.id, {
                status: 'processing',
                progress: 5,
              })
            } catch (jobErr) {
              console.warn('[Script Gen V2] Non-blocking job creation failed:', jobErr)
            }
          }

        // Retry logic for intermittent cold-start issues where metadata may not
        // be fully hydrated on first load (Vercel serverless connection pool timing)
        let treatment = project.metadata?.filmTreatmentVariant
        if (!treatment) {
          console.warn('[Script Gen V2] Film treatment not found on first load, retrying...', {
            projectId,
            hasMetadata: !!project.metadata,
            metadataKeys: project.metadata ? Object.keys(project.metadata) : [],
            hasVisionPhase: !!project.metadata?.visionPhase,
          })
          
          // Retry up to 2 times with increasing delay
          for (let retry = 1; retry <= 2; retry++) {
            await new Promise(resolve => setTimeout(resolve, retry * 1000))
            
            // Force fresh DB read
            project = await Project.findByPk(projectId, {
              rejectOnEmpty: false,
            })
            
            treatment = project?.metadata?.filmTreatmentVariant
            if (treatment) {
              console.log(`[Script Gen V2] Film treatment found on retry ${retry}`)
              break
            }
            console.warn(`[Script Gen V2] Retry ${retry}/2: still no film treatment`, {
              hasMetadata: !!project?.metadata,
              metadataKeys: project?.metadata ? Object.keys(project.metadata) : [],
            })
          }
          
          if (!treatment) {
            console.error('[Script Gen V2] Film treatment not found after 2 retries', {
              projectId,
              hasMetadata: !!project?.metadata,
              metadataKeys: project?.metadata ? Object.keys(project.metadata) : [],
              hasFilmTreatment: !!project?.metadata?.filmTreatment,
              hasVisionPhase: !!project?.metadata?.visionPhase,
            })
            safeEmit({
              type: 'error',
              error: 'No film treatment found. Please go back to Blueprint and generate a Film Treatment first, then return to Production.',
            })
            safeClose()
            return
          }
        } else {
          console.log('[Script Gen V2] Film treatment found on first load', {
            projectId,
            treatmentTitle: treatment.title,
            hasSynopsis: !!treatment.synopsis,
            hasBeats: !!treatment.beats || !!treatment.story_beats,
          })
        }

        // Simple duration-based safety cap (no scene-count prescriptions)
        const rawDuration = project.duration || 300
        const projectFormat = treatment.format || project.metadata?.format || 'short-film'
        const contentIntent =
          project.metadata?.contentIntent ||
          resolveContentIntentFromMetadata({ format: projectFormat, genre: treatment.genre })
        
        // Duration validation: cap based on format to prevent unreasonable generation times
        // Short films: max 40 min (2400s), Features: max 180 min (10800s)
        const maxDurationByFormat: Record<string, number> = {
          'short-film': 2400,      // 40 minutes max
          'feature': 10800,        // 180 minutes max
          'pilot': 3600,           // 60 minutes max
          'series-episode': 3600,  // 60 minutes max
          'commercial': 180,       // 3 minutes max
          'music-video': 600,      // 10 minutes max
        }
        const maxAllowedDuration = maxDurationByFormat[projectFormat] || 2400
        const duration = Math.min(rawDuration, maxAllowedDuration)
        
        if (rawDuration > maxAllowedDuration) {
          console.warn(`[Script Gen V2] Duration ${rawDuration}s exceeds max for ${projectFormat} (${maxAllowedDuration}s). Capping to ${duration}s.`)
          safeEmit({
            type: 'warning',
            message: `Duration capped from ${Math.round(rawDuration/60)} minutes to ${Math.round(duration/60)} minutes (max for ${projectFormat})`,
          })
        }
        
        // Blueprint beats (canonical: treatment.beats)
        const storyBeats = extractBlueprintBeats(treatment)
        const beatCount = storyBeats.length || 7
        const decompositionPlan: SceneDecompositionPlan =
          storyBeats.length > 0 ? planSceneDecomposition(storyBeats) : planSceneDecomposition([])

        const ABSOLUTE_MAX_SCENES = 120
        const formatTargetScenes = getSettingsForFormat(projectFormat).targetSceneCount || 40

        // The chunk plan decides how many scenes each Blueprint beat gets, and
        // generation asks for that many per call. Leaving the count to prompt
        // prose let the model collapse a 10-minute beat into one scene, because
        // the full script never fit in a single response's token budget.
        const chunkPlan =
          decompositionPlan.entries.length > 0
            ? buildSceneChunks(decompositionPlan, storyBeats)
            : buildFallbackSceneChunks(Math.min(ABSOLUTE_MAX_SCENES, formatTargetScenes))
        const plannedScenes = chunkPlan.totalScenes
        const plannedScenesByBeatIndex: Record<number, number> = {}
        for (const entry of decompositionPlan.entries) {
          plannedScenesByBeatIndex[entry.index] = entry.targetScenes
        }

        console.log(
          `[Script Gen V2] Format: ${projectFormat}, Duration: ${duration}s, Blueprint beats: ${beatCount}, planned scenes: ${plannedScenes}`
        )
        console.log(
          `[Script Gen V2] Chunked generation: ${chunkPlan.chunks.length} call(s) — ${chunkPlan.chunks
            .map((c) => `beat ${c.blueprintBeatIndex === null ? '-' : c.blueprintBeatIndex + 1}:${c.sceneCount}`)
            .join(', ')}`
        )
        
        // Check scene limits for user's subscription tier
        let subscriptionMaxScenes: number | null = null
        try {
          const userId = (project as any).user_id
          if (userId) {
            const sceneLimits = await SubscriptionService.checkSceneLimits(userId, projectId)
            if (sceneLimits.maxScenes !== null) {
              subscriptionMaxScenes = sceneLimits.maxScenes
              console.log(`[Script Gen V2] User subscription scene limit: ${sceneLimits.maxScenes}`)
            }
          }
        } catch (error) {
          // If limit check fails, log but don't block generation (fail open)
          console.warn('[Script Gen V2] Scene limit check failed:', error)
        }

        // Load existing characters & continuity references - defer alias generation for memory optimization
        let existingCharacters = (project.metadata?.visionPhase?.characters || []).map((c: any) => ({
          ...c,
          id: c.id || uuidv4(),
          name: toCanonicalName(c.name || c.displayName || '') // Normalize to canonical format
        }))

        const existingLocRefs = project.metadata?.visionPhase?.references?.locationReferences || []
        const existingObjRefs = project.metadata?.visionPhase?.references?.objectReferences || []
        const existingNameSet = new Set(
          existingCharacters.map((c: any) => normalizeCharacterName(c.name || '')).filter(Boolean)
        )
        const hasUnsyncedTreatmentCast =
          Array.isArray(treatment.character_descriptions) &&
          treatment.character_descriptions.some((tc: any) => {
            const norm = normalizeCharacterName(tc?.name || '')
            if (!norm) return false
            if (!existingNameSet.has(norm)) return true
            const prev = existingCharacters.find(
              (ec: any) => normalizeCharacterName(ec.name || '') === norm
            )
            return Boolean(prev && characterNeedsBaselineEnrichment(prev))
          })
        const needsContinuitySync =
          hasUnsyncedTreatmentCast ||
          (existingLocRefs.length === 0 && Array.isArray(treatment.scene_descriptions) && treatment.scene_descriptions.length > 0) ||
          (existingObjRefs.length === 0 && Array.isArray(treatment.prop_descriptions) && treatment.prop_descriptions.length > 0)

        if (needsContinuitySync) {
          const syncedContinuity = buildVisionPhaseContinuityFromVariant(
            treatment,
            project.metadata?.visionPhase
          )
          if (syncedContinuity.characters.length > 0) {
            const syncedByNorm = new Set(
              syncedContinuity.characters.map((c: any) => normalizeCharacterName(c.name || ''))
            )
            const preservedExtras = existingCharacters.filter(
              (ec: any) => !syncedByNorm.has(normalizeCharacterName(ec.name || ''))
            )
            existingCharacters = [
              ...syncedContinuity.characters.map((c: any) => ({
                ...c,
                id: c.id || uuidv4(),
                name: toCanonicalName(c.name || ''),
                version: c.version || 1,
                lastModified: c.lastModified || new Date().toISOString(),
                referenceImage: c.referenceImage || null,
                generating: false,
              })),
              ...preservedExtras,
            ]
          }

          await project.update({
            metadata: {
              ...project.metadata,
              visionPhase: {
                ...(project.metadata?.visionPhase || {}),
                characters: existingCharacters,
                references: syncedContinuity.references,
              },
            },
          })

          console.log(
            `[Script Gen V2] Auto-synced Continuity from Film Treatment: ${existingCharacters.length} cast, ${syncedContinuity.references.locationReferences.length} locations, ${syncedContinuity.references.objectReferences.length} props`
          )
        }

        // ============================================================
        // CHUNKED GENERATION: one call per Blueprint beat slice
        // ============================================================
        let allScenes: any[] = []
        
        // Time-based progress tracking
        const generationStartTime = Date.now()
        // Bookends are appended after generation, so the client's total includes them.
        const expectedTotalScenes = plannedScenes + 2

        // Send initial progress
        safeEmit({
          type: 'progress',
          status: 'Analyzing story structure...',
          batch: 1,
          scenesGenerated: 0,
          totalScenes: expectedTotalScenes,
          elapsedSeconds: 0,
          estimatedRemainingSeconds: 60, // Conservative initial estimate
        })

        console.log(
          `[Script Gen V2] Starting chunked generation for ${duration}s film: ${plannedScenes} planned scenes across ${beatCount} Blueprint beats`
        )

        const narrationPolicy = resolveNarrationPolicy({
          format: projectFormat,
          treatment,
          contentIntent,
        })
        console.log(`[Script Gen V2] Narration policy: mode=${narrationPolicy.mode}, allowPerScene=${narrationPolicy.allowPerSceneNarration}`)

        // Load series continuity context if this project belongs to a series
        let seriesContinuityBlock = ''
        let referenceCatalogBlock = ''
        if ((project as any).series_id) {
          try {
            const continuityCtx = await loadContinuityContextForProject(project)
            if (continuityCtx) {
              seriesContinuityBlock = continuityCtx.continuityPromptBlock
              console.log(
                `[Script Gen V2] Series continuity loaded: Ep ${continuityCtx.currentEpisodeNumber}/${continuityCtx.totalEpisodes}, ${continuityCtx.activeStoryThreads.length} active threads`
              )
            }
          } catch (err) {
            console.warn('[Script Gen V2] Failed to load series continuity context:', err)
          }
        }

        try {
          const userId = (project as any).user_id
          if (userId && projectId) {
            const { loadProjectReferenceCatalog } = await import('@/lib/referenceLibrary/catalogLoader')
            const { formatReferenceCatalogForPrompt } = await import('@/lib/referenceLibrary/projection')
            const catalog = await loadProjectReferenceCatalog(projectId, userId)
            if (
              catalog.characters.length + catalog.locations.length + catalog.props.length >
              0
            ) {
              referenceCatalogBlock = formatReferenceCatalogForPrompt(catalog)
            }
          }
        } catch (err) {
          console.warn('[Script Gen V2] Failed to load reference catalog:', err)
        }
        
        // Dialogue and narration are performed by TTS, so the script has to be
        // written in the language the treatment is in.
        const { storyLocale, properNouns } = await resolveStoryLocale({
          projectId,
          userIdOrEmail: (project as any).user_id,
        })

        let standaloneRefs: {
          locationReferences?: any[]
          objectReferences?: any[]
        } | undefined
        if (!referenceCatalogBlock) {
          const visionRefs = ((project as any).metadata?.visionPhase?.references || {}) as Record<string, any>
          if (
            Array.isArray(visionRefs.locationReferences) ||
            Array.isArray(visionRefs.objectReferences)
          ) {
            standaloneRefs = {
              locationReferences: Array.isArray(visionRefs.locationReferences)
                ? visionRefs.locationReferences
                : undefined,
              objectReferences: Array.isArray(visionRefs.objectReferences)
                ? visionRefs.objectReferences
                : undefined,
            }
          }
        }

        const productionStrategy = resolveProductionStrategyFromMetadata(project.metadata)
        const filmingStyle = readFilmingStyleFromMetadata(project.metadata)
        const scoreBible = resolveFilmScoreBible({
          scoreBible: treatment?.scoreBible ?? project.metadata?.visionPhase?.scoreBible,
          genre: treatment?.genre,
          tone: treatment?.tone,
          format: projectFormat,
          characters: existingCharacters,
        })

        // Story context is identical for every chunk, so build it once.
        const sharedContext = buildSharedScriptContext(
          treatment,
          duration,
          existingCharacters,
          storyBeats,
          projectFormat,
          contentIntent,
          narrationPolicy,
          seriesContinuityBlock,
          localeDirective(storyLocale, {
            properNouns: buildProperNounGlossary(
              { characters: existingCharacters ?? [] },
              properNouns
            ),
          }),
          referenceCatalogBlock,
          decompositionPlan,
          standaloneRefs,
          productionStrategy,
          scoreBible
        )

        let sceneLimitWarning: { generated: number; allowed: number } | null = null
        // Split the first beat chunk so Scene 1 generates quickly on its own
        // (~5–8s) with the processing overlay, then hands off the remaining
        // scenes to background generation so the user can review immediately.
        const prioritizedChunks = prioritizeFirstSceneChunk(chunkPlan.chunks)
        const planSignature = buildScriptChunkPlanSignature(prioritizedChunks)
        const restored = confirmScriptReplace
          ? { completedChunks: {} as Record<number, any[]>, restoredChunksCount: 0, restoredScenesCount: 0 }
          : restoreCompletedChunksFromCheckpoint(
              project.metadata?.visionPhase?.scriptGenerationCheckpoint,
              planSignature,
              prioritizedChunks.length
            )

        const completedChunks: Record<number, any[]> = { ...restored.completedChunks }
        let scenesGenerated = restored.restoredScenesCount
        let chunksDone = restored.restoredChunksCount
        let persistedScenesCount = 0
        let firstSceneReadyEmitted = false

        if (restored.restoredChunksCount > 0) {
          console.log(
            `[Script Gen V2] Resuming from checkpoint: ${restored.restoredChunksCount}/${prioritizedChunks.length} chunks (${restored.restoredScenesCount}/${expectedTotalScenes} scenes) already completed`
          )
        }

        projectTitleForNotice = treatment.title || project.title || 'Your project'

        const treatmentForBookends = {
          title: treatment.title,
          logline: treatment.logline,
          genre: treatment.genre,
          tone: treatment.tone,
          author_writer: treatment.author_writer,
        }
        const cachedTitleScene = ensureCinematicBookends([], treatmentForBookends, {
          includeOutro: false,
        }).scenes[0]

        const buildPartialScriptVisionPhase = (currentMeta: Record<string, any>) => {
          const orderedIndices = Object.keys(completedChunks)
            .map((k) => Number(k))
            .filter((n) => Number.isInteger(n) && n >= 0)
            .sort((a, b) => a - b)
          let partialScenes: any[] = orderedIndices.flatMap((idx) =>
            Array.isArray(completedChunks[idx]) ? completedChunks[idx] : []
          )
          if (partialScenes.length === 0) return null

          partialScenes = partialScenes.map((scene: any) =>
            ensureSceneBeats(scene as Record<string, unknown>)
          )
          partialScenes = partialScenes.map((scene: any) => ({
            ...scene,
            dialogue: normalizeDialogueToProductionLineTargets(
              Array.isArray(scene?.dialogue) ? scene.dialogue : []
            ),
          }))

          if (projectFormat !== 'podcast') {
            const establishingResult = ensureEstablishingShotsAcrossScenes(
              partialScenes as Record<string, unknown>[],
              {
                allowExceedMaxBeats: true,
                policy: filmingStyle?.establishingShots,
              }
            )
            if (establishingResult.injectedCount > 0 || establishingResult.taggedCount > 0) {
              partialScenes = establishingResult.scenes.map((scene) =>
                ensureSceneBeats(scene as Record<string, unknown>)
              )
            }
          }

          const partialSplit = splitOversizedScenes(partialScenes as Record<string, unknown>[])
          partialScenes = renumberScenes(partialSplit.scenes)
          const partialBookends = ensureCinematicBookends(partialScenes, treatmentForBookends, {
            includeOutro: false,
            cachedTitleScene,
          })
          partialScenes = enforceNarrationPolicyOnScenes(partialBookends.scenes, narrationPolicy)

          const includeNarratorChars =
            narrationPolicy.allowNarration || narrationPolicy.blueprintHasNarrator
          const dialogueChars = extractCharacters(partialScenes, includeNarratorChars)
          const existingCharNamesNormalized = existingCharacters.map((c: any) =>
            normalizeCharacterName(c.name || '')
          )
          const newChars = dialogueChars.filter(
            (c: any) => !existingCharNamesNormalized.includes(normalizeCharacterName(c.name || ''))
          )
          const partialCharacters = [
            ...existingCharacters,
            ...newChars.map((c: any) => ({
              ...c,
              id: uuidv4(),
              name: toCanonicalName(c.name || ''),
              role: c.role || 'supporting',
              referenceImage: null,
              generating: false,
            })),
          ]

          const scenesWithIds = partialScenes.map((scene: any) => {
            const withDialogue = {
              ...scene,
              dialogue: scene.dialogue?.map((d: any) => {
                if (!d.character) return d
                const normalizedDialogueName = toCanonicalName(d.character)
                const dialogueNameUpper = d.character.toUpperCase().trim()
                const matched =
                  partialCharacters.find(
                    (c: any) => toCanonicalName(c.name) === normalizedDialogueName
                  ) ||
                  partialCharacters.find(
                    (c: any) => (c.name || '').toUpperCase() === dialogueNameUpper
                  )
                return {
                  ...d,
                  character: matched ? matched.name.toUpperCase() : d.character,
                  characterId: matched?.id,
                }
              }),
            }
            return embedCharacterIdsInSceneBeats(
              ensureSceneBeats(withDialogue as Record<string, unknown>),
              partialCharacters
            )
          })

          const partialDuration = scenesWithIds.reduce(
            (sum: number, s: any) => sum + (s.duration || 0),
            0
          )
          const currentVp = (currentMeta.visionPhase || {}) as Record<string, any>
          const savedCharacters = Array.isArray(currentVp.characters) ? currentVp.characters : []
          const savedCharMap = new Map(
            savedCharacters.map((c: any) => [c.name?.toLowerCase(), c])
          )
          const mergedPartialCharacters = partialCharacters.map((newChar: any) => {
            const existingChar = savedCharMap.get(newChar.name?.toLowerCase()) as any
            if (existingChar) {
              return {
                ...newChar,
                id: existingChar.id || newChar.id,
                referenceImage: existingChar.referenceImage || newChar.referenceImage,
                voiceConfig: existingChar.voiceConfig || newChar.voiceConfig,
                appearanceDescription:
                  existingChar.appearanceDescription || newChar.appearanceDescription,
                visionDescription: existingChar.visionDescription || newChar.visionDescription,
                imageApproved: existingChar.imageApproved,
              }
            }
            return newChar
          })

          const partialScript = {
            title: treatment.title,
            logline: treatment.logline,
            script: { scenes: scenesWithIds },
            characters: mergedPartialCharacters,
            totalDuration: partialDuration,
          }

          let candidateMeta: Record<string, any> = {
            ...currentMeta,
            visionPhase: {
              ...currentVp,
              script: partialScript,
              scenes: scenesWithIds,
              characters: mergedPartialCharacters,
              scriptGenerated: false,
              scriptPartial: true,
            },
          }
          try {
            const seg = migrateProjectToSegmented(candidateMeta)
            const beat = migrateProjectToBeats(seg.metadata)
            const startFrame = migrateProjectBeatsToStartFrameOnly(beat.metadata)
            candidateMeta = startFrame.metadata
          } catch {
            // Best-effort partial migration
          }
          const finalPartialScenes =
            candidateMeta.visionPhase?.script?.script?.scenes || scenesWithIds
          return {
            visionPhase: candidateMeta.visionPhase as Record<string, any>,
            persistedCount: Array.isArray(finalPartialScenes)
              ? finalPartialScenes.length
              : scenesWithIds.length,
          }
        }

        if (scriptJobId) {
          try {
            const initialProgress = Math.min(
              85,
              10 + Math.floor((chunksDone / Math.max(1, prioritizedChunks.length)) * 75)
            )
            await updateGenerationJob(scriptJobId, {
              status: 'processing',
              progress: initialProgress,
              payload: {
                projectTitle: projectTitleForNotice,
                totalScenes: expectedTotalScenes,
                scenesGenerated,
                persistedScenesCount,
                batch: chunksDone + 1,
                totalBatches: prioritizedChunks.length,
                status:
                  chunksDone > 0
                    ? `Resuming from scene ${scenesGenerated + 1} of ${expectedTotalScenes}...`
                    : 'Analyzing story structure...',
                planSignature,
              },
            })
          } catch (jobErr) {
            console.warn('[Script Gen V2] Non-blocking job update failed:', jobErr)
          }
        }

        let checkpointChain: Promise<void> = Promise.resolve()
        const persistProgressAndCheckpoint = (
          statusText: string,
          overrideProgress?: number,
          saveProjectCheckpoint: boolean = false
        ) => {
          const elapsed = Math.floor((Date.now() - generationStartTime) / 1000)
          const progress =
            overrideProgress ??
            Math.min(85, 10 + Math.floor((chunksDone / Math.max(1, prioritizedChunks.length)) * 75))
          const estimatedRemainingSeconds = Math.max(
            5,
            Math.round(
              (elapsed / Math.max(1, chunksDone)) * (prioritizedChunks.length - chunksDone)
            ) || 45
          )

          checkpointChain = checkpointChain
            .then(async () => {
              let newlyPersistedScenes = false
              if (saveProjectCheckpoint && project) {
                const currentMeta = (project.metadata || {}) as Record<string, any>
                const currentVp = (currentMeta.visionPhase || {}) as Record<string, any>
                const partialBuilt = buildPartialScriptVisionPhase(currentMeta)
                if (partialBuilt && partialBuilt.persistedCount > persistedScenesCount) {
                  persistedScenesCount = partialBuilt.persistedCount
                  newlyPersistedScenes = true
                }
                await project
                  .update({
                    metadata: {
                      ...currentMeta,
                      visionPhase: {
                        ...(partialBuilt ? partialBuilt.visionPhase : currentVp),
                        scriptGenerated: false,
                        scriptPartial: true,
                        scriptGenerationCheckpoint: {
                          jobId: scriptJobId,
                          planSignature,
                          updatedAt: new Date().toISOString(),
                          scenesGenerated,
                          persistedScenesCount,
                          totalScenes: expectedTotalScenes,
                          completedChunks,
                        },
                      },
                    },
                  })
                  .catch((err: unknown) => {
                    console.warn('[Script Gen V2] Non-blocking checkpoint save failed:', err)
                  })
              }
              if (scriptJobId) {
                await updateGenerationJob(scriptJobId, {
                  status: 'processing',
                  progress,
                  payload: {
                    projectTitle: projectTitleForNotice,
                    totalScenes: expectedTotalScenes,
                    scenesGenerated,
                    persistedScenesCount,
                    batch: Math.min(prioritizedChunks.length, chunksDone + 1),
                    totalBatches: prioritizedChunks.length,
                    status: statusText,
                    elapsedSeconds: elapsed,
                    estimatedRemainingSeconds,
                    planSignature,
                  },
                }).catch((err) => {
                  console.warn('[Script Gen V2] Non-blocking job progress update failed:', err)
                })
              }
              if (newlyPersistedScenes && persistedScenesCount > 0) {
                const eventType = !firstSceneReadyEmitted ? 'first-scene-ready' : 'scenes-updated'
                firstSceneReadyEmitted = true
                safeEmit({
                  type: eventType,
                  scenesGenerated,
                  persistedScenesCount,
                  totalScenes: expectedTotalScenes,
                  progress,
                  ...(scriptJobId ? { jobId: scriptJobId } : {}),
                })
              }
            })
            .catch(() => {})
        }

        const progressStatuses = getScriptProgressStatuses(projectFormat)
        let statusIndex = 0
        const emitGenerationProgress = (status: string, saveProjectCheckpoint: boolean = false) => {
          const elapsed = Math.floor((Date.now() - generationStartTime) / 1000)
          // 10–85% covers generation; the remainder is post-processing.
          const progress = Math.min(
            85,
            10 + Math.floor((chunksDone / Math.max(1, prioritizedChunks.length)) * 75)
          )
          safeEmit({
            type: 'progress',
            status,
            batch: chunksDone + 1,
            scenesGenerated,
            persistedScenesCount,
            totalScenes: expectedTotalScenes,
            elapsedSeconds: elapsed,
            estimatedRemainingSeconds: Math.max(
              5,
              Math.round(
                (elapsed / Math.max(1, chunksDone)) * (prioritizedChunks.length - chunksDone)
              ) || 45
            ),
            progress,
            ...(scriptJobId ? { jobId: scriptJobId } : {}),
          })
          persistProgressAndCheckpoint(status, progress, saveProjectCheckpoint)
        }

        emitGenerationProgress(
          chunksDone > 0
            ? `Resuming scenes (${scenesGenerated} of ${expectedTotalScenes} complete)...`
            : 'Writing Scene 1...',
          chunksDone > 0
        )
        const progressInterval = setInterval(() => {
          emitGenerationProgress(progressStatuses[statusIndex++ % progressStatuses.length], false)
        }, 5000)

        let chunkResults: any[][] = []
        let rollingLedger: ContinuityLedger = createEmptyContinuityLedger()
        let activeCacheResourceName: string | undefined
        try {
          const indexedChunks = prioritizedChunks.map((chunk, chunkIndex) => ({
            chunk,
            chunkIndex,
          }))
          const executeIndexedChunk = async ({
            chunk,
            chunkIndex,
          }: {
            chunk: SceneChunk
            chunkIndex: number
          }) => {
            if (
              Array.isArray(completedChunks[chunkIndex]) &&
              completedChunks[chunkIndex].length > 0
            ) {
              rollingLedger = updateContinuityLedgerDeterministic(
                rollingLedger,
                completedChunks[chunkIndex]
              )
              return completedChunks[chunkIndex]
            }
            const ledgerSnapshot = rollingLedger
            // One failed chunk must cost its own scenes, not the whole script.
            return generateSceneChunk(sharedContext, chunk, {
              storyBeats,
              totalScenes: plannedScenes,
              chunkIndex,
              totalChunks: indexedChunks.length,
              continuityLedger: ledgerSnapshot,
              projectId,
              cacheResourceName: activeCacheResourceName,
              onCacheCreated: (resourceName) => {
                if (!activeCacheResourceName && resourceName) {
                  activeCacheResourceName = resourceName
                }
              },
              onChunkScenes: (count) => {
                scenesGenerated += count
                chunksDone++
              },
            })
              .then((scenes) => {
                if (scenes.length > 0) {
                  completedChunks[chunkIndex] = scenes
                  rollingLedger = updateContinuityLedgerDeterministic(rollingLedger, scenes)
                  emitGenerationProgress(
                    `Building scenes ${scenesGenerated} of ${expectedTotalScenes}...`,
                    true
                  )
                }
                return scenes
              })
              .catch((err) => {
                chunksDone++
                console.error(`[Script Gen V2] Chunk failed entirely (${describeChunk(chunk)}):`, err)
                return [] as any[]
              })
          }

          // Generate Scene 1 (Chunk 0) first with full priority so it persists and
          // streams `first-scene-ready` to the user immediately (~5–8s), then generate
          // all remaining chunks in the background.
          if (indexedChunks.length > 0) {
            const firstChunkScenes = await executeIndexedChunk(indexedChunks[0])
            await checkpointChain
            const remainingChunks = indexedChunks.slice(1)
            const remainingResults =
              remainingChunks.length > 0
                ? await runWithConcurrencyLimit(
                    remainingChunks,
                    CHUNK_CONCURRENCY,
                    executeIndexedChunk
                  )
                : []
            chunkResults = [firstChunkScenes, ...remainingResults]
          }
        } finally {
          clearInterval(progressInterval)
          await checkpointChain
        }

        // Chunk order is script order; runWithConcurrencyLimit preserves it.
        allScenes = chunkResults.flat()

        const chunkYield = summarizeChunkYield(
          prioritizedChunks,
          chunkResults.map((scenes) => scenes.length)
        )
        console.log(
          '[Script Gen V2] Blueprint beat yield:',
          chunkYield
            .map((y) => `${y.blueprintBeatIndex === null ? '-' : y.blueprintBeatIndex + 1} "${y.title}" ${y.produced}/${y.planned}`)
            .join(' | ')
        )

        if (allScenes.length === 0) {
          throw new Error('Script generation failed: the model returned no usable scenes.')
        }

        const underDecomposed = chunkYield.filter((y) => y.produced < y.planned)
        if (allScenes.length < plannedScenes * 0.7) {
          console.warn(
            `[Script Gen V2] Under-decomposed: ${allScenes.length} scenes vs ${plannedScenes} planned`
          )
          safeEmit({
            type: 'warning',
            message: `Generated ${allScenes.length} scenes for a ${plannedScenes}-scene plan. Some Blueprint beats may be thinner than intended.`,
            underDecomposedBeats: underDecomposed.map((y) => y.title),
          })
        }

        safeEmit({
          type: 'progress',
          status: 'Assembling script...',
          batch: chunkPlan.chunks.length,
          scenesGenerated: allScenes.length,
          totalScenes: expectedTotalScenes,
          elapsedSeconds: Math.floor((Date.now() - generationStartTime) / 1000),
          estimatedRemainingSeconds: 10,
          progress: 88,
          ...(scriptJobId ? { jobId: scriptJobId } : {}),
        })
        persistProgressAndCheckpoint('Assembling script...', 88, false)

        // Beats are the story payload; derive the legacy dialogue/action/narration
        // fields now so character extraction, consolidation, and QA all see them.
        allScenes = allScenes.map((scene: any) => ensureSceneBeats(scene as Record<string, unknown>))
        allScenes = allScenes.map((scene: any) => ({
          ...scene,
          dialogue: normalizeDialogueToProductionLineTargets(
            Array.isArray(scene?.dialogue) ? scene.dialogue : []
          ),
        }))

        // Consolidate first: merging after a split would undo it.
        allScenes = consolidateFragmentedScenes(allScenes)

        // Ensure every scene that opens in a new location, switches INT/EXT, or jumps in time
        // begins with an explicit Establishing Shot beat (Beat 0) to orient the viewer.
        if (projectFormat !== 'podcast') {
          const establishingResult = ensureEstablishingShotsAcrossScenes(
            allScenes as Record<string, unknown>[],
            {
              allowExceedMaxBeats: true,
              policy: filmingStyle?.establishingShots,
            }
          )
          if (establishingResult.injectedCount > 0 || establishingResult.taggedCount > 0) {
            console.log('[Script Gen V2] Establishing shots enforced on location changes:', {
              injectedCount: establishingResult.injectedCount,
              taggedCount: establishingResult.taggedCount,
              policy: filmingStyle?.establishingShots ?? 'on_location_change',
            })
            allScenes = establishingResult.scenes.map((scene) =>
              ensureSceneBeats(scene as Record<string, unknown>)
            )
          }
        }

        // Safety net for any scene that still exceeds the production beat cap.
        const splitResult = splitOversizedScenes(allScenes as Record<string, unknown>[])
        if (splitResult.splitCount > 0) {
          console.log(
            `[Script Gen V2] Split ${splitResult.splitCount} oversized scene(s) to enforce ${MAX_BEATS_PER_SCENE}-beat cap`
          )
        }
        allScenes = renumberScenes(splitResult.scenes)

        const bookendsResult = ensureCinematicBookends(
          allScenes,
          treatmentForBookends,
          { cachedTitleScene }
        )
        allScenes = bookendsResult.scenes
        if (bookendsResult.injectedTitle || bookendsResult.injectedOutro) {
          console.log('[Script Gen V2] Injected cinematic bookends:', {
            injectedTitle: bookendsResult.injectedTitle,
            injectedOutro: bookendsResult.injectedOutro,
          })
        }

        allScenes = enforceNarrationPolicyOnScenes(allScenes, narrationPolicy)

        // Business limit: warn but keep full script (do not silently truncate).
        if (subscriptionMaxScenes && allScenes.length > subscriptionMaxScenes) {
          console.warn(
            `[Script Gen V2] Generated ${allScenes.length} scenes, exceeds subscription limit ${subscriptionMaxScenes}. Keeping full script with warning.`
          )
          sceneLimitWarning = {
            generated: allScenes.length,
            allowed: subscriptionMaxScenes,
          }
        }

        // We no longer force-merge scenes down to a duration-derived count —
        // that used to cut creative scenes/beats to hit a runtime. Only guard
        // against true runaway output well beyond the absolute ceiling.
        if (allScenes.length > ABSOLUTE_MAX_SCENES) {
          console.warn(`[Script Gen V2] Generated ${allScenes.length} scenes exceeds absolute cap of ${ABSOLUTE_MAX_SCENES}. Consolidating runaway output.`)
          allScenes = consolidateToTargetCount(allScenes, ABSOLUTE_MAX_SCENES)
        }

        console.log(
          `[Script Gen V2] Chunked generation complete: ${allScenes.length} scenes (planned ${plannedScenes} + bookends)`
        )

        safeEmit({
          type: 'progress',
          status: `Generated ${allScenes.length} complete scenes`,
          batch: chunkPlan.chunks.length,
          scenesGenerated: allScenes.length,
          totalScenes: allScenes.length,
          elapsedSeconds: Math.floor((Date.now() - generationStartTime) / 1000),
          estimatedRemainingSeconds: 3,
          progress: 92,
          ...(scriptJobId ? { jobId: scriptJobId } : {}),
        })
        persistProgressAndCheckpoint(`Generated ${allScenes.length} complete scenes`, 92, false)
    
        // Process characters and embed IDs (existing logic)
        const includeNarratorChars =
          narrationPolicy.allowNarration || narrationPolicy.blueprintHasNarrator
        const dialogueChars = extractCharacters(allScenes, includeNarratorChars)
        const existingCharNamesNormalized = existingCharacters.map((c: any) => 
          normalizeCharacterName(c.name || '')
        )
        const newChars = dialogueChars.filter((c: any) => 
          !existingCharNamesNormalized.includes(normalizeCharacterName(c.name || ''))
        )
        
        let allCharacters = [
          ...existingCharacters,
          ...newChars.map((c: any) => ({
            ...c,
            id: uuidv4(),
            name: toCanonicalName(c.name || ''), // Normalize to canonical format
            role: c.role || 'supporting',
            referenceImage: null,
            generating: false
          }))
        ]

        if (contentIntent === 'fiction' && allCharacters.some((c: any) => characterNeedsBaselineEnrichment(c))) {
          try {
            safeEmit({
              type: 'progress',
              status: 'Enriching ensemble cast, localization & family continuity...',
              batch: chunkPlan.chunks.length,
              scenesGenerated: allScenes.length,
              totalScenes: allScenes.length,
              elapsedSeconds: Math.floor((Date.now() - generationStartTime) / 1000),
              estimatedRemainingSeconds: 2,
              progress: 94,
              ...(scriptJobId ? { jobId: scriptJobId } : {}),
            })
            const arState = loadBlueprintARFromMetadata(
              (project.metadata || null) as Record<string, unknown> | null
            )
            const currentLocRefs =
              project.metadata?.visionPhase?.references?.locationReferences || []
            const currentObjRefs =
              project.metadata?.visionPhase?.references?.objectReferences || []
            const castIntel = await enrichEnsembleCastWithIntelligence({
              characters: allCharacters,
              storyContext: {
                title: treatment.title,
                logline: treatment.logline,
                synopsis: treatment.synopsis || treatment.content,
                genre: treatment.genre,
                tone: treatment.tone,
                setting: treatment.setting,
                artStyle: resolveVariantArtStyle(treatment),
              },
              localization: {
                setting: treatment.setting,
                storyLocale,
                targetAudience: treatment.target_audience || treatment.audience,
                audienceDefinition: arState.audienceDefinition,
                locations: currentLocRefs.map((l: any) => ({
                  name: l.locationDisplay || l.location,
                  description: l.description,
                })),
                props: currentObjRefs.map((o: any) => ({
                  name: o.name,
                  category: o.category,
                  description: o.description,
                })),
              },
              scenes: allScenes,
            })
            allCharacters = castIntel.characters.map((c: any) => ({
              ...c,
              name: toCanonicalName(c.name || ''),
            }))
            console.log(
              `[Script Gen V2] Enriched ensemble cast (${castIntel.updates.length} characters updated, fallback=${castIntel.usedFallback})`
            )
          } catch (castErr) {
            console.warn('[Script Gen V2] Non-blocking ensemble cast enrichment failed:', castErr)
          }
        }

        // Character name validation is now handled during embedding step (below)
        // Removing separate validation to reduce memory overhead

        // Embed characterId in dialogue using canonical matching (with memory optimization)
        // Cache aliases per character to avoid regenerating repeatedly
        // Enhanced alias cache includes original name for comprehensive matching
        const aliasCache = new Map<string, string[]>()
        const getCachedAliases = (char: any): string[] => {
          const cacheKey = char.id || char.name
          if (!aliasCache.has(cacheKey)) {
            const aliases = generateAliases(toCanonicalName(char.name), char.name)
            aliasCache.set(cacheKey, aliases)
          }
          return aliasCache.get(cacheKey)!
        }
        
        // Track name normalizations for logging
        let normalizedCount = 0
        
        const scenesWithCharacterIds = allScenes.map((scene: any, idx: number) => {
          const resolvedSceneId =
            (typeof scene.id === 'string' && scene.id.trim()) ||
            (typeof scene.sceneId === 'string' && scene.sceneId.trim()) ||
            `scene-${scene.sceneNumber || idx + 1}`
          const withDialogue = {
            ...scene,
            id: resolvedSceneId,
            sceneId: resolvedSceneId,
            dialogue: scene.dialogue?.map((d: any) => {
            if (!d.character) return d
            
            const originalDialogueName = d.character
            const normalizedDialogueName = toCanonicalName(d.character)
            const dialogueNameUpper = d.character.toUpperCase().trim()
            
            // Try exact match first (case-insensitive after normalization)
            let character = allCharacters.find((c: any) => 
              toCanonicalName(c.name) === normalizedDialogueName
            )
            
            // Fallback 1: ALL CAPS match (common AI error: "BEN" should match "Ben")
            if (!character) {
              character = allCharacters.find((c: any) => 
                c.name.toUpperCase() === dialogueNameUpper
              )
            }
            
            // Fallback 2: Use cached aliases for matching (now includes ALL CAPS variants)
            if (!character) {
              character = allCharacters.find((c: any) => {
                const aliases = getCachedAliases(c)
                return aliases.some(alias => 
                  toCanonicalName(alias) === normalizedDialogueName ||
                  alias.toUpperCase() === dialogueNameUpper
                )
              })
            }
            
            // Log when we normalize a name
            if (character && character.name !== originalDialogueName) {
              normalizedCount++
              if (normalizedCount <= 5) { // Limit logging
                console.log(`[Script Gen V2] Character name normalized: "${originalDialogueName}" → "${character.name}"`)
              }
            }
            
            return {
              ...d,
              character: character ? character.name.toUpperCase() : d.character,
              characterId: character?.id
            }
          })
          }
          return embedCharacterIdsInSceneBeats(
            ensureSceneBeats(withDialogue as Record<string, unknown>),
            allCharacters
          )
        })
        
        if (normalizedCount > 0) {
          console.log(`[Script Gen V2] Total character names normalized: ${normalizedCount}`)
        }
        
        // Clear cache to free memory
        aliasCache.clear()

        const totalEstimatedDuration = allScenes.reduce((sum: number, s: any) => sum + (s.duration || 0), 0)
        
        const script = {
          title: treatment.title,
          logline: treatment.logline,
          script: { scenes: scenesWithCharacterIds },
          characters: allCharacters,
          totalDuration: totalEstimatedDuration
        }

        // Save to project - merge new characters with existing to preserve referenceImage
        const existingVisionPhase = project.metadata?.visionPhase || {}
        const savedCharacters = existingVisionPhase.characters || []
        
        // Create a map of existing characters by name for quick lookup
        const existingCharMap = new Map(savedCharacters.map((c: any) => [c.name?.toLowerCase(), c]))
        
        // Merge: use new character data but preserve referenceImage, voiceConfig, etc. from existing
        const mergedCharacters = allCharacters.map((newChar: any) => {
          const existingChar: any = existingCharMap.get(newChar.name?.toLowerCase())
          if (existingChar) {
            const cleanExistingImagePrompt = isPoisonedPlaceholderImagePrompt(existingChar.imagePrompt)
              ? undefined
              : existingChar.imagePrompt
            const cleanNewImagePrompt = isPoisonedPlaceholderImagePrompt(newChar.imagePrompt)
              ? undefined
              : newChar.imagePrompt
            // Preserve generated data from existing character while adopting enriched baselines
            return {
              ...existingChar,
              ...newChar,
              id: existingChar.id || newChar.id,
              referenceImage: existingChar.referenceImage || newChar.referenceImage,
              voiceConfig: existingChar.voiceConfig || newChar.voiceConfig,
              wardrobes: existingChar.wardrobes || newChar.wardrobes,
              appearanceDescription:
                existingChar.appearanceDescription || newChar.appearanceDescription,
              visionDescription: existingChar.visionDescription || newChar.visionDescription,
              imagePrompt: cleanExistingImagePrompt || cleanNewImagePrompt,
              imageApproved: existingChar.imageApproved,
            }
          }
          return newChar
        })
        
        console.log('[Script Gen V2] Merged characters:', {
          existing: savedCharacters.length,
          new: allCharacters.length,
          merged: mergedCharacters.length,
          withReferenceImage: mergedCharacters.filter((c: any) => c.referenceImage).length
        })
        
        // Phase 3: Quality Assurance - Run QA and auto-fix
        let finalScenes = scenesWithCharacterIds
        try {
          const qaResult = runScriptQA(scenesWithCharacterIds, mergedCharacters, {
            plannedScenesByBeatIndex: plannedScenesByBeatIndex,
          })
          
          console.log('[Script Gen V2] QA Result:', {
            valid: qaResult.valid,
            errors: qaResult.issues.filter((i: any) => i.type === 'error').length,
            warnings: qaResult.issues.filter((i: any) => i.type === 'warning').length,
            unmatchedCharacters: qaResult.stats.unmatchedCharacters,
            missingEmotionTags: qaResult.stats.missingEmotionTags
          })
          
          // Auto-fix issues where possible
          if (qaResult.issues.some((i: any) => i.autoFixable)) {
            const { scenes: fixedScenes, fixedCount } = autoFixScript(
              scenesWithCharacterIds,
              mergedCharacters,
              qaResult
            )
            finalScenes = fixedScenes
            console.log(`[Script Gen V2] Auto-fixed ${fixedCount} issues`)
            
            safeEmit({
              type: 'qa',
              status: 'Auto-fixed script quality issues',
              fixedCount,
              totalIssues: qaResult.issues.length,
            })
          }
          
          // Report QA warnings (but don't block)
          if (qaResult.stats.unmatchedCharacters.length > 0) {
            safeEmit({
              type: 'warning',
              message: `Found ${qaResult.stats.unmatchedCharacters.length} unmatched character names: ${qaResult.stats.unmatchedCharacters.join(', ')}`,
            })
          }
        } catch (qaError) {
          console.warn('[Script Gen V2] QA failed (non-blocking):', qaError)
        }
        
        // Update script with QA-fixed scenes
        const finalScript = {
          title: treatment.title,
          logline: treatment.logline,
          script: { scenes: finalScenes },
          characters: allCharacters,
          totalDuration: totalEstimatedDuration,
          scoreBible,
        }

        // Build the metadata blob then run the segmented-script pass so newly
        // generated scenes land with `segments[]` populated. The pass also
        // mints stable lineIds/sfxIds and quantizes timing to Veo buckets.
        const interimMetadata = {
          ...project.metadata,
          visionPhase: {
            ...existingVisionPhase,
            script: finalScript,
            scoreBible,
            scriptGenerated: true,
            scriptPartial: false,
            scriptGenerationCheckpoint: null,
            characters: mergedCharacters,
            scenes: finalScenes
          }
        }

        let metadataToPersist: any = interimMetadata
        try {
          const segmentResult = migrateProjectToSegmented(interimMetadata)
          const beatResult = migrateProjectToBeats(segmentResult.metadata)
          const startFrameResult = migrateProjectBeatsToStartFrameOnly(beatResult.metadata)
          metadataToPersist = startFrameResult.metadata
          if (segmentResult.changed) {
            console.log('[Script Gen V2] Segmented-script pass:', {
              migratedSceneCount: segmentResult.migratedSceneCount,
              alreadyMigratedSceneCount: segmentResult.alreadyMigratedSceneCount,
            })
          }
          if (beatResult.changed) {
            console.log('[Script Gen V2] Beat-first pass:', {
              migratedSceneCount: beatResult.migratedSceneCount,
            })
          }
          if (startFrameResult.changed) {
            console.log('[Script Gen V2] Start-frame-only pass:', {
              migratedSceneCount: startFrameResult.migratedSceneCount,
            })
          }
        } catch (segErr) {
          console.warn('[Script Gen V2] Segmented-script pass failed; persisting flat shape only', segErr)
        }

        // Scene direction and shot direction run as their own passes after this
        // response, so the script model can spend this budget on scenes.

        // Duration is now DERIVED from the script the model actually wrote,
        // rather than a target the content was forced to hit. Persist it so the
        // downstream video/cost/Veo budgeting reflects the real content length.
        const derivedDuration = Math.round(totalEstimatedDuration)
        const existingSceneCount = initialExistingSceneCount
        if (
          isUnconfirmedScriptShrink(existingSceneCount, finalScenes.length, {
            confirmScriptReplace: confirmScriptReplace === true,
          })
        ) {
          console.warn('[Script Gen V2] Refusing to replace a long script with a short one:', {
            existingSceneCount,
            generatedSceneCount: finalScenes.length,
          })
          const shrinkMsg = `Refusing to replace ${existingSceneCount} stored scenes with ${finalScenes.length}. Confirm script replace to overwrite.`
          if (scriptJobId) {
            await updateGenerationJob(scriptJobId, { status: 'failed', error: shrinkMsg }).catch(() => {})
          }
          safeEmit({
            type: 'error',
            error: shrinkMsg,
          })
          safeClose()
          return
        }

        await project.update({
          metadata: metadataToPersist,
          ...(derivedDuration > 0 ? { duration: derivedDuration } : {}),
        })
        if (derivedDuration > 0) {
          console.log(`[Script Gen V2] Derived project duration from script: ${derivedDuration}s (was ${project.duration || 'unset'}s)`)
        }

        // Charge script generation credits scaled by generated scene count & subscriber tier
        if (project.user_id) {
          try {
            const billingUid = String(project.user_id)
            const userTier = await resolveActiveUserTier(billingUid)
            const scriptQuote = quoteScriptGenerationCredits({
              sceneCount: finalScenes.length,
              tierName: userTier,
            })
            const scriptCredits = scriptQuote.credits
            await CreditService.charge(
              billingUid,
              scriptCredits,
              'ai_usage',
              projectId,
              {
                operation: 'generate_script_v2',
                sceneCount: finalScenes.length,
                totalDurationSec: derivedDuration,
                providerUsd: scriptQuote.providerUsd,
                tier: userTier || 'retail',
              }
            )
            console.log(`[Script Gen V2] Charged ${scriptCredits} credits for ${finalScenes.length} scenes`)
          } catch (chargeErr) {
            console.warn('[Script Gen V2] Non-blocking credit charge failed:', chargeErr)
          }
        }

        if (scriptJobId) {
          try {
            await updateGenerationJob(scriptJobId, {
              status: 'completed',
              progress: 100,
              result: {
                totalScenes: allScenes.length,
                totalDuration: totalEstimatedDuration,
                projectTitle: projectTitleForNotice,
                ...(sceneLimitWarning ? { sceneLimitWarning } : {}),
              },
            })
          } catch (jobCompleteErr) {
            console.warn('[Script Gen V2] Non-blocking job completion update failed:', jobCompleteErr)
          }
        }

        if (ownerUserId) {
          try {
            await notifyUser({
              userId: ownerUserId,
              projectId,
              jobId: scriptJobId ?? undefined,
              type: 'job_completed',
              title: 'Script ready for Production',
              message: `"${projectTitleForNotice}" (${allScenes.length} scenes) is ready in the Production Stage.`,
              metadata: {
                kind: 'script_generation',
                totalScenes: allScenes.length,
                totalDuration: derivedDuration,
                projectTitle: projectTitleForNotice,
                productionUrl: `/dashboard/workflow/vision/${projectId}`,
              },
              sendEmail: true,
            })
          } catch (notifyErr) {
            console.warn('[Script Gen V2] Non-blocking completion notification failed:', notifyErr)
          }
        }

        // Send completion (single-pass is always complete, not partial)
        safeEmit({
          type: 'complete',
          totalScenes: allScenes.length,
          totalDuration: totalEstimatedDuration,
          partial: false,
          expectedScenes: allScenes.length,
          projectId: projectId,
          ...(scriptJobId ? { jobId: scriptJobId } : {}),
          ...(sceneLimitWarning ? { sceneLimitWarning } : {}),
        })
        
        safeClose()
        
      } catch (error: any) {
        console.error('[Script Gen V2] Error:', error)
        const errMsg = error?.message || 'Script generation failed'
        if (scriptJobId) {
          try {
            await updateGenerationJob(scriptJobId, {
              status: 'failed',
              error: errMsg,
            })
          } catch {}
        }
        if (ownerUserId && activeProjectId) {
          try {
            await notifyUser({
              userId: ownerUserId,
              projectId: activeProjectId,
              jobId: scriptJobId ?? undefined,
              type: 'job_failed',
              title: 'Script generation failed',
              message: `Could not finish generating the script for "${projectTitleForNotice}": ${errMsg}`,
              metadata: {
                kind: 'script_generation',
                projectTitle: projectTitleForNotice,
                productionUrl: `/dashboard/workflow/vision/${activeProjectId}`,
              },
              sendEmail: true,
            })
          } catch {}
        }
        safeEmit({
          type: 'error',
          error: errMsg,
        })
        safeClose()
      }
      }

      backgroundTaskPromise = runTask()
      try {
        after(async () => {
          if (backgroundTaskPromise) {
            await backgroundTaskPromise
          }
        })
      } catch {
        // Outside Next.js request context (e.g. unit tests)
      }
      await backgroundTaskPromise
    },
    cancel() {
      // Client disconnected (tab closed, reloaded, or backgrounded).
      // Detach the SSE stream sink; backgroundTaskPromise continues via after().
      streamClosed = true
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  })
}

/**
 * Story context every chunk call shares. Built once per request so per-chunk
 * prompts only append their own assignment block.
 */
interface SharedScriptContext {
  persona: string
  formatLabel: string
  sceneHeadingExample: string
  narrationSchemaLine: string
  liveBeatSchemaLine: string
  beatDirectionSchema: string
  hasReferenceCatalog: boolean
  storyBlock: string
  craftBlock: string
  languageBlock: string
}

function buildStandaloneBlueprintAssetsBlock(
  treatment: any,
  standaloneRefs?: { locationReferences?: any[]; objectReferences?: any[] }
): string {
  const seenLocations = new Set<string>()
  const locations: string[] = []
  const addLocation = (name?: string, detail?: string) => {
    const cleanName = typeof name === 'string' ? name.trim() : ''
    if (!cleanName) return
    const key = cleanName.toLowerCase()
    if (seenLocations.has(key) || locations.length >= 16) return
    seenLocations.add(key)
    const cleanDetail = typeof detail === 'string' ? detail.trim().slice(0, 140) : ''
    locations.push(cleanDetail ? `• ${cleanName}: ${cleanDetail}` : `• ${cleanName}`)
  }

  for (const loc of standaloneRefs?.locationReferences || []) {
    addLocation(loc?.location || loc?.name, loc?.description || loc?.atmosphere)
  }
  for (const loc of Array.isArray(treatment?.scene_descriptions) ? treatment.scene_descriptions : []) {
    addLocation(loc?.name || loc?.location, loc?.description || loc?.atmosphere)
  }

  const seenProps = new Set<string>()
  const props: string[] = []
  const addProp = (name?: string, detail?: string) => {
    const cleanName = typeof name === 'string' ? name.trim() : ''
    if (!cleanName) return
    const key = cleanName.toLowerCase()
    if (seenProps.has(key) || props.length >= 16) return
    seenProps.add(key)
    const cleanDetail = typeof detail === 'string' ? detail.trim().slice(0, 140) : ''
    props.push(cleanDetail ? `• ${cleanName}: ${cleanDetail}` : `• ${cleanName}`)
  }

  for (const prop of standaloneRefs?.objectReferences || []) {
    addProp(prop?.name, prop?.description || prop?.significance)
  }
  for (const prop of Array.isArray(treatment?.prop_descriptions) ? treatment.prop_descriptions : []) {
    addProp(prop?.name, prop?.description || prop?.significance)
  }

  if (locations.length === 0 && props.length === 0) return ''
  const parts: string[] = ['=== BLUEPRINT LOCATIONS & KEY PROPS (KEEP CONSISTENT) ===']
  if (locations.length > 0) {
    parts.push('Locations (use consistent scene headings matching these locations when set here):')
    parts.push(...locations)
  }
  if (props.length > 0) {
    parts.push('Key Props (use exact prop names in beatDirection.keyProps when featured):')
    parts.push(...props)
  }
  return parts.join('\n')
}

function buildSharedScriptContext(
  treatment: any,
  targetDuration: number,
  characters: any[],
  storyBeats: any[],
  format: string = 'narrative',
  contentIntent?: string,
  narrationPolicy?: NarrationPolicy,
  seriesContinuityBlock: string = '',
  languageBlock: string = '',
  referenceCatalogBlock: string = '',
  decompositionPlan?: SceneDecompositionPlan,
  standaloneRefs?: { locationReferences?: any[]; objectReferences?: any[] },
  productionStrategy?: ProductionStrategyProfile | null,
  scoreBible?: FilmScoreBible | null
): SharedScriptContext {
  const intent = contentIntent || resolveContentIntentFromMetadata({ format, genre: treatment.genre })
  const policy = narrationPolicy ?? resolveNarrationPolicy({ format, treatment, contentIntent })
  const scriptSettings = getSettingsForFormat(format)
  const constraintBlock = buildScriptConstraintPrompt(scriptSettings)
  const narrationSection = buildNarrationPromptSection(policy)
  // Catalog prop linkage only earns its output tokens when there is a catalog.
  const hasReferenceCatalog = Boolean(referenceCatalogBlock)
  const narrationSchemaLine = buildNarrationSchemaExample(policy, { compact: true })
  const beatTimelineNarrationRules = buildBeatTimelineNarrationRules(policy, { compact: true })
  const beatDirectionRules = buildBeatDirectionPromptBlock({
    compact: true,
    includeProps: hasReferenceCatalog,
  })
  const beatDirectionSchema = buildBeatDirectionSchemaExample({
    compact: true,
    includeProps: hasReferenceCatalog,
  })

  // Dynamically set persona based on format/intent
  let persona = 'You are a master screenwriter. Write a complete, production-ready script'
  let formatLabel = 'FILM'
  let sceneHeadingExample = '"heading": "INT. LOCATION - TIME"'
  let philosophyIntro = 'Your goal is to write an ENGAGING, CINEMATIC script optimized for audience connection and long-form storytelling.'

  if (format === 'educational' || format === 'education' || format === 'training') {
    persona = 'You are an expert curriculum designer and educational video producer. Write a complete, production-ready lesson script'
    formatLabel = 'EDUCATIONAL COURSE'
    sceneHeadingExample = '"heading": "LESSON SEGMENT: Topic"'
    philosophyIntro = 'Your goal is to write a CLEAR, ENGAGING instructional script optimized for learning outcomes. Do NOT invent fictional plot.'
  } else if (format === 'podcast' || format === 'interview') {
    persona = 'You are an expert podcast producer and showrunner. Write a complete, production-ready podcast script'
    formatLabel = 'PODCAST EPISODE'
    sceneHeadingExample = '"heading": "SEGMENT: Intro/Discussion/Outro"'
    philosophyIntro = 'Your goal is to write an AUTHENTIC conversational script. Do NOT invent fictional narrative plot.'
  } else if (format === 'documentary' || format === 'news') {
    persona = 'You are an expert documentary filmmaker and docuseries producer. Write a complete, production-ready docuseries script'
    formatLabel = 'DOCUMENTARY'
    philosophyIntro = 'Your goal is to write a COMPELLING factual script over real subjects. Do NOT fictionalize.'
  } else if (['product_demo', 'explainer', 'case_study', 'advertisement', 'demo', 'sales'].includes(format)) {
    persona = 'You are an expert commercial video producer. Write a complete, production-ready persuasive script'
    formatLabel = 'COMMERCIAL VIDEO'
    sceneHeadingExample = '"heading": "SEGMENT: Problem/Solution/Proof/CTA"'
    philosophyIntro = 'Your goal is to write a PERSUASIVE script with problem, solution, proof, and CTA. Do NOT convert into fictional screenplay.'
  } else if (intent !== 'fiction') {
    philosophyIntro = 'Your goal is to serve the user\'s content intent. Do NOT invent fictional characters or plot unless explicitly requested.'
  }

  // Build character list with strict name enforcement
  const characterNames = characters.map((c: any) => c.name)
  const characterList = characters.length > 0
    ? `\n\n=== CHARACTER NAME WHITELIST (MANDATORY) ===
You MUST use ONLY these EXACT character names in all dialogue attribution:
${characterNames.map(name => `• "${name}"`).join('\n')}

⚠️ CRITICAL: Do NOT modify these names in ANY way:
- Do NOT use ALL CAPS (wrong: "BEN", "DR. BEN ANDERSON")
- Do NOT abbreviate (wrong: "Ben" when full name is "Dr. Ben Anderson")
- Do NOT expand titles (wrong: "Doctor" when name uses "Dr.")
- Do NOT use first name only unless that IS the full character name
- MULTI-AGE / MULTI-ERA VARIANTS: When the whitelist includes age-stamped entries for the same person across eras (e.g. "John Miller (Age 16)", "John Miller (Age 32)", "John Miller (Age 62)"), you MUST use the EXACT "(Age NN)" entry matching that scene's era/Blueprint beat in scene.characters, dialogue[].character, and beats[].characters — NEVER strip "(Age NN)" into a bare name! In spoken dialogue text ("line"), characters still address each other naturally ("John", "Dad").
- INDIVIDUALS ONLY: Every character in scenes, beats, and newAssets[] MUST be a single named individual — NEVER create plural/group characters ("Friends", "Neighbors", "The Brothers", "Workers").

CHARACTER DETAILS:\n${characters.map((c: any) => {
        const meta: string[] = []
        if (c.age) meta.push(`Age: ${c.age}`)
        if (c.gender) meta.push(`Gender: ${c.gender}`)
        if (c.ethnicity) meta.push(`Heritage: ${c.ethnicity}`)
        const look = c.appearanceDescription || c.appearance
        const family =
          Array.isArray(c.familyRelationships) && c.familyRelationships.length > 0
            ? c.familyRelationships
                .map((r: any) => r.label || `${r.relation?.replace(/_/g, ' ')} ${r.relatedCharacterName}`)
                .join(', ')
            : ''
        const arcSummary = [
          c.arcStartingState ? `Starts: ${c.arcStartingState}` : '',
          c.arcShift ? `Shift: ${c.arcShift}` : '',
          c.arcEndingState ? `Ends: ${c.arcEndingState}` : '',
        ]
          .filter(Boolean)
          .join(' → ')
        return [
          `• ${c.name}${c.role ? ` (${c.role})` : ''}${meta.length ? ` [${meta.join(' | ')}]` : ''}: ${c.description || 'Supporting cast member'}`,
          look ? `  Appearance: ${look}` : '',
          c.defaultWardrobe ? `  Signature Attire: ${c.defaultWardrobe}` : '',
          c.personality || c.demeanor ? `  Demeanor/Voice: ${c.personality || c.demeanor}` : '',
          c.externalGoal ? `  External Goal (Wants): ${c.externalGoal}` : '',
          c.internalNeed ? `  Internal Need (Hidden): ${c.internalNeed}` : '',
          c.fatalFlaw ? `  Fatal Flaw / Blindspot: ${c.fatalFlaw}` : '',
          arcSummary ? `  Character Arc: ${arcSummary}` : '',
          family ? `  Family Ties: ${family}` : '',
        ]
          .filter(Boolean)
          .join('\n')
      }).join('\n')}`
    : ''

  const storyBeatsText =
    storyBeats.length > 0 ? `\n\n${formatBlueprintBeatsForPrompt(storyBeats)}` : ''
  const decompositionBlock =
    decompositionPlan && decompositionPlan.entries.length > 0
      ? `\n\n${formatDecompositionPromptBlock(decompositionPlan)}`
      : ''

  const standaloneBlueprintAssetsBlock = !referenceCatalogBlock
    ? buildStandaloneBlueprintAssetsBlock(treatment, standaloneRefs)
    : ''

  const treatmentThemes = Array.isArray(treatment.themes)
    ? treatment.themes.filter(Boolean).join(', ')
    : typeof treatment.themes === 'string'
      ? treatment.themes
      : ''
  const moodRefs = Array.isArray(treatment.mood_references)
    ? treatment.mood_references.filter(Boolean).join(', ')
    : typeof treatment.mood_references === 'string'
      ? treatment.mood_references
      : ''
  const dramaticSpineLines = [
    treatment.setting ? `World / Setting: ${treatment.setting}` : '',
    treatment.protagonist ? `Protagonist Engine: ${treatment.protagonist}` : '',
    treatment.antagonist ? `Antagonistic Force / Opposition: ${treatment.antagonist}` : '',
    treatmentThemes ? `Themes: ${treatmentThemes}` : '',
    treatment.tone_description ? `Tone & Voice: ${treatment.tone_description}` : '',
    moodRefs ? `Cinematic Mood References: ${moodRefs}` : '',
    treatment.opening_hook ? `Opening Hook: ${treatment.opening_hook}` : '',
    treatment.narrative_reasoning
      ? `Director's Narrative Thesis: ${
          typeof treatment.narrative_reasoning === 'string'
            ? treatment.narrative_reasoning.slice(0, 600)
            : JSON.stringify(treatment.narrative_reasoning).slice(0, 600)
        }`
      : '',
  ].filter(Boolean)

  const resolvedScoreBible =
    scoreBible ??
    resolveFilmScoreBible({
      scoreBible: treatment?.scoreBible,
      genre: treatment?.genre,
      tone: treatment?.tone,
      format,
      characters,
    })
  const scoreBibleBlock = formatScoreBiblePromptBlock(resolvedScoreBible)

  const storyBlock = `${formatLabel} TREATMENT:
Title: ${treatment.title}
Logline: ${treatment.logline}
Genre: ${treatment.genre || 'Drama'}
Tone: ${treatment.tone || 'Engaging'}
Format: ${format}
Full Blueprint runtime: ~${Math.floor(targetDuration / 60)} minutes across the whole script. Your assignment below covers only part of it.
${dramaticSpineLines.length > 0 ? `\nDRAMATIC SPINE & DIRECTION:\n${dramaticSpineLines.join('\n')}` : ''}

Synopsis:
${treatment.synopsis || treatment.content}
${characterList}
${buildVoiceFingerprintPromptBlock(characters)}
${characters.length > 0 ? `\n${buildCharacterDialogueExamples(characters)}` : ''}
${scoreBibleBlock ? `\n${scoreBibleBlock}` : ''}
${storyBeatsText}
${decompositionBlock}
${seriesContinuityBlock ? `\n${seriesContinuityBlock}` : ''}
${referenceCatalogBlock ? `\n${referenceCatalogBlock}` : standaloneBlueprintAssetsBlock ? `\n${standaloneBlueprintAssetsBlock}` : ''}
${referenceCatalogBlock ? `\nREFERENCE ASSET SELECTION (MANDATORY):
- Assign libraryAssetId from the catalog to each scene character when a catalog match exists.
- Assign locationAssetId per scene heading when the location matches the catalog.
- Assign propAssetIds on beats for keyProps that match catalog props.
- List genuinely new assets in newAssets[] with kind, name, and description; do NOT auto-create without marking isNew: true.\n` : ''}

${buildFoundationPromptBlock(resolveVariantArtStyle(treatment), resolveVariantAspectRatio(treatment))}
${buildScriptCraftPromptBlock(treatment)}

=== VISUAL FOUNDATION (MANDATORY) ===
Art Style: ${getArtStylePresetName(resolveVariantArtStyle(treatment))}
Aspect Ratio: ${resolveVariantAspectRatio(treatment)}
- Action beat descriptions MUST use shot language appropriate for ${resolveVariantAspectRatio(treatment)} framing.
- Dialogue and atmosphere MUST reflect the locked ${getArtStylePresetName(resolveVariantArtStyle(treatment))} aesthetic.`

  const strategyPromptBlock = buildProductionStrategyPromptBlock(productionStrategy)
  const hasLiveStudioStrategy = Boolean(productionStrategy && productionStrategy.livePct > 0)
  const liveBeatSchemaLine = hasLiveStudioStrategy
    ? `        {
          "kind": "dialogue",
          "movementIndex": 0,
          "captureMode": "live_studio",
          "character": "Host / Creator",
          "line": "[conversational] Full uncut spoken talking-head or walkthrough segment (no 15-second cap — can run 20 to 120+ seconds naturally)...",
          "voiceDirection": "Natural direct-to-lens delivery for live studio recording.",
          "liveDirection": {
            "cameraSetup": "Eye-level Medium Close-Up, 35mm-50mm lens or 1080p desktop webcam, shallow depth of field",
            "lightingSetup": "Soft 45-degree key light + subtle hair rim light, warm practical backdrop",
            "audioNotes": "Close cardioid/lav mic, -12 dB peak, clean room tone",
            "performanceNotes": "Direct eye contact with lens, relaxed conversational pacing, brief beat before cutaway",
            "targetDurationSec": 35,
            "recommendedCapture": "camera"
          }
        },`
    : ''

  const craftBlock = `=== SCRIPT GENERATION PHILOSOPHY ===

${philosophyIntro}

${buildPacingPhilosophyBlock(intent as any)}
${buildLongformScriptLengthBlock({ chunked: true })}
${constraintBlock}

STRUCTURE PRINCIPLES:
• Each scene = ONE complete dramatic unit with beginning, middle, end
• Natural breaks occur at: location changes, time jumps, act turns, POV shifts
• Dialogue-driven scenes: 4–8+ exchanges when speech carries the scene
• Visual/action-driven scenes: may be mostly action beats with little or no dialogue
• Do NOT create duplicate scenes for the same dialogue line.

VISUAL STORYTELLING (CRITICAL):
• Prefer ACTION beats for: reveals, reactions, geography, tension, montage, silent character moments
• Prefer DIALOGUE beats when speech advances conflict, relationship, or information that cannot be shown
• Do NOT fill scenes with talk when a visual beat tells it better — use silence and action as storytelling tools
• Show emotion through behavior, blocking, and camera before defaulting to exposition dialogue

WHAT TO AVOID:
❌ Fragmenting one discussion across multiple scenes
❌ One scene per line of dialogue
❌ Arbitrary breaks that disrupt flow
❌ Duplicate scenes containing the exact same dialogue

WHAT TO CREATE:
${
  intent === 'fiction'
    ? `✓ DRAMATIC SCENE CONTRACT (MANDATORY FOR EVERY SCENE):
  • Objective × Obstacle: Every scene enters with a character wanting something concrete and colliding with immediate resistance (another character, a secret, a ticking clock, or their own fatal flaw). Never write polite catch-up scenes where everyone agrees.
  • Visible Polarity Turn (+ → − or − → +): Every scene MUST visibly flip emotional or power polarity from opening to closing (safety → danger, trust → suspicion, control → vulnerability, ignorance → devastating discovery).
  • Subtext Over On-the-Nose Exposition: Characters rarely confess their true feelings directly. Reveal what they hide through deflection, loaded silences, interruptions, tactical questions, physical business, and irony.
  • Suspense & Dramatic Irony: Plant unanswered questions, asymmetric knowledge (the audience sees the threat or contradiction before the character does), and escalating stakes that hook straight into the next scene.
✓ Earned emotional resonance driven by character flaws, sacrifices, and hard choices`
    : `✓ Rich, substantive scenes with complete arcs
✓ Natural dialogue/monologues that sound like real conversation
✓ Content that advances BOTH the topic AND audience engagement
✓ Emotional beats that resonate with the audience
✓ A cohesive narrative following the Blueprint beats`
}

${DIALOGUE_PERFORMANCE_DIRECTION_RULES}

TECHNICAL REQUIREMENTS:
• CHARACTER NAMES: Copy-paste EXACTLY from the whitelist above - no variations!
  ✓ Correct: "Dr. Ben Anderson" (if that's the listed name)
  ✗ Wrong: "BEN", "Ben", "DR. BEN ANDERSON", "Doctor Ben Anderson"
• Include "sfx" and "music" for atmosphere
• Estimate realistic durations based on content

${LYRIA_MUSIC_PROMPT_RULES}

${narrationSection}

SCENE ARC → BEATS (PLAN BEFORE YOU WRITE):
• Before writing beats[], write "movements": 2–${MAX_SCENE_MOVEMENTS} ordered dramatic movements that carry the scene from its opening state to its closing state.
• Each movement is ONE sentence of plain narrative prose naming WHO does WHAT and HOW the situation changes — not camera language, not a shot list.
• Movements read end-to-end as the scene's description. Example for a three-movement scene: "[Character A] steps onto the rain-slick station platform searching the crowd." / "[Character B] intercepts them by the ticket booth, convinced they brought the missing ledger." / "[Character A] reveals the satchel is empty and [Character B] realizes they were both misled."
• Then write beats[]. EVERY beat MUST carry "movementIndex": the 0-based index of the movement it dramatizes.
• Beats must be in movement order: all of movement 0's beats, then all of movement 1's beats, and so on. Never interleave, never skip a movement, never leave a movement with zero beats.
• Spread beats across movements roughly in proportion to each movement's dramatic weight. A ${TARGET_BEATS_PER_SCENE}-beat scene with 4 movements is about ${Math.round(TARGET_BEATS_PER_SCENE / 4)} beats each — not ${TARGET_BEATS_PER_SCENE - 4} beats on one movement and 1 on the rest.
• Inside a movement, consecutive beats must ADVANCE it: change what the audience knows, who holds power, or what is physically happening. Do not write several beats that restate the same instant from different angles.
• Across a movement boundary the story must visibly turn — that turn is why the boundary is there.

CINEMATIC SCENE & SHOT FLOW (MANDATORY):
• Establishing Shots on Location Changes (CRITICAL FOR VIEWER ORIENTATION): Whenever a scene opens in a NEW location, transitions between INT. and EXT., or follows a significant time jump (including the opening narrative scene of the script and any scene whose setting differs from the immediately preceding scene), Beat 0 (beats[0], "movementIndex": 0) MUST be an Establishing Shot ("kind": "action", "beatRole": "establishing", "beatDirection": {"shotType": "Wide Establishing Shot", ...}) that visually anchors the architecture, environment, lighting/time of day, and spatial geography BEFORE cutting into medium/close-up coverage or dialogue. Never jump into a new location straight on a talking head or tight close-up without orienting the audience first. Only omit an opening establishing shot when a scene is a direct continuous split in the exact same room (Scene NA → Scene NB).
• Enter Late, Leave Early (Dramatic Friction, Not Spatial Geography): cut into the scene when dramatic tension or physical business is already in motion (skip doorway greetings and small talk), AFTER Beat 0 establishes the new location's visual geography; cut out on a visual turn, emotional button, or unresolved hook that propels into the next scene.
• Shot Scale Progression: vary shot scales purposefully across each movement (open a new location with a Wide Establishing Shot at Beat 0 to anchor spatial geography, progress into Medium Two-Shot / Over-the-Shoulder / Medium Close-Up for tactical exchanges, and reserve Close-Up / Extreme Close-Up / Insert Shot for emotional turns, reveals, and silent reactions).
• 180-Degree Axis & Eyeline Continuity: establish consistent screen-left and screen-right character positions within each movement so shot-to-shot cuts feel like a single directed film.
• Entertaining Subtext & Physical Business: never reduce a scene to static talking heads; pair spoken exchanges with tactile prop interactions, spatial shifts, and silent reaction beats that reveal what characters are hiding.

SCORING THE SCENE ("musicCues" — COMPOSER'S SPOTTING ENGINE, EMOTION BY SHOT CLUSTER):
• Treat music as an active dramatic co-director — NOT generic background wallpaper! Anchor every cue to the FILM SCORE BIBLE above (use its locked Sonic Palette, Key/Tempo, and named Leitmotifs in "motif").
• A cue is a contiguous run of beats that plays under score, with "beatStart"/"beatEnd" as 0-based INCLUSIVE indices into beats[]. Cues must not overlap. Each cue covers at most ${MAX_BEATS_PER_MUSIC_CUE} beats. At most ${MAX_MUSIC_CUES} cues per scene.
• A scored passage longer than ${MAX_BEATS_PER_MUSIC_CUE} beats is several back-to-back cues with evolving emotional intents (e.g., beats 0–2 uneasy pulse → beats 3–5 escalating revelation → beat 6 hard silence drop). Never stretch one static mood across a whole 3-minute scene.
• Score for CONTRAST, not for coverage:
  - Leave routine procedural talk or cold tactical tension dry so that when music enters on the turn, the audience feels it in their chest.
  - Use a HARD SILENCE DROP ("exit": "hard") immediately before a shocking truth, threat, or betrayal — sudden silence creates bigger impact than louder music.
  - Use a SWELL / PRE-LAP ("entry": "swell") to pull the audience emotionally into a reveal or memory before the visual cut lands.
  - OPENING ACTION is the one place a cue may start on beat 0: when a scene opens on wordless establishing/action beats, music may enter at Beat 0 as the emotional doorway, then drop out ("exit": "hard" or "tail") as dialogue begins; an opening built on dialogue takes the contrast rule above.
• "intent" names the VIEWER emotion the cue exists to trigger ("tightening suspense before the door opens", "betrayal landing in stunned silence", "fragile hope breaking through grief").
• "motif" (optional string): name the Leitmotif from the Film Score Bible when this cue carries or twists a recurring character/theme motif.
• "description" is the sonic brief obeying LYRIA MUSIC RULES: 10–20 words, [genre], [mood], [instruments from the Score Bible palette], [tempo], instrumental only.
• "phases" (optional array for 2–3 beat cues): specify internal beat-by-beat musical evolution inside the cue, e.g. [{"beatOffset": 0, "role": "tension_bed", "direction": "sparse muted cello ostinato"}, {"beatOffset": 2, "role": "turn_swell", "direction": "rising dissonant strings swelling into abrupt silence"}]. Roles: "establish", "tension_bed", "turn_swell", "climax_hit", "silence_drop", "release_tail".
• "entry": "fade" (creep in imperceptibly), "hard" (sting/hit on the cut), "swell" (crescendo pre-lap into the turn). "exit": "fade" (dissolve gently), "hard" (abrupt silence drop), "tail" (reverb ring-out under the next unscored beat).
• Omit "musicCues" entirely ONLY when an entire scene intentionally plays dry/unscored for stark realism.

BEAT TIMELINE (CRITICAL — PRIMARY PRODUCTION SOURCE):
${beatTimelineNarrationRules}
• Action beats are MANDATORY for visuals without spoken lines: reactions, inserts, B-roll, camera moves, environment changes, blocking without speech
• Use action beats to carry story when dialogue would be redundant or expositional
• NEVER put stage directions in "line" — they belong in actionDescription
• Rhythm rule: intervening action only when that action adds NEW visual information — never to pad runtime or to break up speech on a clock
• Intervening action beats MUST be a new shot: insert, cutaway, geography/establishing, camera move, consequence, or a silent reaction on a NON-SPEAKER
• Do NOT insert an action beat that restates the speaker's blocking, gesture, or posture already implied by an adjacent dialogue beat — merge that physical business into the dialogue beat's staging instead of cloning it as a separate action frame
• actionDescription format: shot type + subject + motion/mood (e.g., "Close-up: hands trembling on keyboard, shallow DOF, cool blue light")
• One beat = one complete 15-second cinematic shot = one storyboard frame = one video segment — compose ~${TARGET_BEATS_PER_SCENE} rich, well-paced beats per ~2.5-minute scene rather than 20 fragmented micro-beats
• Keep spoken dialogue lines crisp and natural (~14–22 words per beat) — do NOT bloat single lines to fill 15 seconds; leaving natural breathing room allows unhurried acting, silent reaction holds, and longer multi-language translations (+25–35% syllables) without rushing or truncation
• Eliminate micro-action fragmentation: absorb a speaker's physical business (picking up a prop, shifting posture, glancing away) directly into their dialogue beat's staging instead of spawning separate short filler action beats before and after every line; reserve standalone action beats for genuine visual turns, establishing geography, inserts, or silent listener reactions
• Each action beat must be visually distinct from adjacent spoken beats (different subject, framing, or story information)
• "action" beats use actionDescription only — NO spoken line, NO character field
• "dialogue" beats must contain SPOKEN words with [emotion] tags and a "voiceDirection" acting brief — NO stage directions in line
• beats[] order is the storyboard frame order (one frame per beat)

${beatDirectionRules}

${buildScriptKlingActionEscalationBlock()}${strategyPromptBlock ? `\n\n${strategyPromptBlock}` : ''}`

  return {
    persona,
    formatLabel,
    sceneHeadingExample,
    narrationSchemaLine,
    liveBeatSchemaLine,
    beatDirectionSchema,
    hasReferenceCatalog,
    storyBlock,
    craftBlock,
    languageBlock,
  }
}

/** One-line context for a neighbouring Blueprint beat, so chunks join up. */
function formatNeighborBeat(
  beats: any[],
  index: number,
  label: string
): string {
  const beat = beats[index]
  if (!beat) return ''
  const title =
    (typeof beat.title === 'string' && beat.title.trim()) ||
    (typeof beat.intent === 'string' && beat.intent.trim()) ||
    `Beat ${index + 1}`
  const synopsis =
    (typeof beat.synopsis === 'string' && beat.synopsis.trim()) ||
    (typeof beat.description === 'string' && beat.description.trim()) ||
    ''
  const summary = synopsis ? ` — ${synopsis.slice(0, 300)}${synopsis.length > 300 ? '…' : ''}` : ''
  return `${label}: "${title}"${summary}`
}

/**
 * Prompt for one chunk of scenes.
 *
 * The assigned scene count is a floor, not a beat quota. A single call cannot
 * hold a longform script inside the output token budget, so asking for the
 * whole thing made the model silently compress a Blueprint beat into one scene.
 * Extra continuation scenes are kept when a logical scene must split.
 */
function buildSceneChunkPrompt(
  shared: SharedScriptContext,
  chunk: SceneChunk,
  opts: {
    storyBeats: any[]
    totalScenes: number
    shortfallNote?: string
    continuityLedger?: ContinuityLedger
    /** When Vertex explicit caching holds shared.storyBlock + shared.craftBlock, omit them from dynamic prompt */
    omitStaticSharedPrefix?: boolean
  }
): string {
  const sceneNumberEnd = chunk.sceneNumberStart + chunk.sceneCount - 1
  const beatIndex = chunk.blueprintBeatIndex
  const isBeatScoped = typeof beatIndex === 'number'

  const beatIdentityLines = isBeatScoped
    ? `• Every scene you return MUST set "blueprintBeatIndex": ${beatIndex} and "blueprintBeatTitle": ${JSON.stringify(chunk.blueprintBeatTitle)}
• Write ONLY what happens inside this Blueprint beat. Do NOT cover material from earlier or later beats.`
    : `• Every scene you return MUST omit "blueprintBeatIndex" (this treatment has no Blueprint beat sheet).`

  const partLine =
    chunk.partCount > 1
      ? `\n• This is part ${chunk.partIndex + 1} of ${chunk.partCount} for this Blueprint beat. Cover the ${
          chunk.partIndex === 0
            ? 'OPENING'
            : chunk.partIndex === chunk.partCount - 1
              ? 'CLOSING'
              : 'MIDDLE'
        } portion of the beat and leave the rest to the other parts.`
      : ''

  const neighborLines = isBeatScoped
    ? [
        formatNeighborBeat(opts.storyBeats, beatIndex - 1, 'Immediately BEFORE your slice'),
        formatNeighborBeat(opts.storyBeats, beatIndex + 1, 'Immediately AFTER your slice'),
      ].filter(Boolean)
    : []

  const beatSynopsisBlock = chunk.beatSynopsis
    ? `\nYOUR BLUEPRINT BEAT IN FULL:\n${chunk.beatSynopsis}\n`
    : ''

  const assignment = `=== YOUR ASSIGNMENT (MANDATORY) ===
You are writing ONE SLICE of a ${opts.totalScenes}-scene script, not the whole script.

• Return at least ${chunk.sceneCount} scene${chunk.sceneCount === 1 ? '' : 's'}, numbered from ${chunk.sceneNumberStart}. Additional continuation scenes are allowed when a logical scene must split past ${MAX_BEATS_PER_SCENE} beats.
• Blueprint beat ${isBeatScoped ? beatIndex + 1 : '—'}: ${JSON.stringify(chunk.blueprintBeatTitle)}
${beatIdentityLines}${partLine}
• You are creatively unbound. Compose the exact number of beats each scene needs. A planning hint is ~${chunk.targetBeatsPerScene} beats. Do not pad to that hint and do not cut shots to stay under ${MAX_BEATS_PER_SCENE}.
• If one logical scene needs more than ${MAX_BEATS_PER_SCENE} beats, emit the next part as its own scene in this response (Scene NA, Scene NB), sharing cast, location, time of day, environment, and blueprintBeatIndex. No returned scene's beats[] exceeds ${MAX_BEATS_PER_SCENE}. A single long beats[] is split by the system the same way.
• Returning fewer than ${chunk.sceneCount} scenes is a FAILED response. Returning fewer beats than the planning hint is not. Break the beat at location changes, time jumps, and dramatic turns — do not pad.
• Do NOT write a title sequence or closing credits. Those are added separately.
${beatSynopsisBlock}${neighborLines.length > 0 ? `\nADJACENT CONTEXT (do not write these — just hand off cleanly):\n${neighborLines.join('\n')}\n` : ''}`

  const schema = `OUTPUT FORMAT (JSON — main content scenes only):
{
  "scenes": [
    {
      "sceneNumber": ${chunk.sceneNumberStart},${
        isBeatScoped
          ? `
      "blueprintBeatIndex": ${beatIndex},
      "blueprintBeatTitle": ${JSON.stringify(chunk.blueprintBeatTitle)},`
          : ''
      }
      ${shared.sceneHeadingExample},
      "locationAssetId": "catalog-location-id-or-null",
      "characters": ["Character Name 1", "Character Name 2"],
      "sceneCharacters": [{"name": "Character Name 1", "libraryAssetId": "catalog-id-or-null"}],
      "movements": [
        {"summary": "One sentence of narrative prose: who does what, and how the situation changes."},
        {"summary": "The next turn in the scene, in one sentence."}
      ],
      "beats": [
        {
          "kind": "action",
          "beatRole": "establishing",
          "movementIndex": 0,
          "actionDescription": "Wide establishing shot of the location, golden hour light...",
          "beatDirection": {"castInFrame": [], "shotType": "Wide Establishing Shot", "frozenMoment": "Wide architectural view of the location in golden hour light, establishing the full spatial layout and atmosphere.", "transition": "CUT"}
        },
${shared.narrationSchemaLine}${shared.liveBeatSchemaLine ? `\n${shared.liveBeatSchemaLine}` : ''}
        {
          "kind": "dialogue",
          "movementIndex": 0,
          "character": "Character Name",
          "line": "[emotion] Dialogue...",
          "voiceDirection": "1-2 sentences of actor-facing direction for this take.",
          "beatDirection": {"castInFrame": ["Character Name"], "shotType": "Medium Close-Up", "frozenMoment": "Speaker mid-word, eyes angled slightly off-camera.", "transition": "CUT"}
        },
        {
          "kind": "action",
          "movementIndex": 1,
          "actionDescription": "Reaction shot: character turns toward window, concern on face...",
          ${shared.beatDirectionSchema}
        }
      ],
      "visualDescription": "Camera and lighting notes (or audio focus if podcast)",
      "duration": ${TARGET_SCENE_SECONDS},
      "sfx": [{"time": 0, "description": "Sound effect"}],
      "music": {"description": "Background music mood"},
      "musicCues": [
        {
          "beatStart": 1,
          "beatEnd": 2,
          "intent": "rising dread before the secret breaks",
          "motif": "Protagonist Motif (fractured minor)",
          "description": "Cinematic orchestral score, ominous mood, low strings and sub-bass drone, slow tempo",
          "entry": "fade",
          "exit": "hard",
          "phases": [
            {"beatOffset": 0, "role": "tension_bed", "direction": "sparse low cello drone and muted pulse"},
            {"beatOffset": 1, "role": "turn_swell", "direction": "swelling dissonant strings cutting abruptly into silence"}
          ]
        }
      ]
    }
  ]${
    shared.hasReferenceCatalog
      ? `,
  "newAssets": [
    {"tempId": "new-1", "kind": "prop", "name": "New Prop Name", "description": "Only if not in catalog", "isNew": true}
  ]`
      : ''
  }
}

SCHEMA RULES:
• "beats" is the ONLY place story content goes. Do NOT emit "action", "dialogue", or "narration" fields on a scene — they are derived from beats automatically and duplicating them wastes your budget.
• "movements" is MANDATORY on every scene, and every beat MUST carry a "movementIndex" pointing at one of them.
• "musicCues" is OPTIONAL and is omitted entirely for scenes that play unscored.
• Number the assigned scenes from ${chunk.sceneNumberStart} through ${sceneNumberEnd}, in order, with no gaps. Continuation scenes past that range are allowed when a logical scene splits, numbered after ${sceneNumberEnd}.
• Return ONLY valid JSON - no markdown, no explanations.`

  const ledgerBlock = formatContinuityLedgerBlock(opts.continuityLedger)

  if (opts.omitStaticSharedPrefix) {
    return `${ledgerBlock}${assignment}

${schema}
${opts.shortfallNote ? `\n${opts.shortfallNote}\n` : ''}
Now write scenes ${chunk.sceneNumberStart}–${sceneNumberEnd}.
${shared.languageBlock}`
  }

  return `${shared.persona} for the following production.

${shared.storyBlock}
${ledgerBlock}
${assignment}
${shared.craftBlock}

${schema}
${opts.shortfallNote ? `\n${opts.shortfallNote}\n` : ''}
Now write scenes ${chunk.sceneNumberStart}–${sceneNumberEnd}.
${shared.languageBlock}`
}

/** Concurrent chunk calls. Two keeps the 600s route budget while halving wall time. */
const CHUNK_CONCURRENCY = 2

/** One corrective retry per chunk when the model returns fewer scenes than assigned. */
const MAX_CHUNK_ATTEMPTS = 2

function describeChunk(chunk: SceneChunk): string {
  const beat = chunk.blueprintBeatIndex === null ? '-' : chunk.blueprintBeatIndex + 1
  const end = chunk.sceneNumberStart + chunk.sceneCount - 1
  return `beat ${beat} scenes ${chunk.sceneNumberStart}-${end}`
}

/** Stamp the assignment onto returned scenes so provenance never depends on the model. */
function stampChunkProvenance(scenes: any[], chunk: SceneChunk): any[] {
  return scenes.map((scene) => ({
    ...scene,
    ...(chunk.blueprintBeatIndex === null
      ? {}
      : {
          blueprintBeatIndex: chunk.blueprintBeatIndex,
          blueprintBeatTitle: chunk.blueprintBeatTitle,
        }),
  }))
}

/**
 * Generate the scenes for one chunk.
 *
 * Two recoveries matter here: a MAX_TOKENS stop means the slice was too big to
 * emit, so it is halved and each half asked for separately; a short return means
 * the model ignored the count, so it is asked again with the shortfall named.
 */
async function generateSceneChunk(
  shared: SharedScriptContext,
  chunk: SceneChunk,
  ctx: {
    storyBeats: any[]
    totalScenes: number
    chunkIndex?: number
    totalChunks?: number
    continuityLedger?: ContinuityLedger
    projectId?: string
    cacheResourceName?: string
    onCacheCreated?: (resourceName: string) => void
    onChunkScenes?: (count: number) => void
    depth?: number
  }
): Promise<any[]> {
  const depth = ctx.depth ?? 0
  let best: any[] = []
  let localLedger = ctx.continuityLedger

  for (let attempt = 1; attempt <= MAX_CHUNK_ATTEMPTS; attempt++) {
    const label = `${describeChunk(chunk)}${attempt > 1 ? ` (retry ${attempt - 1})` : ''}`
    const shortfallNote =
      attempt > 1
        ? `PREVIOUS ATTEMPT FAILED: you returned ${best.length} scene(s) instead of ${chunk.sceneCount}. Return all ${chunk.sceneCount} scenes this time. Find the ${chunk.sceneCount} distinct dramatic units inside this Blueprint beat — separate locations, time jumps, or turns — and write each as its own scene.`
        : undefined

    const dynamicPrompt = buildSceneChunkPrompt(shared, chunk, {
      storyBeats: ctx.storyBeats,
      totalScenes: ctx.totalScenes,
      shortfallNote,
      continuityLedger: localLedger,
      omitStaticSharedPrefix: true,
    })

    const thinkingLevel = selectAdaptiveThinkingLevelForChunk({
      chunkIndex: ctx.chunkIndex ?? 0,
      totalChunks: ctx.totalChunks ?? 1,
      beatTitle: chunk.blueprintBeatTitle,
      isRetry: attempt > 1 || depth > 0,
    })

    let text = ''
    let truncated = false
    try {
      const result = await callGemini(dynamicPrompt, label, {
        shared,
        thinkingLevel,
        projectId: ctx.projectId,
        cacheResourceName: ctx.cacheResourceName,
        onCacheCreated: ctx.onCacheCreated,
      })
      text = result.text
      truncated = result.truncated
    } catch (err: any) {
      console.error(`[Script Gen V2] Chunk call failed (${label}):`, err?.message || err)
      continue
    }

    const parsed = parseChunkResponse(text)
    text = ''
    const scenes = parsed.scenes.slice().sort((a, b) => (a.sceneNumber || 0) - (b.sceneNumber || 0))

    if (scenes.length > best.length) best = scenes

    // Recursive halving down to 1 scene eliminates MAX_TOKENS truncation corruption on dense features.
    if (truncated && chunk.sceneCount > 1 && depth < 4) {
      const halves = halveChunk(chunk)
      if (halves) {
        console.warn(
          `[Script Gen V2] ${label} truncated (depth=${depth}); splitting into ${halves[0].sceneCount}+${halves[1].sceneCount} scenes`
        )
        const recovered: any[] = []
        for (const half of halves) {
          const halfScenes = await generateSceneChunk(shared, half, {
            ...ctx,
            continuityLedger: localLedger,
            depth: depth + 1,
          })
          recovered.push(...halfScenes)
          if (halfScenes.length > 0 && localLedger) {
            localLedger = updateContinuityLedgerDeterministic(localLedger, halfScenes)
          }
        }
        if (recovered.length > best.length) best = recovered
        break
      }
    }

    if (scenes.length > chunk.sceneCount) {
      console.log(
        `[Script Gen V2] ${label} returned ${scenes.length} scenes (assigned ${chunk.sceneCount}); keeping continuation scenes`
      )
    }

    if (best.length >= chunk.sceneCount) break

    if (attempt < MAX_CHUNK_ATTEMPTS) {
      console.warn(
        `[Script Gen V2] ${label} returned ${scenes.length}/${chunk.sceneCount} scenes; retrying`
      )
    }
  }

  if (best.length < chunk.sceneCount) {
    console.warn(
      `[Script Gen V2] ${describeChunk(chunk)} short after retries: ${best.length}/${chunk.sceneCount} scenes`
    )
  }

  const stamped = stampChunkProvenance(best, chunk)
  ctx.onChunkScenes?.(stamped.length)
  return stamped
}

/**
 * Parse one chunk response into a scenes array.
 *
 * Beats are the only story payload the model returns now; legacy `action` /
 * `dialogue` / `narration` are derived downstream by `applyBeatsToScene`.
 */
function parseChunkResponse(response: string): { scenes: any[] } {
  let parsedScenes: any[] = []
  
  try {
    const cleaned = sanitizeJsonString(response)
    const parsed = JSON.parse(cleaned)
    parsedScenes = parsed.scenes || []
  } catch (parseError: any) {
    console.warn('[Parse Chunk] Full parse failed, attempting extraction...', parseError.message.substring(0, 100))
    
    // Try to extract scenes using brace-counting
    try {
      const extractedScenes: any[] = []
      const sceneStartPattern = /"sceneNumber"\s*:\s*(\d+)/g
      let match: RegExpExecArray | null
      
      while ((match = sceneStartPattern.exec(response)) !== null) {
        const sceneNumber = parseInt(match[1])
        const startPos = match.index
        
        // Find the opening brace before "sceneNumber"
        let openBracePos = startPos
        while (openBracePos > 0 && response[openBracePos] !== '{') {
          openBracePos--
        }
        
        if (response[openBracePos] !== '{') continue
        
        // Count braces to find matching close
        let braceCount = 0
        let inString = false
        let escaped = false
        let endPos = openBracePos
        
        for (let i = openBracePos; i < response.length; i++) {
          const char = response[i]
          
          if (escaped) { escaped = false; continue }
          if (char === '\\') { escaped = true; continue }
          if (char === '"') { inString = !inString; continue }
          
          if (!inString) {
            if (char === '{') braceCount++
            else if (char === '}') {
              braceCount--
              if (braceCount === 0) { endPos = i + 1; break }
            }
          }
        }
        
        if (braceCount === 0 && endPos > openBracePos) {
          const sceneText = response.substring(openBracePos, endPos)
          try {
            const scene = JSON.parse(sceneText)
            if (scene.sceneNumber) {
              extractedScenes.push(scene)
            }
          } catch {
            // Try sanitizing
            try {
              const sanitized = sanitizeJsonString(sceneText)
              const scene = JSON.parse(sanitized)
              if (scene.sceneNumber) extractedScenes.push(scene)
            } catch { /* skip */ }
          }
        }
      }
      
      if (extractedScenes.length > 0) {
        parsedScenes = extractedScenes.sort((a, b) => a.sceneNumber - b.sceneNumber)
        console.log(`[Parse Chunk] Recovered ${parsedScenes.length} scenes via extraction`)
      }
    } catch (extractError) {
      console.error('[Parse Chunk] Extraction failed:', extractError)
    }
  }
  
  // Process and normalize scenes
  return {
    scenes: parsedScenes.map((s: any, idx: number) => ({
      ...(typeof s.id === 'string' && s.id.trim() ? { id: s.id.trim() } : {}),
      ...(typeof s.sceneId === 'string' && s.sceneId.trim() ? { sceneId: s.sceneId.trim() } : {}),
      sceneNumber: s.sceneNumber || idx + 1,
      heading: s.heading || `SCENE ${idx + 1}`,
      cinematicType: s.cinematicType,
      // Blueprint provenance drives beat grouping in the UI and the
      // decomposition audit — it must survive parsing.
      ...(typeof s.blueprintBeatIndex === 'number'
        ? { blueprintBeatIndex: s.blueprintBeatIndex }
        : {}),
      ...(typeof s.blueprintBeatTitle === 'string'
        ? { blueprintBeatTitle: s.blueprintBeatTitle }
        : {}),
      characters: s.characters || [],
      ...(Array.isArray(s.sceneCharacters) ? { sceneCharacters: s.sceneCharacters } : {}),
      ...(typeof s.locationAssetId === 'string' && s.locationAssetId
        ? { locationAssetId: s.locationAssetId }
        : {}),
      action: s.action || '',
      narration: s.narration || '',
      // The arc and its score are planned before the beats and consumed after
      // them by ensureSceneBeats, so both must survive parsing. Dropping
      // `movements` here silently downgrades every scene to a derived arc.
      movements: Array.isArray(s.movements) ? s.movements : undefined,
      musicCues: Array.isArray(s.musicCues) ? s.musicCues : undefined,
      beats: Array.isArray(s.beats) ? s.beats : undefined,
      dialogue: Array.isArray(s.dialogue) ? s.dialogue : [],
      creditLines: Array.isArray(s.creditLines) ? s.creditLines : undefined,
      visualDescription: s.visualDescription || s.action || '',
      // Preserve the model's own pacing. Keep a small 4s video-sanity floor for
      // provided values (smallest Veo bucket), and only default to 60s when the
      // model gave no usable duration. We no longer force every scene up to 45s.
      duration: (typeof s.duration === 'number' && s.duration > 0) ? Math.max(4, s.duration) : 60,
      sfx: Array.isArray(s.sfx) ? s.sfx : [],
      music: s.music?.description
        ? { ...s.music, description: adaptPromptForLyria(s.music.description) }
        : s.music || undefined,
      isExpanded: true
    }))
  }
}

/**
 * `finishReason` is returned alongside the text: a MAX_TOKENS stop means the
 * chunk was too large to emit, which the caller recovers from by halving it.
 * Swallowing it made truncated scripts look like successful ones.
 */
async function callGemini(
  dynamicPrompt: string,
  label: string,
  opts?: {
    shared?: SharedScriptContext
    thinkingLevel?: GeminiThinkingLevel
    projectId?: string
    cacheResourceName?: string
    onCacheCreated?: (resourceName: string) => void
  }
): Promise<{ text: string; truncated: boolean }> {
  const thinkingLevel = opts?.thinkingLevel ?? 'high'
  console.log(`[Generate Script V2] Calling Vertex AI Gemini (${label}, thinking=${thinkingLevel})...`)

  const result = opts?.shared
    ? await generateTextCacheAware(dynamicPrompt, {
        model: getScriptGenerationModel(),
        temperature: 0.7,
        maxOutputTokens: 32768,
        timeoutMs: 180000,
        thinkingLevel,
        surface: 'script_chunk',
        projectId: opts.projectId,
        cacheZone: 'batch_script',
        sceneflowProjectId: opts.projectId,
        cacheResourceName: opts.cacheResourceName,
        cacheTtlMinutes: 20,
        systemInstruction: `${opts.shared.persona} for the following production.`,
        cacheContextParts: [
          { text: opts.shared.storyBlock },
          { text: opts.shared.craftBlock },
        ],
      })
    : await generateText(dynamicPrompt, {
        model: getScriptGenerationModel(),
        temperature: 0.7,
        maxOutputTokens: 32768,
        timeoutMs: 180000,
        thinkingLevel,
        surface: 'script_chunk',
        projectId: opts?.projectId,
      })

  const createdCacheResourceName =
    'cacheEntry' in result && result.cacheEntry
      ? (result.cacheEntry as { resourceName?: string }).resourceName
      : undefined
  if (createdCacheResourceName && opts?.onCacheCreated) {
    opts.onCacheCreated(createdCacheResourceName)
  }

  const text = result.text || ''
  const truncated = result.finishReason === 'MAX_TOKENS'

  console.log(
    `[Gemini Response] ${label}: ${text.length} chars, finishReason=${result.finishReason ?? 'unknown'}, cached=${Boolean('usedCache' in result && result.usedCache)}`
  )
  if (truncated) {
    console.warn(`[Gemini Response] ${label} hit the output token ceiling — response is incomplete`)
  }

  return { text, truncated }
}

function sanitizeJsonString(jsonStr: string): string {
  // Memory safety: reject extremely large responses that would cause OOM
  const MAX_SAFE_SIZE = 150000 // 150KB max - prevents OOM during sanitization
  if (jsonStr.length > MAX_SAFE_SIZE) {
    console.error(`[Sanitize] Response too large (${jsonStr.length} chars > ${MAX_SAFE_SIZE}), truncating`)
    jsonStr = jsonStr.substring(0, MAX_SAFE_SIZE)
  }
  
  // Remove markdown code fences
  let cleaned = jsonStr.replace(/```json\n?|```/g, '').trim()
  
  // First attempt: try to parse as-is (FAST PATH)
  try {
    JSON.parse(cleaned)
    return cleaned  // Success - return immediately without heavy processing
  } catch (firstError: any) {
    // Only proceed with heavy sanitization if parse failed
    console.warn('[Sanitize] Initial parse failed, applying fixes:', firstError.message.substring(0, 100))
  }
  
  // SLOW PATH: Only run if needed
  try {
    // Debug what we're working with
    console.log('[Sanitize] Raw first 200 chars:', cleaned.substring(0, 200))
    console.log('[Sanitize] Starts with:', cleaned.charAt(0), 'Code:', cleaned.charCodeAt(0))
    
    // STEP 1: Fix control characters in strings using state machine (most critical)
    // Use array.push instead of string concat for memory efficiency
    const resultChars: string[] = []
    let inString = false
    let escaped = false
    
    for (let i = 0; i < cleaned.length; i++) {
      const char = cleaned[i]
      const code = cleaned.charCodeAt(i)
      
      // Handle escape sequences
      if (escaped) {
        resultChars.push(char)
        escaped = false
        continue
      }
      
      // Check for backslash (escape character)
      if (char === '\\' && inString) {
        resultChars.push(char)
        escaped = true
        continue
      }
      
      // Check for quotes (string delimiters)
      if (char === '"') {
        inString = !inString
        resultChars.push(char)
        continue
      }
      
      // Inside a string: escape control characters
      if (inString) {
        if (char === '\n') {
          resultChars.push('\\', 'n')
        } else if (char === '\r') {
          resultChars.push('\\', 'r')
        } else if (char === '\t') {
          resultChars.push('\\', 't')
        } else if (code >= 0x00 && code <= 0x1F && code !== 0x09 && code !== 0x0A && code !== 0x0D) {
          // Skip other control characters (don't include them)
          continue
        } else {
          resultChars.push(char)
        }
      } else {
        // Outside strings: keep everything as-is (including formatting newlines)
        resultChars.push(char)
      }
    }
    
    // Join array once at the end (more memory efficient than string concat in loop)
    cleaned = resultChars.join('')
    
    // STEP 2: Remove trailing commas (lightweight fix)
    cleaned = cleaned
      .replace(/,\s*([}\]])/g, '$1')
      .trim()
    
    // Try parse after these two critical fixes
    console.log('[Sanitize] After control char fix, first 200:', cleaned.substring(0, 200))
    try {
      JSON.parse(cleaned)
      console.log('[Sanitize] SUCCESS after control char fix')
      return cleaned
    } catch (err: any) {
      console.warn('[Sanitize] Still failed after control char fix:', err.message.substring(0, 100))
    }
    
    // Check if response looks truncated (ends mid-structure)
    const endsWithComma = /,\s*$/.test(cleaned)
    const endsWithColon = /:\s*$/.test(cleaned)
    const endsWithOpenBrace = /[{\[]\s*$/.test(cleaned)

    if (endsWithComma || endsWithColon || endsWithOpenBrace) {
      console.warn('[Sanitize] Response appears truncated, removing incomplete structure')
      // Remove the incomplete trailing structure
      cleaned = cleaned.replace(/,\s*$/, '')
      cleaned = cleaned.replace(/:\s*$/, ': ""')
      cleaned = cleaned.replace(/[{\[]\s*$/, '')
      
      // Count unclosed braces/brackets to close them properly
      let openBraces = 0
      let openBrackets = 0
      let inString = false
      let escaped = false
      
      for (let i = 0; i < cleaned.length; i++) {
        const char = cleaned[i]
        
        if (escaped) {
          escaped = false
          continue
        }
        
        if (char === '\\') {
          escaped = true
          continue
        }
        
        if (char === '"') {
          inString = !inString
          continue
        }
        
        if (!inString) {
          if (char === '{') openBraces++
          if (char === '}') openBraces--
          if (char === '[') openBrackets++
          if (char === ']') openBrackets--
        }
      }
      
      // Remove any trailing incomplete object/array
      let lastCompleteIdx = cleaned.lastIndexOf('}')
      if (lastCompleteIdx > 0) {
        const beforeClose = cleaned.substring(0, lastCompleteIdx + 1)
        const afterClose = cleaned.substring(lastCompleteIdx + 1).trim()
        
        // If there's incomplete data after last }, remove it
        if (afterClose && afterClose !== ',' && !afterClose.match(/^[\s,]*[\]}]$/)) {
          console.log('[Sanitize] Removing incomplete data after last complete object')
          cleaned = beforeClose
          
          // Recalculate braces/brackets after truncation
          openBraces = 0
          openBrackets = 0
          inString = false
          escaped = false
          
          for (let i = 0; i < cleaned.length; i++) {
            const char = cleaned[i]
            
            if (escaped) {
              escaped = false
              continue
            }
            
            if (char === '\\') {
              escaped = true
              continue
            }
            
            if (char === '"') {
              inString = !inString
              continue
            }
            
            if (!inString) {
              if (char === '{') openBraces++
              if (char === '}') openBraces--
              if (char === '[') openBrackets++
              if (char === ']') openBrackets--
            }
          }
        }
      }
      
      // Close unclosed structures
      console.log('[Sanitize] Unclosed braces:', openBraces, 'brackets:', openBrackets)
      for (let i = 0; i < openBrackets; i++) {
        cleaned += ']'
      }
      for (let i = 0; i < openBraces; i++) {
        cleaned += '}'
      }
    }
    
    // Try again after truncation fix
    try {
      JSON.parse(cleaned)
      return cleaned
    } catch {}
    
    // Handle unterminated strings (common with truncated responses)
    const lastQuoteIndex = cleaned.lastIndexOf('"')
    const hasUnclosedString = lastQuoteIndex !== -1 && (cleaned.match(/"/g) || []).length % 2 !== 0

    if (hasUnclosedString) {
      // Find the last properly closed structure before the unterminated string
      let truncateAt = lastQuoteIndex
      
      // Look backwards for the last comma or opening brace before this quote
      for (let i = lastQuoteIndex - 1; i >= 0; i--) {
        if (cleaned[i] === ',' || cleaned[i] === '{' || cleaned[i] === '[') {
          truncateAt = i
          break
        }
      }
      
      // Truncate at that point
      cleaned = cleaned.substring(0, truncateAt)
      console.warn('[Sanitize] Truncated unterminated string at position', lastQuoteIndex)
    }
    
    // Try again after unterminated string fix
    try {
      JSON.parse(cleaned)
      return cleaned
    } catch {}
    
    // Fix unescaped newlines in strings (lightweight, targeted approach)
    // This regex is much simpler and won't cause memory issues
    cleaned = cleaned.replace(/"([^"]*?)(\r?\n)([^"]*?)"/g, (match, before, newline, after) => {
      // Only process if this looks like an error (newline in middle of string content)
      if (before && after) {
        return `"${before}\\n${after}"`
      }
      return match
    })
    
    // Try again after newline fix
    try {
      JSON.parse(cleaned)
      return cleaned
    } catch {}
    
    // FINAL STEP: Balance all braces/brackets
    // This runs after all truncation/string fixes
    const finalOpenBraces = (cleaned.match(/{/g) || []).length
    const finalCloseBraces = (cleaned.match(/}/g) || []).length
    const finalOpenBrackets = (cleaned.match(/\[/g) || []).length
    const finalCloseBrackets = (cleaned.match(/\]/g) || []).length
    
    if (finalOpenBraces > finalCloseBraces) cleaned += '}'.repeat(finalOpenBraces - finalCloseBraces)
    if (finalOpenBrackets > finalCloseBrackets) cleaned += ']'.repeat(finalOpenBrackets - finalCloseBrackets)
    
    // Try final parse before heavy fixes
    try {
      JSON.parse(cleaned)
      return cleaned
    } catch {}
    
    // HEAVY FIX: Only if lightweight fixes didn't work
    // Process control characters in strings
      cleaned = cleaned.replace(
      /"((?:[^"\\]|\\.){0,5000})"/g,  // Add length limit to prevent catastrophic backtracking
        (match, stringContent) => {
        if (stringContent.length > 5000) {
          // Truncate extremely long strings to prevent memory issues
          stringContent = stringContent.substring(0, 5000) + '...'
        }
        
          const fixed = stringContent
          .replace(/[\x00-\x08\x0B-\x0C\x0E-\x1F]/g, (char: string) => {
              const code = char.charCodeAt(0)
            if (code === 9) return '\\t'
            if (code === 10) return '\\n'
            if (code === 13) return '\\r'
            return ' '
          })
        
          return `"${fixed}"`
        }
      )
      
    // Final balance after heavy fixes
    const heavyOpenBraces = (cleaned.match(/{/g) || []).length
    const heavyCloseBraces = (cleaned.match(/}/g) || []).length
    const heavyOpenBrackets = (cleaned.match(/\[/g) || []).length
    const heavyCloseBrackets = (cleaned.match(/\]/g) || []).length
    
    if (heavyOpenBraces > heavyCloseBraces) cleaned += '}'.repeat(heavyOpenBraces - heavyCloseBraces)
    if (heavyOpenBrackets > heavyCloseBrackets) cleaned += ']'.repeat(heavyOpenBrackets - heavyCloseBrackets)
    
      JSON.parse(cleaned)
      return cleaned
      
    } catch (secondError: any) {
    console.error('[Sanitize] Failed after all attempts')
    throw secondError
  }
}

// Normalize character names for deduplication
function normalizeCharacterName(name: string): string {
  if (!name) return ''
  
  // Use canonical normalization
  return toCanonicalName(name).toUpperCase()
}

function extractCharacters(scenes: any[], includeNarrator = true): any[] {
  const extracted = extractCharactersFromScenes(scenes)
  if (includeNarrator) return extracted
  return extracted.filter(
    (c) =>
      String(c.role || '').toLowerCase() !== 'narrator' &&
      !String(c.name || '').toUpperCase().includes('NARRATOR')
  )
}

