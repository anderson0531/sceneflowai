import {
  applyShowVsTellAutoCap,
  calculateShowVsTellMetrics,
  resolveNarrationPolicy,
  type NarrationPolicy,
} from '@/lib/script/narrationPolicy'
import { isRealEstateGenreOrText } from '@/lib/content/contentIntent'
import {
  analyzeScriptShotGeography,
  normalizeFilmingStyle,
  type GlobalFilmingStyle,
} from '@/lib/script/filmingStyle'
import { chunkProgress, planAnalysisChunks } from './chunkPlan'
import { resolveProductionAnalysisProfile } from './contentProfiles'
import { analyzeSceneChunk } from './scenePass'
import { synthesizeReview } from './synthesisPass'
import { applyHysteresis, resolveOverallScore } from './scoring'
import type {
  AnalysisContext,
  AnalysisScript,
  AnalysisTreatmentMeta,
  AudienceResonanceReview,
  PreviousScores,
  SceneAnalysis,
} from './types'

export type AnalysisProgress = {
  progress: number
  stage: 'scenes' | 'synthesis'
  completedChunks: number
  totalChunks: number
  analyzedScenes: number
  totalScenes: number
}

/**
 * Wraps one unit of analysis work. Callers can supply a durable executor such
 * as Inngest's `step.run` so a retry resumes mid-analysis instead of restarting.
 */
export type RunChunk = <T>(name: string, fn: () => Promise<T>) => Promise<T>

export type RunAudienceResonanceInput = {
  script: AnalysisScript
  targetDemographic?: string
  format?: string
  contentIntent?: string
  vertical?: string
  genre?: string
  treatment?: AnalysisTreatmentMeta
  previousScores?: PreviousScores
  /** script.scriptUpdatedAt when the run started, recorded for staleness checks. */
  baseScriptUpdatedAt?: string | null
  chunkSize?: number
  onProgress?: (progress: AnalysisProgress) => void | Promise<void>
  /** Runs one chunk. The Inngest worker supplies a durable step wrapper. */
  runChunk?: RunChunk
  /** `localeDirective` block so the verdict is written in the script's language. */
  languageBlock?: string
  /** Optional creator global filming style & shot grammar contract. */
  filmingStyle?: GlobalFilmingStyle | null
}

/** Strips empty narration so it neither reaches the prompt nor skews Show vs Tell. */
export function cleanScenesForAnalysis(scenes: any[]): any[] {
  return (scenes || []).map((scene: any) => {
    const rawNarration = (scene?.narration || '').trim().toLowerCase()
    if (!rawNarration || rawNarration === 'none' || rawNarration === 'null') {
      const { narration: _removed, ...rest } = scene || {}
      return rest
    }
    return scene
  })
}

/** Stable seed from script identity so repeat runs are reproducible. */
export function deriveContentSeed(script: AnalysisScript): number {
  const seedContent = JSON.stringify({
    title: script.title,
    logline: script.logline,
    sceneCount: script.scenes?.length,
  })
  let seed = 0
  for (let i = 0; i < seedContent.length; i++) {
    seed = (seed << 5) - seed + seedContent.charCodeAt(i)
    seed = seed & seed
  }
  return Math.abs(seed)
}

export function detectRealEstateScript(input: RunAudienceResonanceInput): boolean {
  if (input.contentIntent === 'real_estate') return true
  if (isRealEstateGenreOrText(input.format)) return true
  if (isRealEstateGenreOrText(input.script?.title)) return true
  if (isRealEstateGenreOrText(input.script?.logline)) return true
  const scenes = input.script?.scenes || []
  if (
    scenes.some(
      (s: any) =>
        isRealEstateGenreOrText(s?.heading) ||
        isRealEstateGenreOrText(s?.action) ||
        /\[ROOM:/i.test(String(s?.heading || ''))
    )
  ) {
    return true
  }
  const chars = [
    ...(input.treatment?.character_descriptions || []),
    ...(input.script?.characters || []),
  ]
  if (
    chars.some((c: any) =>
      /listing\s*(advisor|agent)|real\s*estate\s*agent|property\s*host/i.test(
        `${c?.name || ''} ${c?.role || ''}`
      )
    )
  ) {
    return true
  }
  return false
}

export function buildAnalysisContext(input: RunAudienceResonanceInput): AnalysisContext {
  const scenesForAnalysis = cleanScenesForAnalysis(input.script.scenes)
  const isRealEstateTour = detectRealEstateScript(input)
  const analysisProfile = resolveProductionAnalysisProfile({
    contentIntent: isRealEstateTour ? 'real_estate' : input.contentIntent,
    format: isRealEstateTour ? 'real_estate_tour' : input.format,
    vertical: input.vertical ?? input.treatment?.vertical,
    genre: input.genre ?? input.treatment?.genre,
    tone: input.treatment?.tone ?? input.treatment?.tone_description,
    isRealEstateTour,
    script: input.script,
    treatment: input.treatment,
  })
  const effectiveContentIntent = isRealEstateTour
    ? 'real_estate'
    : input.contentIntent || analysisProfile.contentIntent
  const effectiveFormat = isRealEstateTour
    ? 'real_estate_tour'
    : analysisProfile.id === 'video_memoir'
      ? 'video_memoir'
      : analysisProfile.id === 'training_education'
        ? 'training'
        : analysisProfile.id === 'documentary'
          ? 'documentary'
          : input.format || 'short-film'

  const narrationPolicy: NarrationPolicy = resolveNarrationPolicy({
    format: effectiveFormat,
    treatment:
      input.treatment ?? {
        character_descriptions: (input.script.characters || []).map(
          (c: { name?: string; role?: string }) => ({ name: c.name, role: c.role })
        ),
      },
    contentIntent: effectiveContentIntent,
  })

  const filmingStyle = normalizeFilmingStyle(input.filmingStyle)
  const shotGeography = analyzeScriptShotGeography(scenesForAnalysis, filmingStyle)

  return {
    script: input.script,
    scenesForAnalysis,
    showVsTellMetrics: calculateShowVsTellMetrics(scenesForAnalysis),
    narrationPolicy,
    targetDemographic: input.targetDemographic,
    contentSeed: deriveContentSeed(input.script),
    previousScores: input.previousScores,
    contentIntent: effectiveContentIntent,
    isRealEstateTour: analysisProfile.id === 'real_estate_tour',
    analysisProfile,
    treatmentMeta: input.treatment,
    filmingStyle,
    shotGeography,
    languageBlock: input.languageBlock,
  }
}

/**
 * Full audience resonance analysis: every scene is scored in chunks, then the
 * results are synthesized into a script-level verdict.
 *
 * `runChunk` lets the caller make each chunk a durable unit of work. The
 * Inngest worker passes `step.run`, which is what removes the single-request
 * timeout that previously forced long scripts to be sampled.
 */
export async function runAudienceResonance(
  input: RunAudienceResonanceInput
): Promise<AudienceResonanceReview> {
  const context = buildAnalysisContext(input)
  const totalScenes = context.scenesForAnalysis.length
  const chunks = planAnalysisChunks(context.scenesForAnalysis, {
    maxScenesPerChunk: input.chunkSize,
  })
  const runChunk = input.runChunk ?? (async (_name, fn) => fn())

  const sceneAnalysis: SceneAnalysis[] = []
  let modelId: string | undefined
  let requestedModelId: string | undefined

  for (const chunk of chunks) {
    const first = chunk.sceneNumbers[0]
    const last = chunk.sceneNumbers[chunk.sceneNumbers.length - 1]
    const result = await runChunk(`scenes-${first}-${last}`, () =>
      analyzeSceneChunk(context, chunk)
    )
    sceneAnalysis.push(...result.sceneAnalysis)
    modelId = result.modelId ?? modelId
    requestedModelId = result.requestedModelId ?? requestedModelId

    await input.onProgress?.({
      progress: chunkProgress(chunk.index + 1, chunks.length),
      stage: 'scenes',
      completedChunks: chunk.index + 1,
      totalChunks: chunks.length,
      analyzedScenes: sceneAnalysis.length,
      totalScenes,
    })
  }

  sceneAnalysis.sort((a, b) => a.sceneNumber - b.sceneNumber)

  await input.onProgress?.({
    progress: 90,
    stage: 'synthesis',
    completedChunks: chunks.length,
    totalChunks: chunks.length,
    analyzedScenes: sceneAnalysis.length,
    totalScenes,
  })

  const synthesis = await runChunk('synthesis', () =>
    synthesizeReview(context, sceneAnalysis, chunks)
  )

  const categories = applyHysteresis(synthesis.categories, context.previousScores)
  const { autoScoreCap } = applyShowVsTellAutoCap(
    context.showVsTellMetrics.ratio,
    context.narrationPolicy,
    { exemptFromCap: context.analysisProfile?.exemptFromShowVsTellCap }
  )
  const { score, basis, sceneScore, dimensionalScore } = resolveOverallScore({
    sceneAnalysis,
    categories,
    autoScoreCap,
  })

  return {
    overallScore: score,
    baseScore: 100,
    deductions: synthesis.deductions,
    categories,
    showVsTellRatio: context.showVsTellMetrics.ratio,
    analysis: synthesis.analysis,
    strengths: synthesis.strengths,
    improvements: synthesis.improvements,
    recommendations: synthesis.recommendations,
    sceneAnalysis,
    targetDemographic: synthesis.targetDemographic,
    emotionalImpact: synthesis.emotionalImpact,
    generatedAt: new Date().toISOString(),
    modelId: synthesis.modelId ?? modelId,
    requestedModelId: synthesis.requestedModelId ?? requestedModelId,
    coverage: { analyzedScenes: sceneAnalysis.length, totalScenes },
    baseScriptUpdatedAt: input.baseScriptUpdatedAt ?? null,
    ...(context.analysisProfile
      ? {
          productionProfile: {
            id: context.analysisProfile.id,
            label: context.analysisProfile.label,
          },
        }
      : {}),
    scoreBreakdown: { sceneScore, dimensionalScore, basis },
  }
}
