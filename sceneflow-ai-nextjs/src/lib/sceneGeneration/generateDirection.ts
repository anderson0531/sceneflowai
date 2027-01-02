/**
 * Pure (non-DB-writing) helper that produces a fully-shaped
 * DetailedSceneDirection for a single scene.
 *
 * Lifted from `[api/scene/generate-direction/route.ts]` so both the
 * per-scene route and the Storyboard Express orchestrator can share
 * the same Gemini call + JSON repair + defaults pipeline without
 * duplicating logic.
 */

import {
  DetailedSceneDirection,
  SceneSegmentPromptBundleEntry,
} from '../../types/scene-direction'
import { generateSceneContentHash } from '../../lib/utils/contentHash'
import { generateText } from '@/lib/vertexai/gemini'
import {
  GEMINI_PRODUCT_MODELS,
  normalizeGeminiTextModel,
} from '@/lib/config/modelConfig'
import { getSceneBeats } from '@/lib/script/beatMigration'
import { getSceneMovements } from '@/lib/script/sceneMovements'
import { parsePersistedMusicCues, resolveBeatMusicCue } from '@/lib/script/sceneMusicCues'
import {
  buildFilmingStyleRevisionPromptBlock,
  type GlobalFilmingStyle,
} from '@/lib/script/filmingStyle'
import { buildSceneDirectionKlingHybridBlock } from '@/lib/script/klingActionDirectives'
import type { SceneDirectionResult } from './types'

const DEFAULT_SCENE_DIRECTION_TIMEOUT_MS = 95_000
const DEFAULT_SCENE_DIRECTION_TOTAL_TIMEOUT_MS = 220_000

export interface GenerateSceneDirectionParams {
  scene: {
    heading?: string | { text: string }
    action?: string
    visualDescription?: string
    narration?: string
    dialogue?: Array<{ character: string; text?: string; line?: string }>
    characters?: string[]
    [key: string]: any
  }
  /** Used only for log breadcrumbs. */
  sceneIndex?: number
  /** Optional creator global filming style contract. */
  filmingStyle?: GlobalFilmingStyle | null
  /** Optional AbortSignal to cancel the Vertex direction request when a run is aborted. */
  signal?: AbortSignal
  /** Optional per-attempt Vertex timeout (ms). */
  timeoutMs?: number
  /** Optional wall-clock total budget across failover hops (ms). */
  totalTimeoutMs?: number
}

async function callGemini(
  prompt: string,
  sceneIndex?: number,
  options?: {
    signal?: AbortSignal
    timeoutMs?: number
    totalTimeoutMs?: number
  }
): Promise<{ text: string; finishReason?: string }> {
  const envRollbackModel = process.env.GEMINI_MODEL?.trim()
  // Live Vertex benchmarks show `gemini-4-neon` exceeds 60–90s on dense 15-beat
  // scene direction JSON (`beatCoverage` + `dialogueTalentDirections` +
  // `segmentPromptBundle`), whereas `gemini-4-hydrogen` (Gen-4 fast) finishes
  // ~6k-token scene direction cleanly in ~45–50s with automatic fallback.
  const requestedModel = envRollbackModel
    ? normalizeGeminiTextModel(envRollbackModel)
    : GEMINI_PRODUCT_MODELS.gen4Fast
  const totalTimeoutMs =
    typeof options?.totalTimeoutMs === 'number' && options.totalTimeoutMs > 0
      ? options.totalTimeoutMs
      : DEFAULT_SCENE_DIRECTION_TOTAL_TIMEOUT_MS
  const timeoutMs = Math.min(
    typeof options?.timeoutMs === 'number' && options.timeoutMs > 0
      ? options.timeoutMs
      : DEFAULT_SCENE_DIRECTION_TIMEOUT_MS,
    totalTimeoutMs
  )
  const result = await generateText(prompt, {
    model: requestedModel,
    temperature: 0.7,
    topP: 0.95,
    maxOutputTokens: 12000,
    responseMimeType: 'application/json',
    thinkingLevel: 'low',
    timeoutMs,
    totalTimeoutMs,
    maxRetries: 1,
    maxRetryAfterMs: 10_000,
    ...(options?.signal ? { signal: options.signal } : {}),
  })
  if (result.modelId && result.modelId !== requestedModel) {
    console.log(
      `[generateSceneDirection] Used fallback model ${result.modelId} for scene`,
      sceneIndex
    )
  } else if (result.modelId) {
    console.log(
      `[generateSceneDirection] Completed via ${result.modelId} for scene`,
      sceneIndex
    )
  }
  return { text: result.text, finishReason: result.finishReason }
}

function extractJsonFromResponse(responseText: string): string {
  let text = responseText.trim()
  const codeBlockMatch = text.match(/```(?:json|JSON)?\s*\n?([\s\S]*?)\n?\s*```/)
  if (codeBlockMatch) {
    text = codeBlockMatch[1].trim()
  } else {
    if (text.startsWith('```json')) {
      text = text.replace(/^```json\s*\n?/, '').replace(/\n?\s*```\s*$/, '')
    } else if (text.startsWith('```')) {
      text = text.replace(/^```\s*\n?/, '').replace(/\n?\s*```\s*$/, '')
    }
  }
  if (!text.startsWith('{')) {
    const firstBrace = text.indexOf('{')
    if (firstBrace >= 0) {
      text = text.substring(firstBrace)
    }
  }
  return text
}

function repairTruncatedJson(text: string): string {
  try {
    JSON.parse(text)
    return text
  } catch {}
  let repaired = text
  const quoteCount = (repaired.match(/(?<!\\)"/g) || []).length
  if (quoteCount % 2 !== 0) repaired += '"'
  let braces = 0,
    brackets = 0
  let inString = false
  for (let i = 0; i < repaired.length; i++) {
    const ch = repaired[i]
    if (ch === '"' && (i === 0 || repaired[i - 1] !== '\\')) {
      inString = !inString
      continue
    }
    if (inString) continue
    if (ch === '{') braces++
    else if (ch === '}') braces--
    else if (ch === '[') brackets++
    else if (ch === ']') brackets--
  }
  repaired = repaired.replace(/,\s*$/, '')
  while (brackets > 0) {
    repaired += ']'
    brackets--
  }
  while (braces > 0) {
    repaired += '}'
    braces--
  }
  return repaired
}

function fillDirectionDefaults(direction: any): DetailedSceneDirection {
  if (!direction.camera) {
    direction.camera = {
      coveragePhilosophy: '',
      shots: [],
      angle: 'Eye-Level',
      movement: 'Static',
      lensChoice: 'Standard (50mm)',
      focus: 'Deep Focus',
    }
  }
  if (!direction.lighting) {
    direction.lighting = {
      overallMood: 'Natural',
      timeOfDay: 'Day',
      keyLight: 'Soft key from camera left',
      fillLight: 'Ambient fill',
      backlight: 'Rim light for separation',
      practicals: 'None',
      colorTemperature: 'Neutral',
    }
  }
  if (!direction.scene) {
    direction.scene = {
      location: 'Interior',
      keyProps: [],
      atmosphere: 'Neutral',
    }
  }
  if (!direction.talent) {
    direction.talent = {
      blocking: 'Standard positioning',
      keyActions: ['Perform dialogue as written'],
      emotionalBeat: 'As scripted',
    }
  }
  if (!direction.audio) {
    direction.audio = {
      priorities: 'Clean dialogue capture',
      considerations: 'Standard set protocols',
    }
  }
  if (!direction.sceneDescription) direction.sceneDescription = ''
  if (!Array.isArray(direction.segmentPromptBundle)) {
    direction.segmentPromptBundle = []
  }
  if (!direction.performanceDirection) {
    direction.performanceDirection = {
      microExpressions: ['subtle facial transitions matching the emotional beat'],
      physicalWeight: 'Natural weight and gravity in all movement',
      emotionalTransitions: ['As scripted'],
      subtextMotivation: 'Inner motivation aligned with dialogue and action',
      physiologicalCues: 'Natural breathing and tension appropriate to the moment',
    }
  }
  if (!direction.veoOptimization) {
    direction.veoOptimization = {
      subsurfaceScattering: true,
      negativePrompts: [
        'stiff posture',
        'frozen expression',
        'robotic movement',
        'digital mask',
        'mannequin-like',
        'lifeless expression',
        'mechanical motion',
        'unnatural pose',
      ],
      motionQuality: 'weighted',
      objectInteraction: 'Characters interact WITH objects, not just near them',
      textureHints: ['realistic skin and fabric textures', 'visible material detail'],
    }
  }
  if (!direction.narrativeLighting) {
    direction.narrativeLighting = {
      keyPracticals: ['practical lights that serve the emotional story'],
      atmosphericElements: ['subtle atmospheric depth in the light'],
      colorTemperatureStory: 'Color temperature reinforces the scene mood',
      shadowNarrative: 'Shadows emphasize psychological depth',
    }
  }
  return direction as DetailedSceneDirection
}

function splitNarrationSentences(text: string): string[] {
  const raw = String(text || '').trim()
  if (!raw) return []
  return raw
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean)
}

interface TimelineRow {
  timelineIndex: number
  kind: 'narration' | 'dialogue'
  dialogueIndex?: number
  character: string
  lineText: string
}

function buildSegmentPromptTimeline(
  scene: GenerateSceneDirectionParams['scene']
): TimelineRow[] {
  const timeline: TimelineRow[] = []
  const narrationLines = splitNarrationSentences(scene.narration || '')
  narrationLines.forEach((lineText) => {
    timeline.push({
      timelineIndex: timeline.length,
      kind: 'narration',
      character: 'NARRATOR',
      lineText,
    })
  })
  const dialogue = Array.isArray(scene.dialogue) ? scene.dialogue : []
  dialogue.forEach((d, idx) => {
    const lineText = String(d?.line || d?.text || '').trim()
    if (!lineText) return
    timeline.push({
      timelineIndex: timeline.length,
      kind: 'dialogue',
      dialogueIndex: idx,
      character: String(d?.character || 'UNKNOWN'),
      lineText,
    })
  })
  return timeline
}

function fallbackPromptBundle(
  scene: GenerateSceneDirectionParams['scene']
): SceneSegmentPromptBundleEntry[] {
  const timeline = buildSegmentPromptTimeline(scene)
  const visualBase = String(scene.visualDescription || scene.action || '').trim()
  return timeline.map((line) => ({
    timelineIndex: line.timelineIndex,
    kind: line.kind,
    dialogueIndex: line.dialogueIndex,
    character: line.character,
    lineText: line.lineText,
    segmentDirectionSummary: `${line.character}: ${line.lineText}`.slice(0, 240),
    startFramePrompt: visualBase || `Opening visual for ${line.character} line`,
    endFramePrompt: `End state after this beat: ${line.lineText}`.slice(0, 320),
    videoPrompt: `Cinematic continuation for ${line.character}: ${line.lineText}`.slice(
      0,
      480
    ),
  }))
}

function normalizePromptBundle(
  scene: GenerateSceneDirectionParams['scene'],
  direction: DetailedSceneDirection
): SceneSegmentPromptBundleEntry[] {
  const timeline = buildSegmentPromptTimeline(scene)
  const source = Array.isArray(direction.segmentPromptBundle)
    ? direction.segmentPromptBundle
    : []
  const byTimeline = new Map<number, any>()
  for (const row of source) {
    if (typeof row?.timelineIndex === 'number' && row.timelineIndex >= 0) {
      byTimeline.set(row.timelineIndex, row)
    }
  }
  return timeline.map((line) => {
    const row = byTimeline.get(line.timelineIndex)
    return {
      timelineIndex: line.timelineIndex,
      kind: line.kind,
      dialogueIndex: line.dialogueIndex,
      character: line.character,
      lineText: line.lineText,
      segmentDirectionSummary: String(
        row?.segmentDirectionSummary || `${line.character}: ${line.lineText}`
      ).trim(),
      startFramePrompt: String(
        row?.startFramePrompt || row?.startFrameDescription || ''
      ).trim(),
      endFramePrompt: String(
        row?.endFramePrompt || row?.endFrameDescription || ''
      ).trim(),
      videoPrompt: String(row?.videoPrompt || row?.f2vPrompt || '').trim(),
    }
  })
}

/**
 * The scene's movement arc and the beats inside each movement.
 *
 * Direction written against a whole scene produces one blocking note, one
 * angle, and one emotional beat that every frame then reuses. Naming the
 * movements and the beats under them lets the model order `camera.shots` and
 * `talent.keyActions` to the beat timeline instead of to the scene as a whole.
 */
function buildSceneArcBlock(scene: GenerateSceneDirectionParams['scene']): {
  block: string
  movementCount: number
  beatCount: number
} {
  const beats = getSceneBeats(scene as Record<string, unknown>)
  if (beats.length === 0) return { block: '', movementCount: 0, beatCount: 0 }

  const movements = getSceneMovements(scene as Record<string, unknown>, beats)
  if (movements.length === 0) return { block: '', movementCount: 0, beatCount: beats.length }

  const musicCues = parsePersistedMusicCues(
    (scene as Record<string, unknown>).sceneMusicCues,
    beats
  )

  const lines: string[] = [
    `SCENE ARC (${movements.length} movements across ${beats.length} beats — this is the story the beats tell, in order):`,
  ]
  for (const movement of movements) {
    lines.push(
      `Movement ${movement.index + 1} (beats ${movement.beatStart + 1}-${movement.beatEnd + 1}): ${movement.summary}`
    )
    for (let i = movement.beatStart; i <= movement.beatEnd && i < beats.length; i++) {
      const beat = beats[i]
      const label =
        beat.kind === 'action'
          ? beat.actionDescription || 'action beat'
          : `${beat.character || 'SPEAKER'}: ${beat.line || ''}`
      const roleTag =
        beat.beatRole === 'establishing' ||
        (i === 0 && beat.kind === 'action' && /\bestablishing\b/i.test(beat.beatDirection?.shotType || ''))
          ? ', ESTABLISHING SHOT'
          : ''
      const cue = resolveBeatMusicCue(musicCues, i)
      const scoreTag = cue?.intent
        ? ` [SCORE: "${cue.intent}"${cue.entry && i === cue.beatStart ? `, in=${cue.entry}` : ''}${cue.exit && i === cue.beatEnd ? `, out=${cue.exit}` : ''}]`
        : musicCues.length > 0
          ? ' [UNSCORED/DRY]'
          : ''
      lines.push(`  Beat ${i + 1} (${beat.kind}${roleTag})${scoreTag}: ${String(label).slice(0, 200)}`)
    }
  }

  return {
    block: lines.join('\n'),
    movementCount: movements.length,
    beatCount: beats.length,
  }
}

function buildSceneDirectionPrompt(
  scene: GenerateSceneDirectionParams['scene']
): string {
  const heading =
    typeof scene.heading === 'string' ? scene.heading : scene.heading?.text || ''
  const action = scene.action || ''
  const visualDescription = scene.visualDescription || ''
  const narration = scene.narration || ''
  const dialogue = scene.dialogue || []
  const characters = scene.characters || []

  const dialogueText = dialogue
    .map((d, idx) => `[${idx}] ${d.character}: ${d.line || d.text || ''}`)
    .join('\n')
  const charactersList =
    characters.length > 0 ? `\nCharacters in scene: ${characters.join(', ')}\n` : ''

  const dialogueLinesList = dialogue.map((d, idx) => ({
    index: idx,
    character: d.character,
    line: d.line || d.text || '',
  }))
  const segmentPromptTimeline = buildSegmentPromptTimeline(scene)
  const arc = buildSceneArcBlock(scene)

  const arcRules = arc.block
    ? `
${arc.block}

DIRECT THE ARC, NOT THE AVERAGE (MANDATORY):
- "sceneDescription" MUST be exactly ${arc.movementCount} sentence(s) — ONE per movement, in movement order, each describing that movement's change in plain language.
- "camera.coveragePhilosophy" is how this scene is covered, in director language. Do not fill "camera.shots" with one scale per beat. A scale list is optional and sparse; omit it rather than recycling Wide / Medium / Close-Up.
- "beatCoverage" MUST contain exactly one object per beat in the arc above, in beat order. Design a cohesive, entertaining, professional shot flow across the scene:
  • Maintain 180-degree camera axis and consistent screen-left / screen-right character geography within each movement so cuts match seamlessly.
  • When Beat 1 is marked as an ESTABLISHING SHOT, beatCoverage[0] MUST use a wide/establishing shotType ("Wide Establishing Shot" or "Establishing Shot") and frame the environment/spatial layout to orient the viewer before cutting into closer coverage.
  • Progress shot scales naturally across each movement (establish geography → medium/OTS interaction → close-up or insert on emotional turns); shotType is optional free text — leave it out when a scale would be arbitrary.
  • For each beat, specify why that image exists (coveragePurpose), how the camera behaves (lensEnergy), who or what is where (spatialRelationship), cameraAngle, concrete beat-specific blocking (screen-left/right, weight, hands), gaze (eyeline target), emotion (specific facial/physical tell per visible character), frozenMoment (one settled photographic instant), and lightingAccent.
- Never condense, shorten, or paraphrase quoted dialogue. A spoken line that runs long continues across later beats. Do not cut words to fit a clip.
- "talent.keyActions" MUST contain one entry per movement (${arc.movementCount} total), in movement order, naming the physical action that carries that movement.
- "talent.blocking" MUST describe how positions CHANGE from the first movement to the last, not one static arrangement.
`
    : ''

  return `You are a world-class film director and cinematographer specializing in scene direction for hybrid AI video production (Google Omni 1.2 Flash for dialogue/drama up to 15s + Direct Kling 4.5 for kinetic action set-pieces up to 30–45s and Creative policy-sensitive combat). Your task is to generate detailed, professional-grade technical instructions optimized for cinematic, human-like performances and grounded physical action based on the following scene information.

${buildSceneDirectionKlingHybridBlock()}

SCENE INFORMATION:
${heading ? `Heading: ${heading}\n` : ''}${charactersList}${action ? `Action: ${action}\n` : ''}${visualDescription ? `Visual Description: ${visualDescription}\n` : ''}${narration ? `Narration: ${narration}\n` : ''}${dialogueText ? `Dialogue:\n${dialogueText}\n` : ''}${arcRules}
CRITICAL TALENT RULE:
- The talent blocking MUST reference ONLY the characters listed above
- DO NOT invent new characters or add characters not in this scene
- Reference characters by name exactly as listed

CINEMATIC PERFORMANCE DIRECTION:
For each dialogue line, provide specific, actionable performance direction that elevates the acting to cinematic quality. Follow these principles:
1. CINEMATIC SETUP: Describe the shot composition and physical context (e.g., "Cinematic Close-up: She sits at a mahogany desk under a single warm lamp")
2. MICRO-EXPRESSIONS: Add subtle facial transitions (e.g., "eyes widen with recognition, lower lip trembles imperceptibly")
3. PHYSICAL ACTION: Describe movements with weight and texture (e.g., "pulls the faded photograph into the light, fingers trembling")
4. EMOTIONAL TRANSITION: Map the emotional arc (e.g., "Recognition → Grief → Comfort")
5. SUBTEXT: The character's inner motivation beneath the words
6. PHYSIOLOGICAL: Breathing patterns, swallowing, tension (e.g., "breathing becomes shallow and heavy")
7. DIALOGUE FIDELITY: Keep every spoken word. Continue a long line across later beats instead of shortening it to fit a clip.

CRITICAL QUALITY GUIDELINES (apply to every scene):
1. Replace generic emotions (sad, happy) with transitional sequences showing the journey
2. Add micro-expressions and physiological cues (trembling lip, shallow breathing)
3. Include physical weight and gravity in all movement descriptions
4. Make characters interact WITH objects, not just NEAR them
5. Add narrative purpose to lighting choices
6. Include subtext and motivation for all talent direction
7. Add "subsurface scattering" keyword for realistic skin rendering during facial acting
8. Include negative prompts to prevent stiff/mannequin-like renders

Generate comprehensive technical direction suitable for professional film production and AI video generation. Return ONLY valid JSON with this exact structure:

{
  "sceneDescription": "${
    arc.movementCount > 0
      ? `Exactly ${arc.movementCount} sentences, ONE per movement in movement order. Each sentence says WHO does WHAT and HOW the situation changes during that movement, in plain language with no film jargon.`
      : 'A clear, plain-language narrative summary (2-4 sentences) of what happens in this scene. Describe the intent, action, and emotional arc in accessible terms that anyone can understand without film jargon. Focus on WHO does WHAT, WHY, and how the emotional tone shifts.'
  }",
  "camera": {
    "coveragePhilosophy": "How this scene is covered, as a director would say it — not a checklist of shot scales",
    "shots": ["optional sparse scale notes; omit this array rather than listing one scale per beat"],
    "angle": "camera angle, e.g., 'Eye-Level', 'Low Angle', 'High Angle', 'Over-the-Shoulder'",
    "movement": "camera movement, e.g., 'Static', 'Handheld', 'Steadicam', 'Dolly In', 'Pan Left', 'Jib Up'",
    "lensChoice": "lens specification, e.g., 'Wide-Angle (24mm) for depth', 'Standard (50mm)', 'Telephoto (85mm) for compression'",
    "focus": "focus description, e.g., 'Deep Focus', 'Shallow Depth-of-Field', 'Rack Focus from [Prop] to [Actor]'"
  },
  "beatCoverage": [
    {
      "coveragePurpose": "why this beat is its own image",
      "lensEnergy": "how the camera behaves on this beat",
      "spatialRelationship": "who and what is where in the frame",
      "shotType": "optional free-text scale; omit when a scale would be arbitrary",
      "cameraAngle": "beat-specific angle, e.g., 'Eye-Level', 'Low Angle', 'Over-the-Shoulder'",
      "blocking": "concrete physical staging and posture for this specific beat (screen-left/right, weight, hands)",
      "gaze": "exact eyeline target for visible characters in this beat",
      "emotion": "specific facial and physical tell for each visible character in this beat",
      "frozenMoment": "one settled photographic instant capturing the opening composition of this beat",
      "lightingAccent": "beat-specific light or shadow accent on the subject",
      "productionLane": "optional: 'kling_action' for 20-30s kinetic action choreography or 'kling_creative' for combat/weapon policy shots; omit for standard Omni 1.2 beats",
      "klingReason": "optional: 'kinetic_action' | 'policy_creative' | 'long_action_oner' (include only with productionLane)",
      "targetDurationSeconds": "optional integer 3-45 (default 30 for kling_action; omit for standard Omni 1.2 beats)"
    }
  ],
  "hasKlingActionBeats": false,
  "klingBeatNotes": "optional concise note naming which beats require 30s Kling 4.5 action choreography or Creative routing (omit if none)",
  "lighting": {
    "overallMood": "lighting mood, e.g., 'High-Key', 'Low-Key', 'Soft & Natural', 'Hard & Dramatic', 'Film Noir'",
    "timeOfDay": "time of day, e.g., 'Golden Hour', 'Mid-day', 'Night', 'Twilight'",
    "keyLight": "key light setup, e.g., 'Hard light from camera left'",
    "fillLight": "fill light setup, e.g., 'Soft fill from camera right, 50% power'",
    "backlight": "backlight/rim light, e.g., 'To create separation from the background'",
    "practicals": "practical lights, e.g., 'Desk lamp ON', 'TV screen as primary source'",
    "colorTemperature": "color temperature, e.g., 'Warm (Tungsten)', 'Cool (Daylight)', 'Stylized (e.g., blue/orange)'"
  },
  "scene": {
    "location": "location description including built-in architecture, e.g., 'Messy apartment living room', 'Sunlit kitchen with built-in wooden cabinetry across the room from the island'",
    "keyProps": ["array of handheld/hero props only, e.g., 'A steaming coffee mug', 'A specific document on the desk'. Do not list door/hatch/vault/lockdown/valve wheels or other mounted architectural hardware"],
    "atmosphere": "atmospheric description, e.g., 'Hazy/Smoky', 'Clean & Minimalist', 'Cluttered & Chaotic'"
  },
  "talent": {
    "blocking": "actor blocking, e.g., 'Actor A starts at the window, walks to the desk on [line]', 'Actor B enters from screen left'",
    "keyActions": ["array of key actions, e.g., 'Slams the phone down', 'Looks away wistfully', 'Taps fingers impatiently'"],
    "emotionalBeat": "emotional beat, e.g., 'Convey anxiety', 'A moment of realization', 'Suppressed anger'"
  },
  "audio": {
    "priorities": "audio priorities, e.g., 'Capture clean dialogue', 'Prioritize environmental sounds', 'Silence on set'",
    "considerations": "audio considerations, e.g., 'Be aware of HVAC noise', 'Room tone needed for this location'"
  },
  "performanceDirection": {
    "microExpressions": ["specific micro-expressions: 'lower lip trembles almost imperceptibly', 'eyes widen with recognition'"],
    "physicalWeight": "description of physical weight and physics in movement",
    "emotionalTransitions": ["emotional arc: 'Recognition → Grief → Acceptance'"],
    "subtextMotivation": "what the character is really feeling beneath the surface",
    "physiologicalCues": "breathing, pulse, tension visible in the body"
  },
  "veoOptimization": {
    "subsurfaceScattering": true,
    "negativePrompts": ["stiff posture", "frozen expression", "robotic movement", "mannequin-like", "lifeless expression"],
    "motionQuality": "one of: fluid, weighted, deliberate, dynamic",
    "objectInteraction": "how character interacts WITH objects",
    "textureHints": ["texture and material hints for realism"]
  },
  "narrativeLighting": {
    "keyPracticals": ["practical lights that tell the story"],
    "atmosphericElements": ["visible atmospheric effects in light"],
    "colorTemperatureStory": "how color temperature tells the emotion",
    "shadowNarrative": "what the shadows reveal"
  },
  "dialogueTalentDirections": [
    ${dialogueLinesList
      .map(
        (d) => `{
      "character": "${d.character}",
      "lineText": "${d.line.replace(/"/g, '\\"').substring(0, 100)}${d.line.length > 100 ? '...' : ''}",
      "cinematicSetup": "Describe the shot composition and physical context for this line",
      "microExpression": "Subtle facial transitions during this line",
      "physicalAction": "Physical movement with weight and texture",
      "emotionalTransition": "Emotional arc during this line, e.g., 'Hope → Doubt → Resignation'",
      "subtextMotivation": "What the character is really feeling beneath the words",
      "physiologicalCues": "Breathing, tension, and physical responses"
    }`
      )
      .join(',\n    ')}
  ],
  "segmentPromptBundle": [
    ${segmentPromptTimeline
      .map(
        (line) => `{
      "timelineIndex": ${line.timelineIndex},
      "kind": "${line.kind}",
      ${typeof line.dialogueIndex === 'number' ? `"dialogueIndex": ${line.dialogueIndex},` : ''}
      "character": "${line.character.replace(/"/g, '\\"')}",
      "lineText": "${line.lineText.replace(/"/g, '\\"').substring(0, 180)}${line.lineText.length > 180 ? '...' : ''}",
      "segmentDirectionSummary": "One concise sentence describing this segment's visual beat.",
      "startFramePrompt": "Detailed start frame prompt for this line's segment.",
      "endFramePrompt": "Detailed end frame prompt showing the changed end state.",
      "videoPrompt": "F2V cinematic motion prompt for this exact line."
    }`
      )
      .join(',\n    ')}
  ]
}

IMPORTANT:
- Use professional film terminology
- Be specific and actionable for crew members
- Consider the emotional tone and narrative context
- Ensure all arrays contain at least one item
- For dialogueTalentDirections, provide SPECIFIC direction for each line - avoid generic descriptions
- Make each dialogue direction cinematic and evocative, not just descriptive
- segmentPromptBundle is MANDATORY and must include exactly one object per timeline line provided
- Do not reuse the same summary/start/end/video prompts for all rows; each row must reflect its own line and beat
- Return ONLY valid JSON, no markdown formatting, no explanations`
}

function normalizeBeatCoverage(raw: unknown, beatCount: number) {
  if (!Array.isArray(raw)) return beatCount > 0 ? [] : undefined
  const rows = raw
    .filter((row) => row && typeof row === 'object')
    .map((row) => {
      const item = row as Record<string, unknown>
      const text = (key: string) =>
        typeof item[key] === 'string' && item[key].trim() ? String(item[key]).trim() : undefined
      return {
        coveragePurpose: text('coveragePurpose'),
        lensEnergy: text('lensEnergy'),
        spatialRelationship: text('spatialRelationship'),
        shotType: text('shotType'),
        cameraAngle: text('cameraAngle'),
        cameraMovement: text('cameraMovement') ?? text('lensEnergy'),
        blocking: text('blocking'),
        gaze: text('gaze'),
        emotion: text('emotion'),
        frozenMoment: text('frozenMoment'),
        lightingAccent: text('lightingAccent'),
        propInteraction: text('propInteraction'),
      }
    })
  return rows.length > 0 ? rows : undefined
}

/**
 * Generate a DetailedSceneDirection for one scene.
 *
 * Throws on hard failures (e.g. unparseable AI response). The caller is
 * responsible for converting thrown errors into the appropriate transport
 * (HTTP / SSE event).
 */
export async function generateSceneDirection(
  params: GenerateSceneDirectionParams
): Promise<SceneDirectionResult> {
  const { scene, sceneIndex, filmingStyle, signal, timeoutMs, totalTimeoutMs } = params
  const filmingStyleBlock = buildFilmingStyleRevisionPromptBlock(filmingStyle)
  const prompt = `${buildSceneDirectionPrompt(scene)}${filmingStyleBlock}`

  console.log('[generateSceneDirection] Calling Gemini for scene', sceneIndex)
  const { text: responseText, finishReason } = await callGemini(prompt, sceneIndex, {
    signal,
    timeoutMs,
    totalTimeoutMs,
  })

  if (finishReason === 'MAX_TOKENS') {
    console.warn(
      '[generateSceneDirection] Response may be truncated (MAX_TOKENS) for scene',
      sceneIndex
    )
  }

  let sceneDirection: DetailedSceneDirection
  const cleanedText = extractJsonFromResponse(responseText)
  try {
    sceneDirection = JSON.parse(cleanedText)
  } catch (firstParseError) {
    if (finishReason === 'MAX_TOKENS' || !cleanedText.endsWith('}')) {
      console.warn('[generateSceneDirection] Attempting JSON repair for truncated response')
      const repaired = repairTruncatedJson(cleanedText)
      sceneDirection = JSON.parse(repaired)
    } else {
      throw firstParseError
    }
  }

  sceneDirection = fillDirectionDefaults(sceneDirection)
  sceneDirection.beatCoverage = normalizeBeatCoverage(
    (sceneDirection as { beatCoverage?: unknown }).beatCoverage,
    getSceneBeats(scene as Record<string, unknown>).length
  )
  if (sceneDirection.camera && !Array.isArray(sceneDirection.camera.shots)) {
    sceneDirection.camera.shots = []
  }
  sceneDirection.segmentPromptBundle = normalizePromptBundle(scene, sceneDirection)
  if (sceneDirection.segmentPromptBundle.length === 0) {
    sceneDirection.segmentPromptBundle = fallbackPromptBundle(scene)
  }
  sceneDirection.generatedAt = new Date().toISOString()
  sceneDirection.basedOnContentHash = generateSceneContentHash(scene)

  return { sceneDirection }
}
