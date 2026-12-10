/**
 * Promo scene upsert + narration/music generation.
 *
 * POST /api/publish/promo/scene
 * body: { projectId, action: 'plan' | 'upsert' | 'timeline' | 'narration' | 'music', beatPlan?, ... }
 */

import { NextRequest, NextResponse } from 'next/server'
import { sequelize } from '@/config/database'
import Project from '@/models/Project'
import { assertProjectAccess, getAuthenticatedUserId } from '@/lib/projectAccess'
import { generateText } from '@/lib/vertexai/gemini'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import { getSceneProductionStateFromMetadata } from '@/lib/final-cut/projectProductionState'
import { clampGenerationDuration } from '@/lib/audio/lyriaClient'
import { generateMusicTrackServer } from '@/lib/audio/musicClient'
import { getContainerAudioDurationSeconds } from '@/lib/audio/audioContainerDuration'
import { chunkNarrationText } from '@/lib/blueprint/sectionNarrationText'
import {
  findCachedNarrationAudio,
  hashNarrationAudio,
  narrationAudioPathname,
  storeNarrationAudio,
} from '@/lib/blueprint/narrationAudioCache'
import { analyzePromoPlan } from '@/lib/publish/analyzePromoPlan'
import { buildPromoShotCatalog } from '@/lib/publish/promoShotCatalog'
import { normalizePromoModelPlan, planPromoTrailerWithModel } from '@/lib/publish/promoPlanModel'
import { treatmentBeatsFromMetadata } from '@/lib/script/sceneDecomposition'
import { promoLanguageName, promoNarrationWordBudget } from '@/lib/publish/promoLanguage'
import {
  buildPromoNarrationPrompt,
  mergePromoDialogueAudio,
  mergePromoNarrationCues,
  promoNarrationLineFromScene,
  promoNarrationShotsFromPlan,
  unwrapPromoNarrationText,
} from '@/lib/publish/promoNarrationScript'
import {
  buildNarrationPlanningInputsFromBeats,
  planShotAlignedNarrationCuesWithModel,
  synthesizeCuesForLanguages,
} from '@/lib/audio/narrationCueServerService'
import {
  applySceneNarrationCues,
  beatHasOnCameraDialogue,
  parsePersistedNarrationCues,
} from '@/lib/script/sceneNarrationCues'
import { upsertPublishingState } from '@/lib/publish/publishingState'
import {
  planPromoTrailer,
  DEFAULT_TRAILER_SEC,
  MAX_TRAILER_SEC,
  MIN_TRAILER_SEC,
} from '@/lib/publish/trailerPlanner'
import { normalizeStreamLanguage } from '@/lib/scene/languageClipVersions'
import { resolvePromoNarrationVoiceId } from '@/lib/publish/promoNarrationVoice'
import { promoShotIncluded, sanitizePromoTimeline } from '@/lib/publish/promoTimeline'
import { resolveProjectArtStyle } from '@/lib/vision/artStyle'
import {
  DEFAULT_GEMINI_TTS_MODEL,
  NARRATION_CHUNK_BYTES,
} from '@/lib/tts/blueprintTtsConstants'
import { synthesizeGeminiFlashMp3 } from '@/lib/tts/geminiFlashTts'
import { resolveGeminiTtsLanguageCode } from '@/lib/tts/googleTtsLocale'
import {
  createAudienceDefinition,
  formatAudienceDefinitionForPrompt,
  type AudienceDefinition,
} from '@/lib/types/audienceResonance'
import type {
  ProjectPublishingPromo,
  ProjectPublishingState,
  PromoCampaignConfig,
  PromoCampaignPresetId,
  PromoTrailerBeatPlan,
} from '@/types/publishingAssets'
import {
  buildPromoMusicPromptForCampaign,
  buildPromoSceneFromPlan,
  buildPromoSceneMusicCues,
  findPromoSceneIndex,
  getPromoCampaignPreset,
  removePromoSceneFromScenes,
  upsertPromoSceneInScenes,
} from '@/lib/publish/buildPromoScene'
import { CreditService } from '@/services/CreditService'
import { AUDIO_CREDITS, TEXT_CREDITS } from '@/lib/credits/creditCosts'
import { executeMeteredProviderCall } from '@/lib/credits/meteredGateway'

export const dynamic = 'force-dynamic'
export const maxDuration = 120
export const runtime = 'nodejs'

function getScenesFromMetadata(metadata: Record<string, unknown>): unknown[] {
  const visionPhase = metadata.visionPhase as Record<string, unknown> | undefined
  const scriptWrapper = visionPhase?.script as
    | { script?: { scenes?: unknown[] }; scenes?: unknown[] }
    | undefined
  return scriptWrapper?.script?.scenes ?? scriptWrapper?.scenes ?? []
}

function setScenesOnMetadata(
  metadata: Record<string, unknown>,
  scenes: unknown[]
): Record<string, unknown> {
  const visionPhase = { ...((metadata.visionPhase as Record<string, unknown>) || {}) }
  const scriptWrapper = { ...((visionPhase.script as Record<string, unknown>) || {}) }
  if (
    scriptWrapper.script &&
    typeof scriptWrapper.script === 'object' &&
    !Array.isArray(scriptWrapper.script)
  ) {
    scriptWrapper.script = {
      ...(scriptWrapper.script as Record<string, unknown>),
      scenes,
    }
  } else {
    scriptWrapper.scenes = scenes
  }
  visionPhase.script = scriptWrapper
  visionPhase.scriptUpdatedAt = new Date().toISOString()
  return { ...metadata, visionPhase }
}

function seedProductionOnMetadata(
  metadata: Record<string, unknown>,
  sceneId: string,
  productionSeed: Record<string, unknown>
): Record<string, unknown> {
  const visionPhase = { ...((metadata.visionPhase as Record<string, unknown>) || {}) }
  const production = {
    ...((visionPhase.production as Record<string, unknown>) || {}),
  }
  const scenes = {
    ...((production.scenes as Record<string, unknown>) || {}),
    [sceneId]: {
      ...((scenesExisting(production, sceneId) as Record<string, unknown>) || {}),
      ...productionSeed,
      sceneId,
      updatedAt: new Date().toISOString(),
    },
  }
  production.scenes = scenes
  visionPhase.production = production
  return { ...metadata, visionPhase }
}

function scenesExisting(
  production: Record<string, unknown>,
  sceneId: string
): unknown {
  const scenes = production.scenes as Record<string, unknown> | undefined
  return scenes?.[sceneId]
}

function removeProductionSceneOnMetadata(
  metadata: Record<string, unknown>,
  sceneId: string
): Record<string, unknown> {
  const visionPhase = { ...((metadata.visionPhase as Record<string, unknown>) || {}) }
  const production = visionPhase.production as Record<string, unknown> | undefined
  const prodScenes = production?.scenes as Record<string, unknown> | undefined
  if (!prodScenes || !(sceneId in prodScenes)) return metadata
  const nextProdScenes = { ...prodScenes }
  delete nextProdScenes[sceneId]
  visionPhase.production = {
    ...production,
    scenes: nextProdScenes,
  }
  return { ...metadata, visionPhase }
}

function readPublishingState(
  metadata: Record<string, unknown>
): ProjectPublishingState | undefined {
  const visionPhase = metadata.visionPhase as { publishing?: ProjectPublishingState } | undefined
  return visionPhase?.publishing
}

function readScriptUpdatedAt(metadata: Record<string, unknown>): string | undefined {
  const visionPhase = metadata.visionPhase as { scriptUpdatedAt?: string } | undefined
  return typeof visionPhase?.scriptUpdatedAt === 'string' ? visionPhase.scriptUpdatedAt : undefined
}

function readSceneProductionEntry(
  metadata: Record<string, unknown>,
  sceneId: string
): Record<string, unknown> | undefined {
  const visionPhase = metadata.visionPhase as
    | { production?: { scenes?: Record<string, unknown> } }
    | undefined
  const entry = visionPhase?.production?.scenes?.[sceneId]
  return entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : undefined
}

function mergeProductionStatesForCatalog(
  dbState: Record<string, unknown> | undefined,
  clientSlimState: Record<string, unknown> | undefined
): Record<string, unknown> {
  if (!clientSlimState || typeof clientSlimState !== 'object') {
    return dbState || {}
  }
  if (!dbState || typeof dbState !== 'object') {
    return clientSlimState
  }
  return {
    ...dbState,
    ...clientSlimState,
  }
}

async function commitPromoMetadataMutation(
  projectId: string,
  mutator: (latestMetadata: Record<string, unknown>) => Record<string, unknown>
): Promise<Record<string, unknown>> {
  return sequelize.transaction(async (transaction) => {
    const locked = await Project.findByPk(projectId, {
      transaction,
      lock: transaction.LOCK.UPDATE,
    })
    if (!locked) {
      throw new Error('Project not found')
    }
    const latestMetadata = { ...((locked.metadata as Record<string, unknown>) || {}) }
    const nextMetadata = mutator(latestMetadata)
    locked.metadata = nextMetadata as any
    locked.changed('metadata', true)
    await locked.save({ transaction })
    return nextMetadata
  })
}

function clampTrailerSec(value: number | undefined): number {
  const target = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_TRAILER_SEC
  return Math.min(MAX_TRAILER_SEC, Math.max(MIN_TRAILER_SEC, Math.round(target)))
}

function audiencePromptText(raw: unknown): string | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const description = (raw as { description?: unknown }).description
  if (typeof description !== 'string' || !description.trim()) return undefined
  return formatAudienceDefinitionForPrompt(createAudienceDefinition(raw as Partial<AudienceDefinition>))
}

function readPromo(metadata: Record<string, unknown>): ProjectPublishingPromo | undefined {
  const visionPhase = metadata.visionPhase as { publishing?: ProjectPublishingState } | undefined
  return visionPhase?.publishing?.promo
}

function mergePromoPublishing(
  metadata: Record<string, unknown>,
  patch: Partial<ProjectPublishingPromo>,
  campaignPatch?: Partial<PromoCampaignConfig> & { id: string }
): Record<string, unknown> {
  const current = readPromo(metadata) || {}
  const languages = Array.from(
    new Set([...(current.languages || []), ...(patch.languages || [])].filter(Boolean))
  )
  let campaigns = Array.isArray(current.campaigns) ? [...current.campaigns] : []
  if (campaignPatch?.id) {
    const existingIdx = campaigns.findIndex((c) => c.id === campaignPatch.id)
    const now = new Date().toISOString()
    if (existingIdx >= 0) {
      const prev = campaigns[existingIdx]!
      const mergedLangs = Array.from(
        new Set([...(prev.languages || []), ...(campaignPatch.languages || [])].filter(Boolean))
      )
      campaigns[existingIdx] = {
        ...prev,
        ...campaignPatch,
        name: campaignPatch.name?.trim() || prev.name || 'Promo Trailer',
        languages: mergedLangs.length > 0 ? mergedLangs : prev.languages,
        updatedAt: now,
      }
    } else {
      campaigns.push({
        id: campaignPatch.id,
        name: campaignPatch.name?.trim() || 'Promo Trailer',
        preset: campaignPatch.preset,
        campaignObjective: campaignPatch.campaignObjective,
        audienceDefinition: campaignPatch.audienceDefinition,
        targetDurationSec: campaignPatch.targetDurationSec,
        aspect: campaignPatch.aspect,
        primaryLanguage: campaignPatch.primaryLanguage,
        languages: campaignPatch.languages,
        createdAt: now,
        updatedAt: now,
      })
    }
  }
  const promo: ProjectPublishingPromo = {
    ...current,
    ...patch,
    ...(campaignPatch?.id ? { activePromoId: campaignPatch.id } : {}),
    ...(campaigns.length > 0 ? { campaigns } : {}),
    languages: languages.length > 0 ? languages : current.languages,
    trailersByLanguage: patch.trailersByLanguage
      ? { ...current.trailersByLanguage, ...patch.trailersByLanguage }
      : current.trailersByLanguage,
  }
  return upsertPublishingState(metadata, { promo })
}

function promoSceneForRebuild(
  clientPromoScene: Record<string, unknown> | null | undefined,
  metadata: Record<string, unknown>,
  language: string,
  promoId?: string,
  createNew?: boolean
): { existing: Record<string, unknown> | null; narrationLine?: string } {
  if (createNew) return { existing: null }
  const storedScenes = getScenesFromMetadata(metadata)
  const storedIdx = findPromoSceneIndex(storedScenes, promoId)
  const stored = storedIdx >= 0 ? (storedScenes[storedIdx] as Record<string, unknown>) : null
  const client =
    clientPromoScene &&
    typeof clientPromoScene === 'object' &&
    (!promoId || !clientPromoScene.id || String(clientPromoScene.id) === promoId)
      ? clientPromoScene
      : null
  const dialogueAudio = mergePromoDialogueAudio(client, stored)
  const sceneNarrationCues = mergePromoNarrationCues(client, stored)
  if (!client && !stored && !dialogueAudio && !sceneNarrationCues) return { existing: null }
  const existing: Record<string, unknown> = {
    ...(stored ?? {}),
    ...(client ?? {}),
    ...(dialogueAudio ? { dialogueAudio } : {}),
    ...(sceneNarrationCues ? { sceneNarrationCues } : {}),
  }
  return {
    existing,
    narrationLine: promoNarrationLineFromScene(existing, language),
  }
}

async function generatePromoNarrationScript(opts: {
  title: string
  logline?: string
  genre?: string
  shots: ReturnType<typeof promoNarrationShotsFromPlan>
  targetDurationSec: number
  language: string
  audienceText?: string
  campaignStrategyText?: string
}): Promise<string> {
  const budget = promoNarrationWordBudget(opts.targetDurationSec)
  const combinedAudience = [opts.audienceText, opts.campaignStrategyText]
    .filter(Boolean)
    .join('\n')
  const prompt = buildPromoNarrationPrompt({
    title: opts.title,
    logline: opts.logline,
    genre: opts.genre,
    shots: opts.shots,
    targetDurationSec: opts.targetDurationSec,
    languageName: promoLanguageName(opts.language),
    audienceText: combinedAudience || undefined,
    minWords: budget.minWords,
    maxWords: budget.maxWords,
  })

  const result = await generateText(prompt, {
    model: getGeminiTextModel('flash'),
    temperature: 0.7,
    maxOutputTokens: 512,
    responseMimeType: 'text/plain',
    thinkingLevel: 'minimal',
  })
  const narrationText = unwrapPromoNarrationText(result.text)
  if (!narrationText) {
    throw new Error('Promo narration came back empty')
  }
  return narrationText
}

async function synthesizeNarrationTts(opts: {
  text: string
  language: string
  voiceId: string
}): Promise<{ audioUrl: string; durationSec?: number } | null> {
  try {
    const languageCode = resolveGeminiTtsLanguageCode(opts.language)
    const voiceId = opts.voiceId
    const model = process.env.GEMINI_TTS_MODEL?.trim() || DEFAULT_GEMINI_TTS_MODEL
    const pathname = narrationAudioPathname(
      hashNarrationAudio({
        text: opts.text,
        voiceId,
        languageCode,
        model,
      })
    )
    const cached = await findCachedNarrationAudio(pathname)
    if (cached) return { audioUrl: cached }

    const chunks = chunkNarrationText(opts.text, NARRATION_CHUNK_BYTES)
    const buffers: Buffer[] = []
    for (const chunk of chunks) {
      buffers.push(
        await synthesizeGeminiFlashMp3({
          text: chunk,
          voiceId,
          languageCode,
          audioType: 'narration',
        })
      )
    }
    const audio = buffers.length === 1 ? buffers[0]! : Buffer.concat(buffers)
    if (!audio.length) return null
    const stored = await storeNarrationAudio(pathname, audio)
    if (!stored) return null
    const durationSec = getContainerAudioDurationSeconds(audio)
    return {
      audioUrl: stored,
      ...(durationSec && durationSec > 0 ? { durationSec: Math.round(durationSec * 10) / 10 } : {}),
    }
  } catch (err) {
    console.warn('[Promo Scene] TTS error:', err)
    return null
  }
}

export async function POST(request: NextRequest) {
  try {
    const ownerUserId = await getAuthenticatedUserId(request)
    if (!ownerUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await sequelize.authenticate()

    const body = (await request.json()) as {
      projectId?: string
      action?: 'plan' | 'upsert' | 'timeline' | 'narration' | 'music' | 'delete'
      promoId?: string
      createNew?: boolean
      campaignName?: string
      campaignPreset?: PromoCampaignPresetId
      campaignObjective?: string
      targetLanguages?: string[]
      targetDurationSec?: number
      heroBeatIds?: string[]
      sceneScores?: Record<number, number>
      scenes?: unknown[]
      clientPromoScene?: Record<string, unknown>
      beatPlan?: PromoTrailerBeatPlan[]
      sceneProductionState?: Record<string, unknown>
      audienceDefinition?: Partial<AudienceDefinition>
      directorNotes?: string
      language?: string
      aspect?: '16:9' | '9:16'
      legacyOwnerId?: string
      speakerType?: 'narrator' | 'character'
      characterId?: string
      characterName?: string
      autoAddNarration?: boolean
      regenerateScript?: boolean
      musicPrompt?: string
      cueId?: string
    }

    const projectId = (body.projectId || '').trim()
    const action = body.action || 'upsert'
    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
    }

    const access = await assertProjectAccess(projectId, ownerUserId, body.legacyOwnerId)
    if (!access.ok) {
      const error =
        access.status === 403
          ? 'You do not have permission to update this project'
          : access.error
      return NextResponse.json({ error }, { status: access.status })
    }
    const project = access.project

    const metadata = { ...(project.metadata || {}) } as Record<string, unknown>
    const dbScenes = getScenesFromMetadata(metadata)
    const clientScenes = Array.isArray(body.scenes) ? body.scenes : null
    // Prefer authoritative DB scenes so multi-MB client `scenes` never need to be sent
    // (and stale client story scenes never clobber DB state); fall back to `clientScenes` only if DB is empty.
    const scenes = dbScenes.length ? dbScenes : (clientScenes ?? [])
    if (!scenes.length) {
      return NextResponse.json({ error: 'Project has no scenes' }, { status: 400 })
    }

    const requestedPromoId =
      typeof body.promoId === 'string' && body.promoId.trim() ? body.promoId.trim() : undefined
    const clientPromoScene =
      body.clientPromoScene && typeof body.clientPromoScene === 'object'
        ? body.clientPromoScene
        : clientScenes
          ? (() => {
              const idx = findPromoSceneIndex(clientScenes, requestedPromoId)
              return idx >= 0 ? (clientScenes[idx] as Record<string, unknown>) : null
            })()
          : null

    const createNew = body.createNew === true
    const campaignPreset = body.campaignPreset
    const presetDef = getPromoCampaignPreset(campaignPreset)
    const campaignName =
      typeof body.campaignName === 'string' && body.campaignName.trim()
        ? body.campaignName.trim()
        : presetDef?.name
    const campaignObjective =
      typeof body.campaignObjective === 'string' && body.campaignObjective.trim()
        ? body.campaignObjective.trim()
        : undefined

    if (action === 'delete') {
      if (!requestedPromoId) {
        return NextResponse.json({ error: 'promoId is required to delete a promo' }, { status: 400 })
      }
      const savedMetadata = await commitPromoMetadataMutation(projectId, (latestMeta) => {
        const latestScenes = getScenesFromMetadata(latestMeta)
        const baseScenes = latestScenes.length ? latestScenes : scenes
        const nextScenes = removePromoSceneFromScenes(baseScenes, requestedPromoId)
        let nextMeta = setScenesOnMetadata(latestMeta, nextScenes)
        nextMeta = removeProductionSceneOnMetadata(nextMeta, requestedPromoId)
        const currentPromo = readPromo(nextMeta) || {}
        const nextCampaigns = (currentPromo.campaigns || []).filter(
          (c) => c.id !== requestedPromoId
        )
        nextMeta = upsertPublishingState(nextMeta, {
          promo: {
            ...currentPromo,
            campaigns: nextCampaigns,
            activePromoId:
              currentPromo.activePromoId === requestedPromoId
                ? nextCampaigns[0]?.id
                : currentPromo.activePromoId,
          },
        })
        return nextMeta
      })
      return NextResponse.json({
        success: true,
        action: 'delete',
        deletedPromoId: requestedPromoId,
        publishing: readPublishingState(savedMetadata),
        scriptUpdatedAt: readScriptUpdatedAt(savedMetadata),
      })
    }

    const dbProductionState = getSceneProductionStateFromMetadata(metadata) as
      | Record<string, unknown>
      | undefined
    const productionState = mergeProductionStatesForCatalog(
      dbProductionState,
      body.sceneProductionState && typeof body.sceneProductionState === 'object'
        ? body.sceneProductionState
        : undefined
    )
    const targetDurationSec = clampTrailerSec(body.targetDurationSec ?? presetDef?.defaultDurationSec)
    const language = normalizeStreamLanguage(body.language)
    const targetLanguages = Array.from(
      new Set(
        [
          language,
          ...(Array.isArray(body.targetLanguages)
            ? body.targetLanguages.map((l) => normalizeStreamLanguage(l))
            : []),
          ...(presetDef?.recommendedLanguages || []),
        ].filter(Boolean)
      )
    )
    const audienceText =
      audiencePromptText(body.audienceDefinition) || presetDef?.defaultAudienceHint
    const url = new URL(request.url)
    const baseUrl = `${url.protocol}//${url.host}`
    const cookie = request.headers.get('cookie') || ''
    const aspect: '16:9' | '9:16' =
      body.aspect === '9:16' || body.aspect === '16:9'
        ? body.aspect
        : presetDef?.defaultAspect || '16:9'

    const promoOptions: Partial<ProjectPublishingPromo> = {
      targetDurationSec,
      languages: targetLanguages,
      aspect,
      ...(body.audienceDefinition && audienceText
        ? { audienceDefinition: createAudienceDefinition(body.audienceDefinition) }
        : {}),
    }

    const blueprintBeats = treatmentBeatsFromMetadata(metadata)
    const planInput = {
      scenes,
      sceneProductionState: productionState,
      sceneScores: body.sceneScores,
      heroBeatIds: body.heroBeatIds,
      targetDurationSec,
      title: project.title,
      logline: typeof project.description === 'string' ? project.description : undefined,
      genre: typeof project.genre === 'string' ? project.genre : undefined,
      audienceText,
      blueprintBeats,
      directorNotes: typeof body.directorNotes === 'string' ? body.directorNotes : undefined,
      currentPlan: Array.isArray(body.beatPlan) ? body.beatPlan : undefined,
      campaignPreset,
      campaignName,
      campaignObjective,
      targetLanguages,
    }

    const reviewPlan = async (beatPlan: import('@/types/publishingAssets').PromoTrailerBeatPlan[]) => {
      const visionPhase = (metadata.visionPhase as Record<string, unknown> | undefined) ?? {}
      const references = (visionPhase.references as Record<string, unknown> | undefined) ?? {}
      try {
        return await analyzePromoPlan({
          scenes,
          beatPlan,
          sceneProductionState: productionState,
          blueprintBeats,
          characters: Array.isArray(visionPhase.characters) ? visionPhase.characters : [],
          locationReferences: Array.isArray(references.locationReferences)
            ? references.locationReferences
            : [],
          objectReferences: Array.isArray(references.objectReferences)
            ? references.objectReferences
            : [],
          audienceText,
          title: project.title,
        })
      } catch (error) {
        console.warn('[Promo plan] Analysis failed:', error)
        return []
      }
    }

    if (action === 'plan') {
      const meteredPlan = await executeMeteredProviderCall({
        userId: ownerUserId,
        projectId,
        route: '/api/publish/promo/scene',
        provider: 'vertex',
        model: getGeminiTextModel('flash'),
        operation: 'promo_plan',
        flatCredits: TEXT_CREDITS.GEMINI_FLASH,
        estimatedCogsUsd: 0.02,
        meta: { action: 'plan', targetDurationSec },
        execute: async () => {
          const plan = await planPromoTrailerWithModel(planInput)
          const analysis = await reviewPlan(plan.beatPlan)
          return { plan, analysis }
        },
      })
      const { plan, analysis } = meteredPlan.result
      const savedMetadata = await commitPromoMetadataMutation(projectId, (latestMeta) =>
        mergePromoPublishing(
          latestMeta,
          promoOptions,
          requestedPromoId
            ? {
                id: requestedPromoId,
                name: campaignName || 'Promo Trailer',
                preset: campaignPreset,
                campaignObjective,
                targetDurationSec,
                aspect,
                primaryLanguage: language,
                languages: targetLanguages,
              }
            : undefined
        )
      )
      return NextResponse.json({
        success: true,
        action: 'plan',
        beatPlan: plan.beatPlan,
        totalDurationSec: plan.totalDurationSec,
        targetDurationSec: plan.targetDurationSec,
        source: plan.source,
        analysis,
        publishing: readPublishingState(savedMetadata),
        creditsCharged: meteredPlan.creditsCharged,
      })
    }

    if (action === 'timeline') {
      const catalog = buildPromoShotCatalog(planInput)
      const accepted = sanitizePromoTimeline(body.beatPlan, catalog)
      if (!accepted) {
        return NextResponse.json(
          { error: 'Each promo shot must match a source shot' },
          { status: 400 }
        )
      }
      const { existing, narrationLine } = promoSceneForRebuild(
        clientPromoScene,
        metadata,
        language,
        requestedPromoId,
        false
      )
      const { scene, productionSeed } = buildPromoSceneFromPlan({
        beatPlan: accepted,
        targetDurationSec,
        projectTitle: project.title,
        existingPromoScene: existing,
        narrationLine,
        promoId: requestedPromoId,
        campaignName,
        campaignPreset,
        campaignObjective,
        campaignLanguages: targetLanguages,
        promoAspect: aspect,
        artStyleId: resolveProjectArtStyle(metadata),
      })
      const playing = accepted.filter((beat) => promoShotIncluded(beat))
      const analysis = await reviewPlan(playing)
      const savedMetadata = await commitPromoMetadataMutation(projectId, (latestMeta) => {
        const latestScenes = getScenesFromMetadata(latestMeta)
        const baseScenes = latestScenes.length ? latestScenes : scenes
        const nextScenes = upsertPromoSceneInScenes(baseScenes, scene, {
          promoId: scene.id,
          createNew: false,
        })
        let nextMeta = setScenesOnMetadata(latestMeta, nextScenes)
        nextMeta = seedProductionOnMetadata(
          nextMeta,
          scene.id,
          productionSeed as unknown as Record<string, unknown>
        )
        nextMeta = mergePromoPublishing(nextMeta, promoOptions, {
          id: scene.id,
          name: scene.campaignName || campaignName || 'Promo Trailer',
          preset: scene.campaignPreset,
          campaignObjective: scene.campaignObjective,
          targetDurationSec,
          aspect,
          primaryLanguage: language,
          languages: targetLanguages,
        })
        return nextMeta
      })
      const totalDurationSec = playing.reduce(
        (sum, beat) => sum + (beat.durationSec ?? beat.endSec - beat.startSec),
        0
      )
      return NextResponse.json({
        success: true,
        action: 'timeline',
        beatPlan: accepted,
        totalDurationSec,
        targetDurationSec,
        analysis,
        promoScene: scene,
        promoProductionSeed: readSceneProductionEntry(savedMetadata, scene.id),
        createNew: false,
        publishing: readPublishingState(savedMetadata),
        scriptUpdatedAt: readScriptUpdatedAt(savedMetadata),
      })
    }

    if (action === 'upsert') {
      const catalog = buildPromoShotCatalog(planInput)
      const accepted =
        Array.isArray(body.beatPlan) && body.beatPlan.length
          ? normalizePromoModelPlan({
              catalog,
              picks: body.beatPlan,
              targetDurationSec,
              directorNotes: planInput.directorNotes,
            })
          : null
      const plan = accepted ?? (await planPromoTrailerWithModel(planInput))

      const { existing, narrationLine } = promoSceneForRebuild(
        clientPromoScene,
        metadata,
        language,
        requestedPromoId,
        createNew
      )
      const { scene, productionSeed } = buildPromoSceneFromPlan({
        beatPlan: plan.beatPlan,
        targetDurationSec: plan.targetDurationSec,
        projectTitle: project.title,
        existingPromoScene: existing,
        narrationLine,
        promoId: createNew ? requestedPromoId || `promo-${Date.now()}` : requestedPromoId,
        campaignName,
        campaignPreset,
        campaignObjective,
        campaignLanguages: targetLanguages,
        promoAspect: aspect,
        artStyleId: resolveProjectArtStyle(metadata),
      })

      // Auto-plan shot-aligned Narration overlay cues through the Narration section
      // whenever the promo includes visual/non-dialogue shots and has no authored cues yet.
      if (
        body.autoAddNarration !== false &&
        (!Array.isArray(scene.sceneNarrationCues) || scene.sceneNarrationCues.length === 0) &&
        scene.beats.some((beat) => !beatHasOnCameraDialogue(beat))
      ) {
        try {
          const campaignStrategyText = [presetDef?.directorStrategyPrompt, campaignObjective]
            .filter(Boolean)
            .join('\n')
          const shotInputs = buildNarrationPlanningInputsFromBeats(scene.beats, {
            promoBeatPlan: plan.beatPlan,
          })
          const plannedCues = await planShotAlignedNarrationCuesWithModel({
            title: project.title || 'Untitled',
            logline: typeof project.description === 'string' ? project.description : undefined,
            genre: typeof project.genre === 'string' ? project.genre : undefined,
            sceneHeading: scene.heading,
            isPromo: true,
            audienceText,
            campaignStrategyText: campaignStrategyText || undefined,
            directorNotes: planInput.directorNotes,
            language,
            beats: scene.beats,
            shots: shotInputs,
            speakerType: body.speakerType === 'character' ? 'character' : 'narrator',
            characterId: body.characterId,
            characterName: body.characterName,
            allowOverDialogue: false,
          })
          if (plannedCues.length > 0) {
            const applied = applySceneNarrationCues(
              scene as unknown as Record<string, unknown>,
              plannedCues
            )
            scene.sceneNarrationCues =
              (applied.sceneNarrationCues as typeof scene.sceneNarrationCues) ?? plannedCues
            scene.narrationCuesAuthoritative = true
            if (typeof applied.narration === 'string' && applied.narration.trim()) {
              scene.narration = applied.narration
            }
          }
        } catch (autoNarrationErr) {
          console.warn('[Promo Scene] Auto-narration cue planning skipped:', autoNarrationErr)
        }
      }

      const analysis = await reviewPlan(plan.beatPlan)

      const savedMetadata = await commitPromoMetadataMutation(projectId, (latestMeta) => {
        const latestScenes = getScenesFromMetadata(latestMeta)
        const baseScenes = latestScenes.length ? latestScenes : scenes
        const nextScenes = upsertPromoSceneInScenes(baseScenes, scene, {
          promoId: scene.id,
          createNew,
        })
        let nextMeta = setScenesOnMetadata(latestMeta, nextScenes)
        nextMeta = seedProductionOnMetadata(
          nextMeta,
          scene.id,
          productionSeed as unknown as Record<string, unknown>
        )
        nextMeta = mergePromoPublishing(nextMeta, promoOptions, {
          id: scene.id,
          name: scene.campaignName || campaignName || 'Promo Trailer',
          preset: scene.campaignPreset,
          campaignObjective: scene.campaignObjective,
          targetDurationSec: plan.targetDurationSec,
          aspect,
          primaryLanguage: language,
          languages: targetLanguages,
        })
        return nextMeta
      })

      return NextResponse.json({
        success: true,
        action: 'upsert',
        beatPlan: plan.beatPlan,
        totalDurationSec: plan.totalDurationSec,
        targetDurationSec: plan.targetDurationSec,
        source: plan.source,
        analysis,
        promoScene: scene,
        promoProductionSeed: readSceneProductionEntry(savedMetadata, scene.id),
        createNew,
        publishing: readPublishingState(savedMetadata),
        scriptUpdatedAt: readScriptUpdatedAt(savedMetadata),
      })
    }

    const promoIdx = findPromoSceneIndex(scenes, requestedPromoId)
    if (promoIdx < 0) {
      return NextResponse.json(
        { error: 'Create a promo scene first' },
        { status: 400 }
      )
    }
    const promoScene = { ...(scenes[promoIdx] as Record<string, unknown>) }

    if (action === 'narration') {
      const campaignStrategyText = [
        presetDef?.directorStrategyPrompt,
        campaignObjective ||
          (typeof promoScene.campaignObjective === 'string'
            ? promoScene.campaignObjective
            : undefined),
      ]
        .filter(Boolean)
        .join('\n')

      const visionPhase = (metadata.visionPhase as Record<string, unknown> | undefined) ?? {}
      const narrationVoice =
        visionPhase.narrationVoice && typeof visionPhase.narrationVoice === 'object'
          ? (visionPhase.narrationVoice as { voiceId?: string })
          : null
      const characters = Array.isArray(visionPhase.characters) ? visionPhase.characters : []

      // Support generating narration for the active language AND any additional requested targetLanguages
      const languagesToGenerate =
        Array.isArray(body.targetLanguages) && body.targetLanguages.length > 1
          ? Array.from(new Set(body.targetLanguages.map((l) => normalizeStreamLanguage(l)).filter(Boolean)))
          : [language]

      // Rebuild clean Promo scene without legacy single-beat narration mutation
      const storedPlan =
        Array.isArray(promoScene.promoBeatPlan) && promoScene.promoBeatPlan.length
          ? (promoScene.promoBeatPlan as import('@/types/publishingAssets').PromoTrailerBeatPlan[])
          : null
      const catalog = buildPromoShotCatalog({
        scenes,
        sceneProductionState: productionState,
      })
      const plan = storedPlan
        ? {
            beatPlan: storedPlan.map((beat) => {
              const shot = catalog.find(
                (entry) => entry.sceneIndex === beat.sceneIndex && entry.beatId === beat.beatId
              )
              if (!shot?.videoUrl && !shot?.frameUrl) return beat
              return {
                ...beat,
                videoUrl: shot.videoUrl || beat.videoUrl,
                frameUrl: beat.frameUrl || shot.frameUrl,
              }
            }),
            targetDurationSec,
          }
        : planPromoTrailer({
            scenes,
            sceneProductionState: productionState,
            targetDurationSec,
          })

      const { scene, productionSeed } = buildPromoSceneFromPlan({
        beatPlan: plan.beatPlan,
        targetDurationSec: plan.targetDurationSec ?? targetDurationSec,
        projectTitle: project.title,
        existingPromoScene: promoScene,
        skipLegacyNarrationBeat: true,
        promoId: String(promoScene.id || requestedPromoId || ''),
        campaignName:
          typeof promoScene.campaignName === 'string' ? promoScene.campaignName : campaignName,
        campaignPreset:
          (typeof promoScene.campaignPreset === 'string'
            ? (promoScene.campaignPreset as PromoCampaignPresetId)
            : undefined) ?? campaignPreset,
        campaignObjective:
          typeof promoScene.campaignObjective === 'string'
            ? promoScene.campaignObjective
            : campaignObjective,
        campaignLanguages: targetLanguages,
        promoAspect: aspect,
        artStyleId: resolveProjectArtStyle(metadata),
      })

      const shotInputs = buildNarrationPlanningInputsFromBeats(scene.beats, {
        promoBeatPlan: plan.beatPlan,
      })
      const existingSectionCues = parsePersistedNarrationCues(
        promoScene.sceneNarrationCues,
        scene.beats
      )
      const reuseExistingSectionCues =
        body.regenerateScript !== true &&
        existingSectionCues.length > 0 &&
        existingSectionCues.some((cue) =>
          Boolean(
            cue.byLanguage?.[language]?.text?.trim() ||
              cue.byLanguage?.en?.text?.trim() ||
              Object.values(cue.byLanguage || {})[0]?.text?.trim()
          )
        )
      const narrationCreditCost =
        (reuseExistingSectionCues ? 0 : TEXT_CREDITS.GEMINI_FLASH) +
        Math.max(1, languagesToGenerate.length) * AUDIO_CREDITS.ELEVENLABS_SFX
      const meteredNarration = await executeMeteredProviderCall({
        userId: ownerUserId,
        projectId,
        route: '/api/publish/promo/scene',
        provider: 'vertex',
        model: DEFAULT_GEMINI_TTS_MODEL,
        operation: 'promo_narration',
        flatCredits: narrationCreditCost,
        estimatedCogsUsd: Number((0.02 + Math.max(1, languagesToGenerate.length) * 0.04).toFixed(3)),
        meta: { action: 'narration', languages: languagesToGenerate },
        execute: async () => {
          const plannedCues = reuseExistingSectionCues
            ? existingSectionCues
            : await planShotAlignedNarrationCuesWithModel({
                title: project.title || 'Untitled',
                logline: typeof project.description === 'string' ? project.description : undefined,
                genre: typeof project.genre === 'string' ? project.genre : undefined,
                sceneHeading: scene.heading,
                isPromo: true,
                audienceText,
                campaignStrategyText: campaignStrategyText || undefined,
                directorNotes:
                  typeof body.directorNotes === 'string' ? body.directorNotes.trim() : undefined,
                language,
                beats: scene.beats,
                shots: shotInputs,
                speakerType: body.speakerType === 'character' ? 'character' : 'narrator',
                characterId: body.characterId,
                characterName: body.characterName,
                allowOverDialogue: false,
              })

          return await synthesizeCuesForLanguages({
            cues: plannedCues,
            languages: languagesToGenerate,
            beats: scene.beats,
            characters,
            narrationVoice,
            contextSummary: `${project.title || 'Untitled'}: ${campaignStrategyText || ''}`.trim(),
            forceRegenerate: body.regenerateScript === true || !reuseExistingSectionCues,
          })
        },
      })
      const synthesizedCues = meteredNarration.result

      scene.sceneNarrationCues = synthesizedCues
      scene.narrationCuesAuthoritative = true

      const generatedByLanguage: Record<string, { text: string; audioUrl?: string; durationSec?: number }> = {}
      let primaryNarrationText = ''
      let primaryAudioUrl: string | undefined

      for (const lang of languagesToGenerate) {
        const texts: string[] = []
        let firstAudioUrl: string | undefined
        let totalDur = 0
        for (const cue of synthesizedCues) {
          const entry = cue.byLanguage?.[lang]
          if (entry?.text?.trim()) texts.push(entry.text.trim())
          if (!firstAudioUrl && entry?.audioUrl?.trim()) firstAudioUrl = entry.audioUrl.trim()
          if (typeof entry?.durationSec === 'number' && entry.durationSec > 0) {
            totalDur += entry.durationSec
          }
        }
        const joinedText = texts.join(' ').trim()
        generatedByLanguage[lang] = {
          text: joinedText,
          ...(firstAudioUrl ? { audioUrl: firstAudioUrl } : {}),
          ...(totalDur > 0 ? { durationSec: Math.round(totalDur * 10) / 10 } : {}),
        }
        if (lang === language || !primaryNarrationText) {
          primaryNarrationText = joinedText
          primaryAudioUrl = firstAudioUrl
        }
      }

      if (primaryNarrationText) {
        scene.narration = primaryNarrationText
      }

      const savedMetadata = await commitPromoMetadataMutation(projectId, (latestMeta) => {
        const latestScenes = getScenesFromMetadata(latestMeta)
        const baseScenes = latestScenes.length ? latestScenes : scenes
        const nextScenes = upsertPromoSceneInScenes(baseScenes, scene, {
          promoId: scene.id,
          createNew: false,
        })
        let nextMeta = setScenesOnMetadata(latestMeta, nextScenes)
        nextMeta = seedProductionOnMetadata(
          nextMeta,
          scene.id,
          productionSeed as unknown as Record<string, unknown>
        )
        nextMeta = mergePromoPublishing(nextMeta, promoOptions, {
          id: scene.id,
          name: scene.campaignName || campaignName || 'Promo Trailer',
          preset: scene.campaignPreset,
          campaignObjective: scene.campaignObjective,
          targetDurationSec,
          aspect,
          primaryLanguage: language,
          languages: targetLanguages,
        })
        return nextMeta
      })

      return NextResponse.json({
        success: true,
        action: 'narration',
        narrationText: primaryNarrationText,
        audioUrl: primaryAudioUrl,
        cues: synthesizedCues,
        generatedByLanguage,
        promoScene: scene,
        promoProductionSeed: readSceneProductionEntry(savedMetadata, scene.id),
        createNew: false,
        publishing: readPublishingState(savedMetadata),
        scriptUpdatedAt: readScriptUpdatedAt(savedMetadata),
      })
    }

    if (action === 'music') {
      const musicCredits = AUDIO_CREDITS.MUSIC_TRACK
      const canAffordMusic = await CreditService.ensureCredits(ownerUserId, musicCredits)
      if (!canAffordMusic) {
        return NextResponse.json(
          {
            error: 'Insufficient credits',
            code: 'INSUFFICIENT_CREDITS',
            required: musicCredits,
          },
          { status: 402 }
        )
      }

      const requestedCueId =
        typeof body.cueId === 'string' && body.cueId.trim() ? body.cueId.trim() : undefined
      const existingCues = Array.isArray(promoScene.sceneMusicCues)
        ? (promoScene.sceneMusicCues as Array<Record<string, unknown>>)
        : []
      const matchedCue = requestedCueId
        ? existingCues.find((c) => c && typeof c === 'object' && c.cueId === requestedCueId)
        : undefined
      const resolvedPreset =
        campaignPreset ??
        (typeof promoScene.campaignPreset === 'string'
          ? (promoScene.campaignPreset as PromoCampaignPresetId)
          : undefined)
      const resolvedObjective =
        campaignObjective ||
        (typeof promoScene.campaignObjective === 'string'
          ? promoScene.campaignObjective.trim()
          : undefined)
      const resolvedCampaignName =
        campaignName ||
        (typeof promoScene.campaignName === 'string' ? promoScene.campaignName.trim() : undefined)
      const musicPrompt =
        (typeof body.musicPrompt === 'string' && body.musicPrompt.trim()) ||
        (typeof body.directorNotes === 'string' && body.directorNotes.trim()
          ? `${buildPromoMusicPromptForCampaign({
              title: project.title,
              campaignName: resolvedCampaignName,
              campaignPreset: resolvedPreset,
              campaignObjective: resolvedObjective,
            })} — Director note: ${body.directorNotes.trim()}`
          : undefined) ||
        (typeof matchedCue?.description === 'string' && matchedCue.description.trim()) ||
        (typeof promoScene.music === 'string' && promoScene.music.trim()) ||
        buildPromoMusicPromptForCampaign({
          title: project.title,
          campaignName: resolvedCampaignName,
          campaignPreset: resolvedPreset,
          campaignObjective: resolvedObjective,
        })

      const cueDurationSec =
        typeof matchedCue?.duration === 'number' && matchedCue.duration > 0
          ? matchedCue.duration
          : targetDurationSec

      const music = await generateMusicTrackServer(
        baseUrl,
        {
          text: musicPrompt,
          duration: clampGenerationDuration(cueDurationSec),
          saveToBlob: true,
          projectId,
          sceneId: String(promoScene.id || 'promo'),
          ...(requestedCueId ? { cueId: requestedCueId } : {}),
        },
        cookie
      )

      if (!music?.url) {
        return NextResponse.json(
          { error: 'Promo music generation failed' },
          { status: 500 }
        )
      }

      let updatedPromoScene = promoScene
      const savedMetadata = await commitPromoMetadataMutation(projectId, (latestMeta) => {
        const latestScenes = getScenesFromMetadata(latestMeta)
        const baseScenes = latestScenes.length ? [...latestScenes] : [...scenes]
        const latestPromoIdx = findPromoSceneIndex(baseScenes, String(promoScene.id || requestedPromoId || ''))
        const targetIdx = latestPromoIdx >= 0 ? latestPromoIdx : promoIdx
        const basePromo =
          baseScenes[targetIdx] && typeof baseScenes[targetIdx] === 'object'
            ? { ...(baseScenes[targetIdx] as Record<string, unknown>) }
            : { ...promoScene }
        const promoBeatsCount = Array.isArray(basePromo.beats) ? basePromo.beats.length : 1
        if (!requestedCueId || requestedCueId === existingCues[0]?.cueId) {
          basePromo.music = musicPrompt
          basePromo.musicAudio = music.url
        } else if (!basePromo.musicAudio) {
          basePromo.musicAudio = music.url
        }
        const rawExistingCues = Array.isArray(basePromo.sceneMusicCues)
          ? (basePromo.sceneMusicCues as Array<Record<string, unknown>>).map((c, idx) => {
              if (!c || typeof c !== 'object') return c
              if (requestedCueId ? c.cueId === requestedCueId : idx === 0) {
                return {
                  ...c,
                  description: musicPrompt,
                  url: music.url,
                  generatedBy: body.musicPrompt?.trim() || body.directorNotes?.trim() ? 'user' : c.generatedBy || 'derived',
                  ...(typeof music.duration === 'number' && music.duration > 0
                    ? { fileDuration: music.duration }
                    : {}),
                }
              }
              return c
            })
          : undefined
        basePromo.sceneMusicCues = buildPromoSceneMusicCues({
          beatsCount: promoBeatsCount,
          musicPrompt,
          musicAudio: music.url,
          durationSec: targetDurationSec,
          existingCues: rawExistingCues,
          campaignPreset: resolvedPreset,
          campaignObjective: resolvedObjective,
          title: project.title,
          beatPlan: Array.isArray(basePromo.promoBeatPlan)
            ? (basePromo.promoBeatPlan as PromoTrailerBeatPlan[])
            : undefined,
        })
        updatedPromoScene = basePromo
        if (targetIdx >= 0 && targetIdx < baseScenes.length) {
          baseScenes[targetIdx] = basePromo
        }
        let nextMeta = setScenesOnMetadata(latestMeta, baseScenes)
        nextMeta = mergePromoPublishing(nextMeta, promoOptions, {
          id: String(basePromo.id || requestedPromoId || 'promo'),
          name:
            (typeof basePromo.campaignName === 'string' && basePromo.campaignName) ||
            campaignName ||
            'Promo Trailer',
          preset:
            typeof basePromo.campaignPreset === 'string'
              ? (basePromo.campaignPreset as PromoCampaignPresetId)
              : campaignPreset,
          targetDurationSec,
          aspect,
          primaryLanguage: language,
          languages: targetLanguages,
        })
        return nextMeta
      })

      return NextResponse.json({
        success: true,
        action: 'music',
        musicUrl: music.url,
        promoScene: updatedPromoScene,
        createNew: false,
        publishing: readPublishingState(savedMetadata),
        scriptUpdatedAt: readScriptUpdatedAt(savedMetadata),
      })
    }

    return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 })
  } catch (error) {
    if (error instanceof Error && error.message === 'INSUFFICIENT_CREDITS') {
      return NextResponse.json(
        { error: 'Insufficient credits', code: 'INSUFFICIENT_CREDITS' },
        { status: 402 }
      )
    }
    console.error('[Promo Scene] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Promo scene failed' },
      { status: 500 }
    )
  }
}

function planLabels(promoScene: Record<string, unknown>): string[] {
  const plan = promoScene.promoBeatPlan
  if (Array.isArray(plan)) {
    return plan
      .map((b) => (b && typeof b === 'object' ? String((b as { label?: string }).label || '') : ''))
      .filter(Boolean)
  }
  const beats = promoScene.beats
  if (Array.isArray(beats)) {
    return beats
      .map((b) =>
        b && typeof b === 'object'
          ? String(
              (b as { line?: string; actionDescription?: string }).line ||
                (b as { actionDescription?: string }).actionDescription ||
                ''
            )
          : ''
      )
      .filter(Boolean)
  }
  return []
}