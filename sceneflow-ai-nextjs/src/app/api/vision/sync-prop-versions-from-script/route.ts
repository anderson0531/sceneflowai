import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateText } from '@/lib/vertexai/gemini'
import { safeParseJsonFromText } from '@/lib/safeJson'
import type { PropVersion, PropVersionAppliesFrom } from '@/types/visionReferences'

export const runtime = 'nodejs'
export const maxDuration = 120

interface PropSyncBeatInput {
  beatId?: string
  kind?: string
  actionDescription?: string
  line?: string
  frozenMoment?: string
  propInteraction?: string
}

interface PropSyncSceneInput {
  sceneNumber: number
  heading?: string
  action?: string
  visualDescription?: string
  beats?: PropSyncBeatInput[]
}

interface SyncPropVersionsRequest {
  prop: {
    id: string
    name: string
    description?: string
    category?: string
    dimensions?: string
    versions?: Array<{
      id: string
      name: string
      stateNotes: string
      sceneNumbers?: number[]
      appliesFrom?: PropVersionAppliesFrom
    }>
  }
  scenes: PropSyncSceneInput[]
  screenplayContext?: {
    genre?: string
    tone?: string
    setting?: string
    logline?: string
  }
}

function parseAppliesFrom(raw: unknown): PropVersionAppliesFrom | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const rec = raw as Record<string, unknown>
  const sceneNumber = Number(rec.sceneNumber)
  const beatIndex = Number(rec.beatIndex)
  if (!Number.isFinite(sceneNumber) || sceneNumber < 1) return undefined
  if (!Number.isFinite(beatIndex) || beatIndex < 0) return undefined
  const beatId =
    typeof rec.beatId === 'string' && rec.beatId.trim() ? rec.beatId.trim() : undefined
  return { sceneNumber, beatIndex, beatId }
}

function formatSceneForPropAnalysis(scene: PropSyncSceneInput): string {
  const lines: string[] = [
    `SCENE ${scene.sceneNumber}${scene.heading ? `: ${scene.heading}` : ''}`,
  ]
  if (scene.action?.trim()) lines.push(`Action: ${scene.action.trim().slice(0, 1200)}`)
  if (scene.visualDescription?.trim()) {
    lines.push(`Visual: ${scene.visualDescription.trim().slice(0, 600)}`)
  }
  if (Array.isArray(scene.beats) && scene.beats.length > 0) {
    lines.push('Beats:')
    scene.beats.forEach((beat, idx) => {
      const parts = [
        beat.actionDescription,
        beat.line ? `"${beat.line}"` : undefined,
        beat.propInteraction ? `[propInteraction: ${beat.propInteraction}]` : undefined,
        beat.frozenMoment ? `[moment: ${beat.frozenMoment}]` : undefined,
      ].filter(Boolean)
      if (parts.length > 0) {
        lines.push(`  [Beat ${idx}] ${parts.join(' | ').slice(0, 400)}`)
      }
    })
  }
  return lines.join('\n')
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body: SyncPropVersionsRequest = await req.json()
    const { prop, scenes, screenplayContext } = body

    if (!prop?.id || !prop?.name?.trim()) {
      return NextResponse.json({ error: 'prop is required' }, { status: 400 })
    }
    if (!Array.isArray(scenes) || scenes.length === 0) {
      return NextResponse.json({ error: 'No scenes provided for analysis' }, { status: 400 })
    }

    const existing = prop.versions || []
    const sceneContext = scenes.map(formatSceneForPropAnalysis).join('\n\n---\n\n')
    const existingList = existing.length
      ? `\n\nEXISTING PROP VARIATIONS (preserve exact name & stateNotes if still accurate):\n${existing
          .map(
            (v) =>
              `- id=${v.id} name="${v.name}" scenes=[${(v.sceneNumbers || []).join(', ')}] notes="${(v.stateNotes || '').slice(0, 160)}"`
          )
          .join('\n')}`
      : ''

    const prompt = `You are a film property master checking continuity across scenes for a single prop: "${prop.name}".

PROP: ${prop.name}
Category: ${prop.category || 'prop'}
Base Description: ${prop.description || 'Not specified'}
${prop.dimensions ? `Dimensions: ${prop.dimensions}` : ''}

SCREENPLAY CONTEXT:
Genre: ${screenplayContext?.genre || 'Drama'}
Tone: ${screenplayContext?.tone || 'Neutral'}
Setting: ${screenplayContext?.setting || 'Contemporary'}
Logline: ${screenplayContext?.logline || 'Not specified'}

SCENES WHERE THIS PROP APPEARS:
${sceneContext}
${existingList}

TASK: Identify ONLY clear, lasting, visually noticeable PHYSICAL STATE CHANGES to "${prop.name}" across the script.

CONSERVATIVE RULES (props change far less often than locations):
1. Most props DO NOT change across scenes. If "${prop.name}" stays visually the same throughout (merely carried, held, set down, handed off, placed in a bag, or seen under different lighting), return "suggestions": [].
2. Only create a variation for a lasting physical transformation that must stay consistent in subsequent shots — e.g., cracked/shattered glass or casing, burned/charred, bloodstained/muddy/soaked, opened to reveal interior contents, activated/glowing/lit display, dented/broken, disassembled, or altered markings.
3. Do NOT create variations for transient handling (held in hand, tucked in pocket), camera angles, lighting changes, or intact base state (omit the base intact state).
4. stateNotes must describe ONLY the visible physical delta applied to the prop itself (no people, no hands, no room background).
5. appliesFrom is the 1-based sceneNumber and 0-based beatIndex where this altered state first becomes visible.

Respond with valid JSON only:
{
  "suggestions": [
    {
      "name": "Short label (2-4 words, e.g. Cracked Lens, Open & Glowing)",
      "stateNotes": "Visible physical change to the prop itself",
      "sceneNumbers": [3, 4],
      "appliesFrom": { "sceneNumber": 3, "beatIndex": 1 },
      "reason": "Brief script evidence"
    }
  ],
  "analysis": "One-sentence summary"
}`

    const result = await generateText(prompt, {
      temperature: 0.1,
      maxOutputTokens: 2048,
      responseMimeType: 'application/json',
    })

    let suggestions: Array<
      Pick<PropVersion, 'name' | 'stateNotes' | 'sceneNumbers' | 'appliesFrom' | 'reason'>
    > = []
    let analysis = ''

    try {
      const parsed = safeParseJsonFromText(result.text)
      if (Array.isArray(parsed?.suggestions)) {
        suggestions = parsed.suggestions
          .map((item: Record<string, unknown>) => {
            const name = String(item.name || '').trim()
            const stateNotes = String(item.stateNotes || item.description || '').trim()
            if (!name || !stateNotes) return null
            const appliesFrom = parseAppliesFrom(item.appliesFrom)
            const sceneNumbers = Array.isArray(item.sceneNumbers)
              ? item.sceneNumbers
                  .map((n) => Number(n))
                  .filter((n) => Number.isFinite(n) && n > 0)
              : appliesFrom
                ? [appliesFrom.sceneNumber]
                : []
            return {
              name,
              stateNotes,
              sceneNumbers,
              appliesFrom,
              reason: typeof item.reason === 'string' ? item.reason.trim() : undefined,
            }
          })
          .filter(Boolean) as typeof suggestions
      }
      analysis = typeof parsed?.analysis === 'string' ? parsed.analysis.trim() : ''
    } catch (parseErr) {
      console.error('[Prop Version Sync] Failed to parse AI response:', parseErr)
    }

    return NextResponse.json({
      success: true,
      suggestions,
      analysis,
      analyzedScenes: scenes.length,
    })
  } catch (error: any) {
    console.error('[Prop Version Sync] Error:', error)
    return NextResponse.json(
      { error: error?.message || 'Failed to check prop state changes' },
      { status: 500 }
    )
  }
}
