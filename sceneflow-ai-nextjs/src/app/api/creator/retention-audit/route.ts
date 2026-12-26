import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateText } from '@/lib/vertexai/gemini'
import { englishForModel, resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { analyzeSceneRetentionPacing } from '@/lib/creator/retentionPacingEngine'
import type { SceneSegment } from '@/components/vision/scene-production/types'

export const runtime = 'nodejs'
export const maxDuration = 60

interface RetentionAuditBody {
  projectId?: string
  sceneId?: string
  segments: SceneSegment[]
  creatorGoal?: string
  maxStaticSeconds?: number
  language?: string
}

/**
 * POST /api/creator/retention-audit
 *
 * Pillar 3 (Auto Visual-Pacing & Pattern-Interrupt Director):
 * Combines deterministic shot-cadence detection with Gemini editorial retention
 * coaching to pinpoint exact B-roll cutaways, zero-credit FFmpeg 112% punch-ins,
 * Multi-Cam Virtual Studio angle switches, and crisp motion-graphic callouts.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as RetentionAuditBody
    const {
      projectId,
      segments = [],
      creatorGoal = '',
      maxStaticSeconds = 6.5,
      language = 'en',
    } = body

    if (!Array.isArray(segments) || segments.length === 0) {
      return NextResponse.json({ error: 'segments array is required' }, { status: 400 })
    }

    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      explicit: language,
      projectId,
      userIdOrEmail: userId,
    })

    const baseAudit = analyzeSceneRetentionPacing(segments, maxStaticSeconds)
    const cleanGoal = creatorGoal.trim()
      ? await englishForModel(creatorGoal.trim(), storyLocale, properNouns)
      : 'Maximize YouTube/podcast viewer retention with tasteful documentary pacing (zero hyperactive clutter).'

    const beatDigest = segments.slice(0, 24).map((seg, idx) => {
      const spoken = (seg.dialogueLines ?? []).map((l) => l.line).join(' ')
      const act = baseAudit.actions[idx]
      return {
        shotNumber: idx + 1,
        segmentId: seg.segmentId,
        durationSec: act?.durationSec ?? 8,
        isTalkingHead: act?.isTalkingHead ?? true,
        spoken: spoken.slice(0, 220),
        visual: (seg.action || seg.generatedPrompt || '').slice(0, 140),
      }
    })

    let aiSuggestions: Array<{
      segmentId: string
      graphicCalloutText?: string
      brollSuggestion?: string
      editorialNote?: string
    }> = []

    try {
      const llm = await generateText(
        [
          'You are an Emmy-winning YouTube & Documentary Retention Editor.',
          `Goal: ${cleanGoal}`,
          `Output concise editorial callouts & B-roll cutaway ideas for flagged talking-head shots in language "${language || storyLocale || 'en'}".`,
          'Beats JSON:',
          JSON.stringify(beatDigest),
          'Return STRICT JSON: { "enhancements": [{ "segmentId": "seg_...", "graphicCalloutText": "SHORT 2-5 WORD STAT/PHRASE", "brollSuggestion": "Specific visual cutaway idea", "editorialNote": "Why this lifts retention" }] }',
        ].join('\n\n'),
        {
          temperature: 0.35,
          maxOutputTokens: 1400,
          responseMimeType: 'application/json',
        }
      )
      const cleaned = llm.text.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
      const parsed = JSON.parse(cleaned) as { enhancements?: typeof aiSuggestions }
      if (Array.isArray(parsed.enhancements)) {
        aiSuggestions = parsed.enhancements
      }
    } catch {
      // Deterministic audit remains rock-solid even if LLM enrichment skips
    }

    const byId = new Map(aiSuggestions.map((e) => [e.segmentId, e]))
    const mergedActions = baseAudit.actions.map((act) => {
      const ai = byId.get(act.segmentId)
      if (!ai) return act
      return {
        ...act,
        graphicCalloutText: ai.graphicCalloutText?.trim() || act.graphicCalloutText,
        brollSuggestion: ai.brollSuggestion?.trim() || act.brollSuggestion,
        reason: ai.editorialNote?.trim() || act.reason,
      }
    })

    return NextResponse.json({
      success: true,
      audit: {
        ...baseAudit,
        actions: mergedActions,
      },
    })
  } catch (error) {
    console.error('[Creator Retention Audit] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Retention audit failed' },
      { status: 500 }
    )
  }
}
