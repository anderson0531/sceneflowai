import { generateText } from '@/lib/vertexai/gemini'
import {
  getAudienceResonanceModel,
  getAudienceResonanceSynthesisModel,
} from '@/lib/config/modelConfig'
import {
  applyShowVsTellAutoCap,
  buildScriptARShowVsTellGuidance,
} from '@/lib/script/narrationPolicy'
import { buildFilmingStyleSynthesisBlock } from '@/lib/script/filmingStyle'
import {
  PRODUCTION_ANALYSIS_PROFILES,
  type ProductionAnalysisProfile,
} from './contentProfiles'
import type { SceneChunk } from './chunkPlan'
import type { AnalysisContext, Deduction, ReviewRecommendation, SceneAnalysis, ScoreCategory } from './types'
import { clampScore, defaultCategoriesForProfile } from './scoring'

const SYNTHESIS_OUTPUT_CAP = 32768
const PRIORITY_RANK: Record<string, number> = { high: 0, medium: 1, low: 2 }

export type SynthesisResult = {
  categories: ScoreCategory[]
  deductions: Deduction[]
  analysis: string
  strengths: string[]
  improvements: string[]
  recommendations: ReviewRecommendation[]
  targetDemographic: string
  emotionalImpact: string
  suggestedOverallScore?: number
  modelId?: string
  requestedModelId?: string
}

function topFixes(scene: SceneAnalysis, limit = 2): string {
  const recs = [...(scene.recommendations || [])]
    .filter((rec) => rec.text)
    .sort(
      (a, b) =>
        (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9)
    )
    .slice(0, limit)
  return recs.map((rec) => `    - [${rec.priority}] ${rec.text}`).join('\n')
}

function summarizeRawSceneEvidence(rawScene: any): string {
  if (!rawScene || typeof rawScene !== 'object') return ''
  const parts: string[] = []
  const movements = Array.isArray(rawScene.sceneMovements) ? rawScene.sceneMovements : []
  if (movements.length > 0) {
    const firstM = String(movements[0]?.summary || '').trim().slice(0, 90)
    const lastM =
      movements.length > 1
        ? String(movements[movements.length - 1]?.summary || '').trim().slice(0, 90)
        : ''
    if (firstM) {
      parts.push(`arc: "${firstM}"${lastM && lastM !== firstM ? ` → "${lastM}"` : ''}`)
    }
  }
  const beats = Array.isArray(rawScene.beats) ? rawScene.beats : []
  const dialogueBeats = beats.filter((b: any) => b?.kind === 'dialogue' && typeof b?.line === 'string' && b.line.trim())
  if (dialogueBeats.length > 0) {
    const pivot = dialogueBeats[dialogueBeats.length - 1]
    parts.push(`key line (${pivot.character || 'CHAR'}): "${String(pivot.line).trim().slice(0, 110)}"`)
  }
  const cues = Array.isArray(rawScene.sceneMusicCues) ? rawScene.sceneMusicCues : []
  if (cues.length > 0) {
    const cueSummary = cues
      .slice(0, 3)
      .map((c: any) => `B${(c?.beatStart ?? 0) + 1}-${(c?.beatEnd ?? 0) + 1} ${c?.intent || 'scored'}${c?.exit === 'hard' ? ' [hard-cut silence]' : ''}`)
      .join('; ')
    parts.push(`score: ${cueSummary}`)
  } else {
    parts.push('score: dry/unscored')
  }
  return parts.join(' | ')
}

function formatSceneLine(scene: SceneAnalysis, rawScene?: any): string {
  const recs = topFixes(scene)
  const durationSec =
    typeof rawScene?.duration === 'number' && rawScene.duration > 0 ? rawScene.duration : undefined
  const durTag = typeof durationSec === 'number' && durationSec > 0 ? `, ${Math.round(durationSec)}s` : ''
  const evidence = summarizeRawSceneEvidence(rawScene)
  return [
    `  Scene ${scene.sceneNumber} (${scene.sceneHeading}${durTag}) score ${scene.score}, weight ${scene.storyWeight ?? 'n/a'}`,
    `    pacing ${scene.pacing}, tension ${scene.tension}, character ${scene.characterDevelopment}, visual ${scene.visualPotential}`,
    evidence ? `    evidence: ${evidence}` : '',
    scene.notes ? `    notes: ${scene.notes}` : '',
    recs ? `    top fixes:\n${recs}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Deterministic summary of each analysis batch. Full per-scene recommendations
 * stay on the review; synthesis receives scene evidence (arc turns, key lines,
 * music spotting map) plus the highest-priority fixes so cross-script critique
 * is grounded in actual story events.
 */
export function buildBatchDigest(
  sceneAnalysis: SceneAnalysis[],
  chunks?: SceneChunk[],
  rawScenes?: Array<Record<string, unknown>>
): string {
  if (!sceneAnalysis.length) return 'No scene analysis available.'

  const byNumber = new Map(sceneAnalysis.map((scene) => [scene.sceneNumber, scene]))
  const rawSceneOf = (sceneNum: number): Record<string, unknown> | undefined => rawScenes?.[sceneNum - 1]
  const batches: Array<{ label: string; scenes: SceneAnalysis[] }> = []

  if (chunks?.length) {
    for (const chunk of chunks) {
      const scenes = chunk.sceneNumbers
        .map((n) => byNumber.get(n))
        .filter((scene): scene is SceneAnalysis => Boolean(scene))
      if (!scenes.length) continue
      const range = `${scenes[0].sceneNumber}-${scenes[scenes.length - 1].sceneNumber}`
      const beat =
        typeof chunk.blueprintBeatIndex === 'number'
          ? `Blueprint beat ${chunk.blueprintBeatIndex + 1}${
              chunk.blueprintBeatTitle ? ` "${chunk.blueprintBeatTitle}"` : ''
            } — scenes ${range}`
          : `Scenes ${range}`
      batches.push({ label: beat, scenes })
    }
  } else {
    batches.push({ label: 'All analyzed scenes', scenes: sceneAnalysis })
  }

  return batches
    .map((batch) =>
      [batch.label, ...batch.scenes.map((s) => formatSceneLine(s, rawSceneOf(s.sceneNumber)))].join(
        '\n'
      )
    )
    .join('\n')
}

function buildRuntimeAndCastSummary(context: AnalysisContext): string {
  const durations = context.scenesForAnalysis
    .map((s: any) => (typeof s?.duration === 'number' && s.duration > 0 ? s.duration : 0))
    .filter((d: number) => d > 0)
  const totalSec = durations.reduce((sum: number, d: number) => sum + d, 0)
  const avgSec = durations.length > 0 ? Math.round(totalSec / durations.length) : 0
  const mins = Math.floor(totalSec / 60)
  const remSec = Math.round(totalSec % 60)
  const runtimeLine =
    totalSec > 0
      ? `- Estimated Runtime: ${mins > 0 ? `${mins}m ${remSec}s` : `${remSec}s`} (avg ${avgSec}s/scene across ${durations.length} timed scenes)`
      : ''

  const chars = [
    ...(context.treatmentMeta?.character_descriptions || []),
    ...(context.script?.characters || []),
  ]
  const seen = new Set<string>()
  const roster: string[] = []
  for (const c of chars) {
    const name = typeof c?.name === 'string' ? c.name.trim() : ''
    if (!name || seen.has(name.toLowerCase())) continue
    seen.add(name.toLowerCase())
    const role = typeof c?.role === 'string' && c.role.trim() ? ` (${c.role.trim()})` : ''
    roster.push(`${name}${role}`)
    if (roster.length >= 10) break
  }

  return [
    context.treatmentMeta?.genre ? `- Genre: ${context.treatmentMeta.genre}` : '',
    context.treatmentMeta?.tone || context.treatmentMeta?.tone_description
      ? `- Tone: ${context.treatmentMeta.tone || context.treatmentMeta.tone_description}`
      : '',
    runtimeLine,
    roster.length ? `- Cast / Hosts / Subjects (${roster.length}): ${roster.join(', ')}` : `- Cast / Hosts / Subjects: ${context.script.characters?.length || 0}`,
  ]
    .filter(Boolean)
    .join('\n')
}

function normalizeCategories(
  rawCategories: unknown,
  profile: ProductionAnalysisProfile
): ScoreCategory[] {
  const defaults = defaultCategoriesForProfile(profile)
  if (!Array.isArray(rawCategories) || rawCategories.length === 0) return defaults

  const byLower = new Map<string, { score: number; weight?: number }>()
  for (const item of rawCategories as Array<Record<string, unknown>>) {
    const name = typeof item?.name === 'string' ? item.name.trim() : ''
    const score = typeof item?.score === 'number' ? clampScore(item.score, 1, 100) : null
    if (name && score !== null) {
      byLower.set(name.toLowerCase(), {
        score,
        weight: typeof item?.weight === 'number' ? item.weight : undefined,
      })
    }
  }

  // If localized labels were returned (e.g. non-English storyLocale), preserve them
  // with clamped scores and canonical profile weights by position.
  const matchedProfileNames = profile.categories.filter((c) => byLower.has(c.name.toLowerCase())).length
  if (matchedProfileNames >= Math.ceil(profile.categories.length / 2)) {
    return profile.categories.map((spec, idx) => {
      const hit = byLower.get(spec.name.toLowerCase())
      return {
        name: spec.name,
        score: hit ? hit.score : defaults[idx]!.score,
        weight: spec.weight,
      }
    })
  }

  return (rawCategories as Array<Record<string, unknown>>)
    .slice(0, profile.categories.length)
    .map((item, idx) => ({
      name:
        typeof item?.name === 'string' && item.name.trim()
          ? item.name.trim()
          : profile.categories[idx]?.name || `Dimension ${idx + 1}`,
      score:
        typeof item?.score === 'number'
          ? clampScore(item.score, 1, 100)
          : defaults[idx]?.score ?? 70,
      weight: profile.categories[idx]?.weight ?? (typeof item?.weight === 'number' ? item.weight : 15),
    }))
}

/**
 * Turns the per-scene passes into a script-level verdict: dimensional scores,
 * narrative analysis, strengths, and cross-script recommendations.
 *
 * Uses hybrid model tiering: Pro (`getAudienceResonanceSynthesisModel()`) for
 * deeper whole-script structural synthesis, with automatic fallback to Flash
 * (`getAudienceResonanceModel()`) if Pro fails or is throttled.
 */
export async function synthesizeReview(
  context: AnalysisContext,
  sceneAnalysis: SceneAnalysis[],
  chunks?: SceneChunk[]
): Promise<SynthesisResult> {
  const { script, showVsTellMetrics, narrationPolicy, targetDemographic, languageBlock } = context
  const profile: ProductionAnalysisProfile =
    context.analysisProfile ??
    (context.isRealEstateTour
      ? PRODUCTION_ANALYSIS_PROFILES.real_estate_tour
      : PRODUCTION_ANALYSIS_PROFILES.cinematic_drama)

  const { formatContext } = buildScriptARShowVsTellGuidance(narrationPolicy)
  const { autoScoreCap, autoCapReason } = applyShowVsTellAutoCap(
    showVsTellMetrics.ratio,
    narrationPolicy,
    { exemptFromCap: profile.exemptFromShowVsTellCap }
  )

  const audienceContext = targetDemographic?.trim()
    ? `\nTARGET AUDIENCE PROFILE:\n${targetDemographic.trim()}\n\nEvaluate resonance specifically for this audience.`
    : ''

  const dimensionsList = profile.categories
    .map((c, idx) => `${idx + 1}. ${c.name} (weight ${c.weight}) — ${c.description}`)
    .join('\n')

  const categoriesJsonTemplate = profile.categories
    .map((c) => `    {"name": "${c.name}", "score": <1-100>, "weight": ${c.weight}}`)
    .join(',\n')

  const showMetricsBlock = !profile.exemptFromShowVsTellCap
    ? `
PRE-CALCULATED METRICS:
- Show vs Tell Ratio: ${showVsTellMetrics.ratio.toFixed(1)}% narration
- Narration Words: ${showVsTellMetrics.narrationWords}
- Action Words: ${showVsTellMetrics.actionWords}
- Dialogue Words: ${showVsTellMetrics.dialogueWords}
${autoCapReason ? `- AUTO CAP: ${autoCapReason}` : ''}`
    : `
PRE-CALCULATED METRICS:
- Voiceover / Host Narration Words: ${showVsTellMetrics.narrationWords} (${showVsTellMetrics.ratio.toFixed(1)}% — narration is native to ${profile.label}; do NOT penalize for using narration)
- Action / Visual Direction Words: ${showVsTellMetrics.actionWords}
- Dialogue / Interview Words: ${showVsTellMetrics.dialogueWords}`

  const filmingStyleBlock = buildFilmingStyleSynthesisBlock(
    context.filmingStyle,
    context.shotGeography
  )

  const prompt = `${profile.synthesisPersona} Per-scene analysis has already been completed and is provided below — synthesize it into a cross-script verdict, do not merely repeat individual scene notes.${audienceContext}${filmingStyleBlock}

PRODUCTION TYPE: ${profile.label}
${profile.synthesisGuardrail}

Production Details:
- Title: ${script.title || 'Untitled Script'}
- Logline: ${script.logline || 'No logline provided'}
- Scenes / Segments: ${context.scenesForAnalysis.length}
${buildRuntimeAndCastSummary(context)}

FORMAT / NARRATION CONTEXT:
${formatContext}
Narration policy mode: ${narrationPolicy.mode}${narrationPolicy.blueprintHasNarrator ? ' (Blueprint defines a Narrator/Host character)' : ''}.
${showMetricsBlock}

BATCHED SCENE ANALYSIS (already scored; each block is one analysis batch):
${buildBatchDigest(sceneAnalysis, chunks, context.scenesForAnalysis)}

## EVALUATION DIMENSIONS FOR ${profile.label.toUpperCase()} (score each 1-100)

${dimensionsList}

## SCORE CALIBRATION

${profile.calibrationNotes}

Be fair, specific, and constructive. Ground every strength and improvement in specific scene numbers drawn from the analysis above.
Script-level recommendations must address cross-scene issues (overall architecture, progression, consistency, payoff/CTA) rather than repeating single-scene polish notes.

Return ONLY valid JSON:
{
  "categories": [
${categoriesJsonTemplate}
  ],
  "deductions": [{"reason": "<issue>", "points": <number>, "category": "<category>"}],
  "overallScore": <estimate, max ${autoScoreCap}>,
  "analysis": "<2-3 paragraphs referencing specific scenes>",
  "strengths": ["<specific strength with scene reference>"],
  "improvements": ["<specific issue with scene reference>"],
  "recommendations": [{"text": "<cross-scene fix>", "priority": "critical|high|medium|optional", "category": "<category>"}],
  "targetDemographic": "<${profile.targetDemographicHint}>",
  "emotionalImpact": "<${profile.emotionalImpactHint}>"
}
${languageBlock ?? ''}`

  const primaryModel = getAudienceResonanceSynthesisModel()
  const fallbackModel = getAudienceResonanceModel()

  let result: Awaited<ReturnType<typeof generateText>>
  try {
    result = await generateText(prompt, {
      model: primaryModel,
      temperature: 0.15,
      maxOutputTokens: SYNTHESIS_OUTPUT_CAP,
      thinkingLevel: 'medium',
      responseMimeType: 'application/json',
      timeoutMs: 95000,
      maxRetryAfterMs: 12000,
      maxRetries: 1,
      seed: context.contentSeed,
    })
  } catch (primaryErr) {
    if (primaryModel === fallbackModel) throw primaryErr
    console.warn(
      `[Audience Resonance] Synthesis model (${primaryModel}) failed; falling back to ${fallbackModel}:`,
      primaryErr instanceof Error ? primaryErr.message : primaryErr
    )
    result = await generateText(prompt, {
      model: fallbackModel,
      temperature: 0.15,
      maxOutputTokens: SYNTHESIS_OUTPUT_CAP,
      thinkingLevel: 'low',
      responseMimeType: 'application/json',
      timeoutMs: 60000,
      maxRetryAfterMs: 12000,
      maxRetries: 1,
      seed: context.contentSeed,
    })
  }

  if (result.finishReason === 'SAFETY') {
    throw new Error('Script synthesis was blocked by safety filters.')
  }
  if (result.finishReason === 'MAX_TOKENS') {
    throw new Error('Script synthesis was truncated.')
  }

  let jsonText = (result.text || '').trim()
  const fenced = jsonText.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/)
  if (fenced) jsonText = fenced[1].trim()

  let payload: any
  try {
    payload = JSON.parse(jsonText)
  } catch {
    throw new Error('Failed to parse audience resonance synthesis JSON')
  }

  const recommendations: ReviewRecommendation[] = Array.isArray(payload?.recommendations)
    ? payload.recommendations
        .map((rec: any) =>
          typeof rec === 'string'
            ? { text: rec, priority: 'medium' as ReviewRecommendation['priority'] }
            : { text: rec?.text || '', priority: rec?.priority || 'medium', category: rec?.category }
        )
        .filter((rec: ReviewRecommendation) => rec.text)
    : []

  return {
    categories: normalizeCategories(payload?.categories, profile),
    deductions: Array.isArray(payload?.deductions) ? payload.deductions : [],
    analysis: payload?.analysis || 'Analysis not available.',
    strengths: Array.isArray(payload?.strengths) ? payload.strengths : [],
    improvements: Array.isArray(payload?.improvements) ? payload.improvements : [],
    recommendations,
    targetDemographic: payload?.targetDemographic || 'General audience',
    emotionalImpact: payload?.emotionalImpact || 'Varied emotional response',
    suggestedOverallScore:
      typeof payload?.overallScore === 'number'
        ? clampScore(payload.overallScore, 1, autoScoreCap)
        : undefined,
    modelId: result.modelId,
    requestedModelId: result.requestedModelId,
  }
}
