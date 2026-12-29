import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { generateWithVision, type VisionPart } from '@/lib/vertexai/gemini'
import { getGeminiTextModel } from '@/lib/config/modelConfig'
import {
  isPunchInSafeForLayout,
  isValidUploadedClipLayout,
  resolvePortraitReframeForUploadedLayout,
  type UploadedClipLayout,
} from '@/lib/creator/uploadedClipLayout'

export const runtime = 'nodejs'
export const maxDuration = 30

interface DetectClipLayoutRequest {
  /** HTTPS image URL (e.g. thumbnail or extracted keyframe) */
  frameImageUrl?: string
  /** Optional base64 image (raw or `data:image/...;base64,...`) extracted client-side from video */
  frameBase64?: string
  mimeType?: string
}

const DETECT_LAYOUT_SCHEMA: Record<string, unknown> = {
  type: 'OBJECT',
  properties: {
    layout: {
      type: 'STRING',
      enum: [
        'single_host',
        'split_side_by_side',
        'screen_with_pip_br',
        'screen_with_pip_bl',
        'screen_with_pip_tr',
        'screen_with_pip_tl',
      ],
      description:
        'Visual layout of the podcast/creator video frame: single full-frame camera, 50/50 left-right split-screen, or screen share with host picture-in-picture bubble in a corner.',
    },
    confidence: {
      type: 'NUMBER',
      description: 'Classification confidence between 0 and 1.',
    },
    notes: {
      type: 'STRING',
      description: 'Concise one-sentence description of the detected framing.',
    },
  },
  required: ['layout', 'confidence'],
}

/**
 * POST /api/creator/clips/detect-layout
 *
 * Phase 2C — Layout-Aware Upload Classifier:
 * Inspects a single frame of an uploaded live/OBS/StreamYard/Loom video using `gemini-3.8-flash`
 * to auto-detect 50/50 split-screen or corner PiP host bubbles so 9:16 Shorts stacking
 * (`split_lr_stack` / `pip_<corner>_stack`) and retention punch-in guards activate automatically.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json().catch(() => ({}))) as DetectClipLayoutRequest
    let base64Data = ''
    let mimeType = (body.mimeType || 'image/jpeg').trim()

    if (body.frameBase64?.trim()) {
      const raw = body.frameBase64.trim()
      const dataUrlMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(raw)
      if (dataUrlMatch) {
        mimeType = dataUrlMatch[1]
        base64Data = dataUrlMatch[2]
      } else {
        base64Data = raw
      }
    } else if (body.frameImageUrl?.trim()) {
      const res = await fetch(body.frameImageUrl.trim(), {
        signal: AbortSignal.timeout(15_000),
      })
      if (!res.ok) {
        return NextResponse.json(
          { success: false, error: `Failed to fetch preview frame (HTTP ${res.status})` },
          { status: 400 }
        )
      }
      mimeType = res.headers.get('content-type')?.split(';')[0]?.trim() || 'image/jpeg'
      const arr = await res.arrayBuffer()
      base64Data = Buffer.from(arr).toString('base64')
    } else {
      return NextResponse.json(
        { success: false, error: 'Either frameImageUrl or frameBase64 is required' },
        { status: 400 }
      )
    }

    const imagePart: VisionPart = {
      inlineData: {
        mimeType,
        data: base64Data,
      },
    }

    const prompt = [
      'Classify the visual framing layout of this uploaded creator/podcast video frame:',
      '- single_host: One full-frame camera angle (solo host or standard two-shot in one room).',
      '- split_side_by_side: Two distinct vertical panes side-by-side (50/50 split-screen like StreamYard or Riverside, or screen + host side-by-side).',
      '- screen_with_pip_br: Main screen share / presentation / video with a small host camera Picture-in-Picture box or circle in the BOTTOM-RIGHT corner.',
      '- screen_with_pip_bl: Screen share with host PiP in the BOTTOM-LEFT corner.',
      '- screen_with_pip_tr: Screen share with host PiP in the TOP-RIGHT corner.',
      '- screen_with_pip_tl: Screen share with host PiP in the TOP-LEFT corner.',
      'Return strict JSON.',
    ].join('\n')

    const model = getGeminiTextModel('flash')
    const visionRes = await generateWithVision([imagePart, { text: prompt }], {
      model,
      temperature: 0,
      maxOutputTokens: 256,
      responseMimeType: 'application/json',
      responseSchema: DETECT_LAYOUT_SCHEMA,
      mediaResolution: 'MEDIA_RESOLUTION_LOW',
      timeoutMs: 20_000,
    })

    const parsed = JSON.parse(visionRes.text || '{}') as {
      layout?: unknown
      confidence?: unknown
      notes?: unknown
    }
    const layout: UploadedClipLayout = isValidUploadedClipLayout(parsed.layout)
      ? parsed.layout
      : 'single_host'
    const confidence =
      typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
        ? Math.max(0, Math.min(1, Math.round(parsed.confidence * 100) / 100))
        : 0.7

    return NextResponse.json({
      success: true,
      layout,
      confidence,
      recommendedShortsReframe: resolvePortraitReframeForUploadedLayout(layout),
      punchInSafe: isPunchInSafeForLayout(layout),
      notes: typeof parsed.notes === 'string' ? parsed.notes : undefined,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to detect clip layout'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
