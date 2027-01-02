import { generateText } from '@/lib/vertexai/gemini'
import { getAudienceResonanceModel } from '@/lib/config/modelConfig'
import { buildScriptARShowVsTellGuidance } from '@/lib/script/narrationPolicy'
import { buildFilmingStyleARPromptBlock } from '@/lib/script/filmingStyle'
import { buildAudienceResonanceKlingActionCheck } from '@/lib/script/klingActionDirectives'
import {
  PRODUCTION_ANALYSIS_PROFILES,
  type ProductionAnalysisProfile,
} from './contentProfiles'
import { clampScore, computeDiminishingSceneScore } from './scoring'
import type { AnalysisContext, SceneAnalysis, SceneRecommendation } from './types'
import { halveSceneChunk, type SceneChunk } from './chunkPlan'

/**
 * Thinking tokens share max_output_tokens on Gemini 3. Reserve a block for
 * high thinking, then budget per scene so the JSON is not cut off.
 */
const THINKING_RESERVE_TOKENS = 8192
const TOKENS_PER_SCENE = 2000
export const SCENE_PASS_OUTPUT_CAP = 32768

export function scenePassOutputTokens(sceneCount: number, forceCap = false): number {
  if (forceCap) return SCENE_PASS_OUTPUT_CAP
  const count = Math.max(1, sceneCount)
  return Math.min(SCENE_PASS_OUTPUT_CAP, THINKING_RESERVE_TOKENS + count * TOKENS_PER_SCENE)
}

export type ScenePassResult = {
  sceneAnalysis: SceneAnalysis[]
  modelId?: string
  requestedModelId?: string
}

function formatScene(scene: any, sceneNumber: number): string {
  const heading = scene?.heading || 'Untitled'
  const duration =
    typeof scene?.duration === 'number' && Number.isFinite(scene.duration) && scene.duration > 0
      ? `${Math.round(scene.duration)}s`
      : ''
  const action = scene?.action || 'No action'
  const narration = (scene?.narration || '').trim()
  const dialogue = (scene?.dialogue || [])
    .map((d: any) => `${d?.character || 'UNKNOWN'}: ${d?.line || ''}`)
    .join('\n  ')
  const beats = Array.isArray(scene?.beats) ? scene.beats : []
  const movements = Array.isArray(scene?.sceneMovements) ? scene.sceneMovements : []
  const musicCues = Array.isArray(scene?.sceneMusicCues) ? scene.sceneMusicCues : []

  const movementLines =
    movements.length > 0
      ? `Movements (${movements.length}):\n` +
        movements
          .slice(0, 6)
          .map(
            (m: any, idx: number) =>
              `  M${idx + 1} [beats ${m?.beatStart ?? '?'}-${m?.beatEnd ?? '?'}]: ${m?.summary || ''}${m?.intent ? ` (Turn: ${m.intent})` : ''}`
          )
          .join('\n')
      : ''

  const beatLines =
    beats.length > 0
      ? `Ordered Beats (${beats.length}):\n` +
        beats
          .slice(0, 18)
          .map((b: any, idx: number) => {
            const dir = b?.beatDirection || {}
            const tags = [
              b?.beatRole ? `role=${b.beatRole}` : '',
              dir.productionLane ? `lane=${dir.productionLane}` : '',
              typeof dir.targetDurationSeconds === 'number' ? `dur=${dir.targetDurationSeconds}s` : '',
              dir.shotType ? `shot=${dir.shotType}` : '',
              dir.cameraMovement ? `cam=${dir.cameraMovement}` : '',
              dir.emotion ? `emotion=${dir.emotion}` : '',
              dir.gaze ? `gaze=${dir.gaze}` : '',
            ]
              .filter(Boolean)
              .join(', ')
            const body =
              b?.kind === 'action'
                ? b?.actionDescription || dir.frozenMoment || ''
                : b?.kind === 'narration'
                  ? `NARRATOR: ${b?.line || ''}`
                  : `${b?.character || 'CHARACTER'}: ${b?.line || ''}${b?.voiceDirection ? ` [voice: ${String(b.voiceDirection).slice(0, 80)}]` : ''}`
            const blockingNote = dir.blocking ? ` | blocking: ${String(dir.blocking).slice(0, 90)}` : ''
            return `  B${idx + 1} (${b?.kind || 'beat'}${tags ? ` | ${tags}` : ''}): ${String(body).slice(0, 220)}${blockingNote}`
          })
          .join('\n')
      : ''

  const musicCueLines =
    musicCues.length > 0
      ? `Music Spotting (${musicCues.length} cue${musicCues.length === 1 ? '' : 's'}):\n` +
        musicCues
          .slice(0, 8)
          .map((c: any) => {
            const trans = [c?.entry ? `in=${c.entry}` : '', c?.exit ? `out=${c.exit}` : '']
              .filter(Boolean)
              .join(', ')
            const motif = c?.motif ? ` | motif="${c.motif}"` : ''
            const phaseCount = Array.isArray(c?.phases) && c.phases.length > 0 ? ` | ${c.phases.length} phases` : ''
            return `  • Beats ${(c?.beatStart ?? 0) + 1}-${(c?.beatEnd ?? 0) + 1}: "${c?.intent || c?.description || ''}"${motif}${trans ? ` (${trans})` : ''}${phaseCount}`
          })
          .join('\n')
      : scene?.music
        ? `Music Spotting: Single legacy scene bed only (${typeof scene.music === 'string' ? scene.music.slice(0, 100) : String(scene.music?.description || '').slice(0, 100)}) — no shot-level spotting cues`
        : 'Music Spotting: Unscored / dry (no music cues)'

  return [
    `Scene ${sceneNumber}: ${heading}${duration ? ` [${duration}]` : ''}`,
    beats.length > 0 ? '' : `Action: ${action}`,
    beats.length > 0 ? '' : narration ? `Narration: ${narration}` : '',
    beats.length > 0 ? '' : dialogue ? `Dialogue:\n  ${dialogue}` : '',
    movementLines,
    beatLines,
    musicCueLines,
  ]
    .filter(Boolean)
    .join('\n')
}

function summarizeNeighborScene(scene: any, sceneNumber: number, position: 'PREVIOUS' | 'NEXT'): string {
  if (!scene) return ''
  const heading = scene?.heading || 'Untitled'
  const snippetSource =
    (typeof scene?.action === 'string' && scene.action.trim()) ||
    (typeof scene?.narration === 'string' && scene.narration.trim()) ||
    ''
  const snippet = snippetSource.replace(/\s+/g, ' ').slice(0, 160)
  const dur =
    typeof scene?.duration === 'number' && scene.duration > 0 ? ` (${Math.round(scene.duration)}s)` : ''
  return `- ${position} (Scene ${sceneNumber}${dur}): ${heading}${snippet ? ` — ${snippet}${snippetSource.length > 160 ? '…' : ''}` : ''}`
}

function buildNeighborContext(scenesForAnalysis: any[], chunk: SceneChunk): string {
  const prev = chunk.startIndex > 0 ? summarizeNeighborScene(scenesForAnalysis[chunk.startIndex - 1], chunk.startIndex, 'PREVIOUS') : ''
  const next =
    chunk.endIndex < scenesForAnalysis.length
      ? summarizeNeighborScene(scenesForAnalysis[chunk.endIndex], chunk.endIndex + 1, 'NEXT')
      : ''
  const lines = [prev, next].filter(Boolean)
  if (!lines.length) return ''
  return `\nADJACENT SCENE CONTEXT (for transition & setup/payoff continuity only — do NOT score these):\n${lines.join('\n')}\n`
}

function buildRosterAndTreatmentContext(context: AnalysisContext): string {
  const meta = context.treatmentMeta
  const chars = [
    ...(meta?.character_descriptions || []),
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
    if (roster.length >= 12) break
  }

  const lines = [
    meta?.genre ? `- Genre: ${meta.genre}` : '',
    meta?.tone || meta?.tone_description ? `- Tone: ${meta.tone || meta.tone_description}` : '',
    meta?.intendedImpact ? `- Intended Audience Impact: ${meta.intendedImpact}` : '',
    roster.length ? `- Cast / Hosts / Subjects: ${roster.join(', ')}` : '',
  ].filter(Boolean)

  return lines.length ? `${lines.join('\n')}\n` : ''
}

function buildPriorSceneContext(
  previousScenes: SceneAnalysis[] | undefined,
  sceneNumbers: number[]
): string {
  if (!previousScenes?.length) return ''
  const byNum = new Map(previousScenes.map((s) => [s.sceneNumber, s]))
  const matched = sceneNumbers
    .map((n) => byNum.get(n))
    .filter((s): s is SceneAnalysis => Boolean(s))
  if (!matched.length) return ''

  const lines = matched.map((s) => {
    const topRecs = (s.recommendations || [])
      .slice(0, 2)
      .map((r) => r.text)
      .join('; ')
    return `- Scene ${s.sceneNumber}: prior score ${s.score}${topRecs ? ` | prior feedback: ${topRecs}` : ''}`
  })

  return `\nPRIOR ANALYSIS CONTEXT (acknowledge fixes if addressed; do not blindly repeat resolved issues):\n${lines.join('\n')}\n`
}

function buildAudienceContext(targetDemographic?: string): string {
  const trimmed = targetDemographic?.trim()
  if (!trimmed) return ''

  const culturallySpecific = /Cultural specificity:/i.test(trimmed)
  const culturalInstruction = culturallySpecific
    ? '\n\nThis audience is CULTURALLY SPECIFIC. Rigorously validate cultural authenticity: character names and identities, language/dialect, customs, faith, humor, and setting. Flag generic, culturally-neutral, or stereotyped elements, and give concrete, culturally-grounded fixes that name the exact element to change.'
    : ''

  return `\nCRITICAL CONTEXT — TARGET AUDIENCE PROFILE:\n${trimmed}\n\nJudge every scene SPECIFICALLY for the audience above.${culturalInstruction}`
}

type ScenePassOptions = {
  /** Single-scene retry already used the full output cap. */
  retriedSingle?: boolean
}

/**
 * Analyzes one chunk of scenes. Every scene in the chunk gets its own entry.
 * A truncated response is split in half and retried inside this call so a
 * durable step recovers instead of repeating the same overflowing prompt.
 */
export async function analyzeSceneChunk(
  context: AnalysisContext,
  chunk: SceneChunk,
  options?: ScenePassOptions
): Promise<ScenePassResult> {
  const { scenesForAnalysis, script, narrationPolicy, targetDemographic, languageBlock } = context
  const scenes = scenesForAnalysis.slice(chunk.startIndex, chunk.endIndex)
  if (!scenes.length) return { sceneAnalysis: [] }

  const profile: ProductionAnalysisProfile =
    context.analysisProfile ??
    (context.isRealEstateTour
      ? PRODUCTION_ANALYSIS_PROFILES.real_estate_tour
      : PRODUCTION_ANALYSIS_PROFILES.cinematic_drama)

  const { formatContext } = buildScriptARShowVsTellGuidance(narrationPolicy)
  const sceneBlocks = scenes
    .map((scene, i) => formatScene(scene, chunk.startIndex + i + 1))
    .join('\n---\n')

  const firstNumber = chunk.sceneNumbers[0]
  const lastNumber = chunk.sceneNumbers[chunk.sceneNumbers.length - 1]
  const beatLine =
    typeof chunk.blueprintBeatIndex === 'number'
      ? `- Blueprint beat ${chunk.blueprintBeatIndex + 1}${
          chunk.blueprintBeatTitle ? `: ${chunk.blueprintBeatTitle}` : ''
        }. Score only the scenes from this beat that are listed below.`
      : ''

  const chunkGeography = context.shotGeography
    ? context.shotGeography.slice(chunk.startIndex, chunk.endIndex)
    : undefined
  const filmingStyleBlock = buildFilmingStyleARPromptBlock(context.filmingStyle, chunkGeography)

  const prompt = `${profile.sceneAnalystPersona}

PRODUCTION TYPE: ${profile.label}
${profile.sceneGuardrail}${buildAudienceContext(targetDemographic)}${filmingStyleBlock}

SCRIPT CONTEXT (for continuity only — score only the scenes listed below):
- Title: ${script.title || 'Untitled Script'}
- Logline: ${script.logline || 'No logline provided'}
- Total scenes in script: ${scenesForAnalysis.length}
- You are scoring scenes ${firstNumber} through ${lastNumber}.
${beatLine}
${buildRosterAndTreatmentContext(context)}
FORMAT / NARRATION CONTEXT:
${formatContext}
Narration policy mode: ${narrationPolicy.mode}${narrationPolicy.blueprintHasNarrator ? ' (Blueprint defines a Narrator/Host character)' : ''}.
${buildNeighborContext(scenesForAnalysis, chunk)}${buildPriorSceneContext(context.previousScores?.sceneAnalysis, chunk.sceneNumbers)}
SCENES TO ANALYZE:
${sceneBlocks}

## REQUIREMENTS

Analyze EVERY scene listed above — return exactly ${scenes.length} entries, one per scene, using the scene numbers given.

For each scene provide:
- score (1-100): Calibrated quality score for a ${profile.label} production (90+ production-ready, 80-89 strong, 75-79 solid with clear polish opportunities, 65-74 developing, <65 needs rework).
- storyWeight (1-100): ${profile.sceneMetricSemantics.storyWeight}
- pacing: slow | moderate | fast — ${profile.sceneMetricSemantics.pacing}
- tension: low | medium | high — ${profile.sceneMetricSemantics.tension}
- characterDevelopment: minimal | moderate | strong — ${profile.sceneMetricSemantics.characterDevelopment}
- visualPotential: low | medium | high — ${profile.sceneMetricSemantics.visualPotential}
- notes: one sentence naming what works best for this ${profile.label} format, or the single most impactful fix.
- recommendations: list ONLY genuine, concrete, format-appropriate fixes this scene needs — do not pad with filler, and NEVER ask to convert non-fiction/training/memoir/real-estate into fictional drama. Each recommendation must name the exact Beat/Shot number, line, or visual/musical element to change, with priority (high | medium | low) and pointsDeducted (high 10-15, medium 5-9, low 1-4).
  • DRAMATIC CRAFT CHECK (for narrative/fiction scenes): Audit whether the scene has (a) a real polarity turn (+ → − or − → +) rather than flat agreement/catch-up, (b) indirect subtext & playable physical business instead of on-the-nose exposition, and (c) escalating suspense/dramatic irony pulling into the next scene.
  • MUSICAL SPOTTING CHECK ([Score]): Audit the scene's Music Spotting lines above! Flag flat wallpaper scoring or missed emotional turns — recommend specific beat ranges to start a cue on a turn, apply a hard silence drop ("exit: hard") before a reveal/betrayal, or swell in ("entry: swell") on an emotional beat. Prefix music spotting recommendations with "[Score]".${
    buildAudienceResonanceKlingActionCheck(profile.id)
      ? `\n${buildAudienceResonanceKlingActionCheck(profile.id)}`
      : ''
  }

Return ONLY valid JSON:
{
  "sceneAnalysis": [
    {"sceneNumber": ${firstNumber}, "sceneHeading": "<heading>", "score": <1-100>, "storyWeight": <1-100>, "pacing": "slow|moderate|fast", "tension": "low|medium|high", "characterDevelopment": "minimal|moderate|strong", "visualPotential": "low|medium|high", "notes": "<one sentence>", "recommendations": [{"text": "<specific fix>", "priority": "high|medium|low", "pointsDeducted": <number>}]}
  ]
}
${languageBlock ?? ''}`

  const maxOutputTokens = scenePassOutputTokens(scenes.length, options?.retriedSingle === true)

  const result = await generateText(prompt, {
    model: getAudienceResonanceModel(),
    temperature: 0.1,
    maxOutputTokens,
    thinkingLevel: 'medium',
    responseMimeType: 'application/json',
    timeoutMs: 75000,
    maxRetryAfterMs: 12000,
    maxRetries: 1,
    seed: context.contentSeed + chunk.index + (options?.retriedSingle ? 1 : 0),
  })

  if (result.finishReason === 'SAFETY') {
    throw new Error(
      `Scene analysis for scenes ${firstNumber}-${lastNumber} was blocked by safety filters.`
    )
  }
  if (result.finishReason === 'MAX_TOKENS') {
    const halves = halveSceneChunk(chunk)
    if (halves) {
      console.warn(
        `[Audience Resonance] Scenes ${firstNumber}-${lastNumber} truncated; splitting into ${halves[0].sceneNumbers[0]}-${halves[0].sceneNumbers[halves[0].sceneNumbers.length - 1]} and ${halves[1].sceneNumbers[0]}-${halves[1].sceneNumbers[halves[1].sceneNumbers.length - 1]}`
      )
      const sceneAnalysis: SceneAnalysis[] = []
      let modelId = result.modelId
      let requestedModelId = result.requestedModelId
      for (const half of halves) {
        const part = await analyzeSceneChunk(context, half)
        sceneAnalysis.push(...part.sceneAnalysis)
        modelId = part.modelId ?? modelId
        requestedModelId = part.requestedModelId ?? requestedModelId
      }
      return { sceneAnalysis, modelId, requestedModelId }
    }
    if (!options?.retriedSingle) {
      console.warn(
        `[Audience Resonance] Scene ${firstNumber} truncated; retrying at the output cap`
      )
      return analyzeSceneChunk(context, chunk, { retriedSingle: true })
    }
    throw new Error(
      `Scene analysis for scenes ${firstNumber}-${lastNumber} was truncated. Try a smaller chunk size.`
    )
  }

  const parsed = parseSceneAnalysis(result.text)

  return {
    sceneAnalysis: parsed,
    modelId: result.modelId,
    requestedModelId: result.requestedModelId,
  }
}

function normalizePacing(v: unknown): SceneAnalysis['pacing'] {
  return v === 'slow' || v === 'fast' || v === 'moderate' ? v : 'moderate'
}

function normalizeLowMedHigh(v: unknown): 'low' | 'medium' | 'high' {
  return v === 'low' || v === 'high' || v === 'medium' ? v : 'medium'
}

function normalizeCharDev(v: unknown): SceneAnalysis['characterDevelopment'] {
  return v === 'minimal' || v === 'strong' || v === 'moderate' ? v : 'moderate'
}

function normalizeRecPriority(v: unknown): SceneRecommendation['priority'] {
  return v === 'high' || v === 'low' || v === 'medium' ? v : 'medium'
}

function parseSceneAnalysis(raw: string): SceneAnalysis[] {
  if (!raw) return []
  let jsonText = raw.trim()
  const fenced = jsonText.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/)
  if (fenced) jsonText = fenced[1].trim()

  let payload: any
  try {
    payload = JSON.parse(jsonText)
  } catch {
    throw new Error('Failed to parse scene analysis JSON')
  }

  const list = Array.isArray(payload) ? payload : payload?.sceneAnalysis
  if (!Array.isArray(list)) return []

  return list
    .filter((entry: any) => typeof entry?.sceneNumber === 'number')
    .map((entry: any) => {
      const recommendations: SceneRecommendation[] = Array.isArray(entry.recommendations)
        ? entry.recommendations
            .map((rec: any): SceneRecommendation =>
              typeof rec === 'string'
                ? { text: rec, priority: 'medium' }
                : {
                    text: rec?.text || '',
                    priority: normalizeRecPriority(rec?.priority),
                    pointsDeducted:
                      typeof rec?.pointsDeducted === 'number' && Number.isFinite(rec.pointsDeducted)
                        ? clampScore(rec.pointsDeducted, 1, 15)
                        : undefined,
                  }
            )
            .filter((rec: SceneRecommendation) => Boolean(rec.text))
        : []

      const rawModelScore = typeof entry.score === 'number' ? entry.score : undefined
      const calibratedScore = computeDiminishingSceneScore(recommendations, rawModelScore)

      return {
        sceneNumber: entry.sceneNumber,
        sceneHeading: entry.sceneHeading || 'Untitled',
        score: calibratedScore,
        storyWeight:
          typeof entry.storyWeight === 'number' && Number.isFinite(entry.storyWeight)
            ? clampScore(entry.storyWeight, 1, 100)
            : undefined,
        pacing: normalizePacing(entry.pacing),
        tension: normalizeLowMedHigh(entry.tension),
        characterDevelopment: normalizeCharDev(entry.characterDevelopment),
        visualPotential: normalizeLowMedHigh(entry.visualPotential),
        notes: entry.notes || '',
        recommendations,
      }
    })
}
