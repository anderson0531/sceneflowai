import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import {
  extractExpectedDialogueFromPrompt,
  inspectDraftClipWithGemini,
} from '@/lib/video/draftClipQaService'

export const runtime = 'nodejs'
export const maxDuration = 60

interface DraftQaRequest {
  videoUrl?: string
  gcsVideoUri?: string
  targetDialogue?: string
  prompt?: string
  expectedStudioDescription?: string
  spokenDurationSeconds?: number
  clipDurationSeconds?: number
  resolution?: '360p' | '720p' | '1080p' | '4k' | '4K'
  attemptIndex?: number
  maxAutoRetries?: number
}

/**
 * POST /api/segments/[segmentId]/draft-qa
 *
 * Phase 2A — Automated 720p Draft ASR + VLM Continuity QA Gate:
 * Evaluates a generated 720p draft clip for repeated-word stutters (T7), clipped endings (T6),
 * unwanted music bleed, studio backdrop drift (T4), and bright-wall contrast seams (T2)
 * before committing credits to stateful 1080p/4K upscale.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ segmentId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const { segmentId } = await params
    const body = (await req.json().catch(() => ({}))) as DraftQaRequest
    const videoUrl = body.videoUrl?.trim()
    const gcsVideoUri = body.gcsVideoUri?.trim()

    if (!videoUrl && !gcsVideoUri) {
      return NextResponse.json(
        { success: false, error: 'Either videoUrl or gcsVideoUri is required' },
        { status: 400 }
      )
    }

    const targetDialogue =
      body.targetDialogue?.trim() || extractExpectedDialogueFromPrompt(body.prompt || '')

    const qa = await inspectDraftClipWithGemini({
      videoUrl,
      gcsVideoUri,
      targetDialogue,
      expectedStudioDescription: body.expectedStudioDescription,
      spokenDurationSeconds: body.spokenDurationSeconds,
      clipDurationSeconds: body.clipDurationSeconds,
      resolution: body.resolution ?? '720p',
      attemptIndex: typeof body.attemptIndex === 'number' ? body.attemptIndex : 0,
      maxAutoRetries: typeof body.maxAutoRetries === 'number' ? body.maxAutoRetries : 1,
    })

    return NextResponse.json({
      success: true,
      segmentId,
      qa,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to run draft clip QA'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
