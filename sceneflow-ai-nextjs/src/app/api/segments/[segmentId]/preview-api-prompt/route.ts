import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import {
  buildSegmentEnhancedPrompt,
  type I2VPromptMode,
} from '@/lib/video/buildSegmentEnhancedPrompt'
import {
  normalizeReferenceImages,
  prioritizeAndCapOmniVideoReferences,
} from '@/lib/video/normalizeReferenceImages'
import type { VideoGenerationMethod } from '@/lib/vision/intelligentMethodSelection'

export const runtime = 'nodejs'

interface PreviewApiPromptRequest {
  prompt: string
  guidePrompt?: string
  generationMethod?: VideoGenerationMethod | 'T2V' | 'I2V' | 'FTV' | 'EXT' | 'REF' | 'AUTO'
  genType?: 'T2V' | 'I2V'
  referenceImages?:
    | Array<{
        url: string
        type?: 'style' | 'character'
        name?: string
        role?: string
        refRole?: string
        characterName?: string
        propName?: string
        locationName?: string
        promptToken?: string
        subjectOrdinal?: number
        wardrobeDescription?: string
        identityTraits?: string
        veoVoiceCue?: string
      }>
    | string[]
  startFrameUrl?: string
  endFrameUrl?: string
  segmentIndex?: number
  i2vPromptMode?: I2VPromptMode
  audioContext?: {
    hasNarration?: boolean
    narrationText?: string
    emotionalTone?: string
    dialogueBeat?: string
    suggestedAtmosphere?: string
    speakerVoiceCues?: Array<{ characterName: string; cue: string }>
  }
}

function resolvePreviewMethod(
  body: PreviewApiPromptRequest
): VideoGenerationMethod {
  let method = (body.generationMethod || body.genType || 'T2V') as VideoGenerationMethod
  if (method === 'FTV' && (!body.startFrameUrl?.trim() || !body.endFrameUrl?.trim())) {
    method = body.startFrameUrl?.trim() ? 'I2V' : 'T2V'
  }
  if (method === 'AUTO') method = 'T2V'
  return method
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ segmentId: string }> }
) {
  try {
    const session = await getServerSession(authOptions)
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    await params
    const body = (await req.json()) as PreviewApiPromptRequest

    if (!body.prompt?.trim()) {
      return NextResponse.json({ error: 'prompt is required' }, { status: 400 })
    }

    const method = resolvePreviewMethod(body)
    const rawRefObjects = Array.isArray(body.referenceImages)
      ? body.referenceImages.filter((r): r is Exclude<typeof r, string> => typeof r !== 'string')
      : []
    const voiceCueByUrl = new Map<string, string>()
    const harvestedVoiceCues: Array<{ characterName: string; cue: string }> = [
      ...(body.audioContext?.speakerVoiceCues ?? []),
    ]
    const seenVoiceNames = new Set(
      harvestedVoiceCues.map((entry) => entry.characterName.trim().toLowerCase())
    )
    for (const ref of rawRefObjects) {
      const cue = ref.veoVoiceCue?.trim()
      if (cue && ref.url) voiceCueByUrl.set(ref.url, cue)
      const name = (ref.characterName || ref.name || '').trim()
      if (cue && name && !seenVoiceNames.has(name.toLowerCase())) {
        seenVoiceNames.add(name.toLowerCase())
        harvestedVoiceCues.push({ characterName: name, cue })
      }
    }

    const referenceImages = prioritizeAndCapOmniVideoReferences(
      normalizeReferenceImages(body.referenceImages)
    )?.map((ref) => ({
      url: ref.url,
      type: (ref.type === 'character' ? 'character' : 'style') as 'style' | 'character',
      name: ref.name,
      role: ref.role,
      refRole: ref.refRole,
      characterName: ref.characterName,
      propName: ref.propName,
      locationName: ref.locationName,
      promptToken: ref.promptToken,
      subjectOrdinal: ref.subjectOrdinal,
      wardrobeDescription: ref.wardrobeDescription,
      identityTraits: ref.identityTraits,
      veoVoiceCue: voiceCueByUrl.get(ref.url),
    }))

    const effectiveAudioContext =
      body.audioContext || harvestedVoiceCues.length > 0
        ? {
            ...(body.audioContext ?? {}),
            ...(harvestedVoiceCues.length > 0 ? { speakerVoiceCues: harvestedVoiceCues } : {}),
          }
        : undefined

    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt: body.prompt,
      guidePrompt: body.guidePrompt,
      method,
      referenceImages: method === 'FTV' || method === 'I2V' ? undefined : referenceImages,
      segmentIndex: body.segmentIndex ?? 0,
      hasEndFrame: Boolean(method === 'FTV' && body.endFrameUrl?.trim()),
      i2vPromptMode: body.i2vPromptMode,
      audioContext: effectiveAudioContext,
    })

    return NextResponse.json({ apiPrompt: enhancedPrompt })
  } catch (error) {
    console.error('[Preview API Prompt] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to preview API prompt' },
      { status: 500 }
    )
  }
}
