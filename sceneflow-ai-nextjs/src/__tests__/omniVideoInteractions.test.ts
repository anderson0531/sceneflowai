import { describe, expect, it } from 'vitest'
import {
  appendNegativePrompt,
  assertOmniReferenceImagesAttached,
  buildOmniInteractionRequestBody,
  compressVideoConditioningImageBuffer,
  countOmniReferenceImageParts,
  VIDEO_CONDITIONING_IMAGE_COMPRESS_THRESHOLD_BYTES,
  compactOmniNegativePrompt,
  extractVideoFromOmniInteraction,
  formatOmniDuration,
  formatOmniInteractionErrorMessage,
  isOmniInteractionOperation,
  mapOmniInteractionStatus,
  normalizeOmniInteractionBuildOptions,
  normalizeOmniInteractionId,
  redactOmniPayloadForLog,
  resolveOmniPreviousInteractionId,
} from '@/lib/gemini/omniVideoInteractions'
import { formatVeoRaiDetailsFromPayload } from '@/lib/vertexai/safety'

describe('omniVideoInteractions helpers', () => {
  it('formats duration as Omni response_format string', () => {
    expect(formatOmniDuration(15)).toBe('15s')
    expect(formatOmniDuration(10)).toBe('10s')
    expect(formatOmniDuration(8)).toBe('8s')
  })

  it('detects interaction operation names', () => {
    expect(isOmniInteractionOperation('interaction:v1_abc123')).toBe(true)
    expect(isOmniInteractionOperation('v1_abc123')).toBe(true)
    expect(isOmniInteractionOperation('projects/p/locations/us/interactions/v1_abc')).toBe(true)
    expect(isOmniInteractionOperation('projects/p/locations/us/publishers/google/models/veo/operations/op')).toBe(false)
  })

  it('normalizes interaction id prefix', () => {
    expect(normalizeOmniInteractionId('interaction:v1_test')).toBe('v1_test')
    expect(normalizeOmniInteractionId('v1_test')).toBe('v1_test')
  })

  it('resolves previous interaction id from veoVideoRef formats', () => {
    expect(resolveOmniPreviousInteractionId('interaction:v1_prev')).toBe('v1_prev')
    expect(resolveOmniPreviousInteractionId('v1_prev')).toBe('v1_prev')
    expect(resolveOmniPreviousInteractionId('files/abc123')).toBeUndefined()
  })

  it('maps interaction status values', () => {
    expect(mapOmniInteractionStatus('completed')).toBe('COMPLETED')
    expect(mapOmniInteractionStatus('in_progress')).toBe('PROCESSING')
    expect(mapOmniInteractionStatus('failed')).toBe('FAILED')
  })

  it('redacts large base64 blobs in interaction payloads for logging', () => {
    const redacted = redactOmniPayloadForLog({
      id: 'video-1',
      status: 'failed',
      error: { message: 'quota exceeded' },
      steps: [
        {
          type: 'user_input',
          content: [{ type: 'image', mime_type: 'image/png', data: 'A'.repeat(200) }],
        },
      ],
    }) as Record<string, unknown>

    const steps = redacted.steps as Array<Record<string, unknown>>
    const content = (steps[0].content as Array<Record<string, unknown>>)[0]
    expect(content.data).toBe('[data omitted: 200 chars]')
    expect(redacted.error).toEqual({ message: 'quota exceeded' })
  })

  it('formats error messages from interaction payload signals', () => {
    const msg = formatOmniInteractionErrorMessage({
      status: 'failed',
      error: { message: 'RESOURCE_EXHAUSTED: fixed quota not allocated' },
    })
    expect(msg).toContain('RESOURCE_EXHAUSTED')
    expect(msg).toContain('fixed-quota allocation')
  })

  it('extracts plural errors[] from failed Omni interactions without dumping steps JSON', () => {
    const payload = {
      id: 'ChBhMDY1N2NhZDUwNTJlOGZmEAgaAjAzKgRtYWlu',
      status: 'failed',
      steps: [
        { type: 'user_input', content: [{ type: 'text', text: 'Use the images above.' }] },
      ],
      errors: [
        {
          message:
            'Request blocked for an unspecified policy reason. Please modify your input and retry.',
          code: 'content_blocked',
        },
      ],
      object: 'interaction',
      model: 'gemini-omni-1.2-flash',
    }
    const msg = formatOmniInteractionErrorMessage(
      payload,
      'Omni video generation failed',
      formatVeoRaiDetailsFromPayload
    )
    expect(msg).toContain('[content_blocked]')
    expect(msg).toContain('Request blocked for an unspecified policy reason.')
    expect(msg).toContain('Interaction block (content_blocked)')
    expect(msg).not.toContain('"steps"')
  })

  it('preserves FTV lastFrame for Omni 1.2 Flash interpolation and strips EXT without valid previous id', () => {
    const normalized = normalizeOmniInteractionBuildOptions(
      {
        startFrame: 'https://example.com/start.png',
        lastFrame: 'https://example.com/end.png',
        previousInteractionId: 'v1_old',
      },
      { isFTV: true, isEXT: true, hasValidPreviousInteraction: false }
    )
    expect(normalized.lastFrame).toBe('https://example.com/end.png')
    expect(normalized.previousInteractionId).toBeUndefined()
    expect(normalized.startFrame).toBe('https://example.com/start.png')
  })

  it('builds FTV (start + end frame interpolation) body at 1080p with contiguous [startImage, endImage, text] layout and opening→closing anchor', async () => {
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-1.2-flash',
      'Smooth camera dolly from start keyframe to end keyframe.',
      {
        aspectRatio: '16:9',
        durationSeconds: 10,
        resolution: '1080p',
        startFrame: 'c3RhcnRmcmFtZQ==',
        lastFrame: 'ZW5kZnJhbWU=',
      }
    )

    expect(Array.isArray(body.input)).toBe(true)
    const parts = body.input as Array<{ type: string; text?: string; data?: string }>
    // Pure 2-frame Bookend FTV passes [startImage, endImage, textPrompt] contiguously (no interleaved captions between frames)
    expect(parts).toHaveLength(3)
    expect(parts[0].type).toBe('image')
    expect(parts[0].data).toBe('c3RhcnRmcmFtZQ==')
    expect(parts[1].type).toBe('image')
    expect(parts[1].data).toBe('ZW5kZnJhbWU=')
    expect(parts[2].type).toBe('text')
    expect(parts[2].text).toContain('First-and-last-frame interpolation')
    expect(parts[2].text).toContain('first attached image is the exact opening frame')
    expect(parts[2].text).toContain('second attached image is the exact closing frame')
    expect(parts[2].text).toContain('Smooth camera dolly from start keyframe to end keyframe.')
    expect(body.generation_config).toEqual({
      video_config: { task: 'image_to_video' },
    })
    expect(body.response_format).toEqual({
      type: 'video',
      aspect_ratio: '16:9',
      delivery: 'inline',
      duration: '10s',
      resolution: '1080p',
    })
  })

  it('builds Interactions API body with duration and resolution', async () => {
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-1.2-flash',
      'A cinematic sunset over the ocean.',
      {
        aspectRatio: '16:9',
        durationSeconds: 10,
        resolution: '1080p',
        frameRate: 24,
        thinkingLevel: 'low',
        omniMultiShot: true,
      }
    )

    expect(body.model).toBe('gemini-omni-1.2-flash')
    expect(body.background).toBe(true)
    expect(body.input).toContain('A cinematic sunset over the ocean.')
    expect(body.input).toContain('Cinematic multi-shot sequence')
    expect(body.generation_config).toEqual({
      video_config: { task: 'text_to_video' },
    })
    expect(JSON.stringify(body)).not.toContain('frame_rate')
    expect(JSON.stringify(body)).not.toContain('thinking_level')
    expect(JSON.stringify(body)).not.toContain('multi_shot')
    expect(body.response_format).toEqual({
      type: 'video',
      aspect_ratio: '16:9',
      delivery: 'inline',
      duration: '10s',
      resolution: '1080p',
    })
  })

  it('omits delivery when omitDelivery is set', async () => {
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-1.2-flash',
      'A cinematic sunset over the ocean.',
      { omitDelivery: true }
    )
    const format = body.response_format as Record<string, unknown>
    expect(format.delivery).toBeUndefined()
  })

  it('includes labeled reference text parts in multimodal input', async () => {
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-flash-preview',
      'Scene action prompt.',
      {
        aspectRatio: '16:9',
        durationSeconds: 10,
        referenceImages: Array.from({ length: 4 }, (_, i) => ({
          base64Image: Buffer.from(`fake-image-${i}`).toString('base64'),
          label: `Identity reference: Character ${i}`,
        })),
        referencePromptPreamble: 'Use these references:',
      }
    )

    expect(Array.isArray(body.input)).toBe(true)
    const parts = body.input as Array<{ type: string; text?: string }>
    expect(parts.some((p) => p.text === 'Use these references:')).toBe(true)
    expect(parts.filter((p) => p.type === 'text' && p.text?.includes('Identity reference')).length).toBe(4)
    expect(parts.filter((p) => p.type === 'image')).toHaveLength(4)
    expect(body.generation_config).toEqual({
      video_config: { task: 'reference_to_video' },
    })
    expect(countOmniReferenceImageParts(body.input)).toBe(4)
  })

  it('keeps reference_to_video when a start frame is sent with reference plates', async () => {
    const refs = Array.from({ length: 4 }, (_, i) => ({
      base64Image: Buffer.from(`fake-image-${i}`).toString('base64'),
      label: `Plate ${i}`,
    }))
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-flash-preview',
      'Scene action prompt.',
      {
        startFrame: 'c3RhcnRmcmFtZQ==',
        referenceImages: refs,
        requiredReferenceCount: 4,
      }
    )
    const parts = body.input as Array<{ type: string }>
    expect(parts.filter((p) => p.type === 'image')).toHaveLength(5)
    expect(countOmniReferenceImageParts(body.input, { startFrame: 'c3RhcnRmcmFtZQ==' })).toBe(4)
    expect(body.generation_config).toEqual({
      video_config: { task: 'reference_to_video' },
    })
    expect(assertOmniReferenceImagesAttached(body.input, {
      startFrame: 'c3RhcnRmcmFtZQ==',
      requiredReferenceCount: 4,
    })).toBe(4)
  })

  it('refuses a text-only body when reference plates were required', () => {
    expect(() =>
      assertOmniReferenceImagesAttached('Gideon rests beside a framed photograph.', {
        requiredReferenceCount: 4,
      })
    ).toThrow(/Refusing text-only generation/)
  })

  it('extracts base64 video from completed interaction steps', () => {
    const extracted = extractVideoFromOmniInteraction({
      id: 'v1_test123',
      status: 'completed',
      steps: [
        { type: 'user_input', content: [{ type: 'text', text: 'prompt' }] },
        {
          type: 'model_output',
          content: [{ type: 'video', mime_type: 'video/mp4', data: 'AAAA' }],
        },
      ],
    })

    expect(extracted?.videoUrl).toBe('data:video/mp4;base64,AAAA')
    expect(extracted?.veoVideoRef).toBe('interaction:v1_test123')
    expect(extracted?.veoVideoRefExpiry).toBeTruthy()
  })

  it('extracts uri video from interaction response', () => {
    const extracted = extractVideoFromOmniInteraction({
      id: 'v1_uri_test',
      steps: [
        {
          type: 'model_output',
          content: [{
            type: 'video',
            mime_type: 'video/mp4',
            uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc:download?alt=media',
          }],
        },
      ],
    })

    expect(extracted?.videoUrl).toContain('files/abc')
    expect(extracted?.veoVideoRef).toBe('interaction:v1_uri_test')
  })

  it('includes safety_settings by default and omits person_generation from video_config', async () => {
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-flash-preview',
      'Scene action.',
      { personGeneration: 'allow_all' }
    )

    expect(body.safety_settings).toBeUndefined()
    const videoConfig = (body.generation_config as Record<string, unknown>)
      .video_config as Record<string, unknown>
    expect(videoConfig).toEqual({ task: 'text_to_video' })
    expect(videoConfig.person_generation).toBeUndefined()
  })

  it('includes safety_settings when OMNI_VIDEO_SAFETY_SETTINGS_ENABLED is true', async () => {
    const prev = process.env.OMNI_VIDEO_SAFETY_SETTINGS_ENABLED
    process.env.OMNI_VIDEO_SAFETY_SETTINGS_ENABLED = 'true'
    try {
      const body = await buildOmniInteractionRequestBody(
        'gemini-omni-flash-preview',
        'Scene action.'
      )
      expect(Array.isArray(body.safety_settings)).toBe(true)
      expect((body.safety_settings as unknown[]).length).toBeGreaterThan(0)
    } finally {
      if (prev === undefined) delete process.env.OMNI_VIDEO_SAFETY_SETTINGS_ENABLED
      else process.env.OMNI_VIDEO_SAFETY_SETTINGS_ENABLED = prev
    }
  })

  it('omits safety_settings when omitSafetySettings is true', async () => {
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-flash-preview',
      'Scene action.',
      { omitSafetySettings: true }
    )
    expect(body.safety_settings).toBeUndefined()
  })

  it('compactOmniNegativePrompt dedupes overlapping terms', () => {
    const compact = compactOmniNegativePrompt(
      'watermark, watermark, blurry, low quality, blurry, unnatural motion'
    )
    expect(compact.split(', ')).toEqual([
      'watermark',
      'blurry',
      'low quality',
      'unnatural motion',
    ])
  })

  it('appendNegativePrompt uses noun-list exclusion once without Do not include', async () => {
    const withNegative = appendNegativePrompt('Main prompt.', 'watermark, blurry')
    expect(withNegative).toContain('Negative prompt (exclude):')
    expect(withNegative).not.toContain('Do not include')
    expect(withNegative.match(/Negative prompt \(exclude\):/g)).toHaveLength(1)

    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-flash-preview',
      'Main prompt.',
      { negativePrompt: 'watermark, watermark, blurry' }
    )
    const input = body.input as string
    expect(input).toContain('Negative prompt (exclude): watermark, blurry')
    expect(input.match(/Negative prompt \(exclude\):/g)).toHaveLength(1)
    expect(input).not.toContain('Do not include')
  })

  it('omits embedded negative prompt for reference_to_video requests', async () => {
    const body = await buildOmniInteractionRequestBody(
      'gemini-omni-flash-preview',
      'Scene with references.',
      {
        negativePrompt: 'watermark, blurry, unnatural motion',
        referenceImages: [
          {
            base64Image: Buffer.from('fake-image').toString('base64'),
            label: 'Identity reference 1: Elara Vance',
          },
        ],
      }
    )

    const input = body.input
    const textParts = Array.isArray(input)
      ? (input as Array<{ type: string; text?: string }>)
          .filter((p) => p.type === 'text' && p.text)
          .map((p) => p.text!)
      : [input as string]
    const sceneText = textParts[textParts.length - 1]
    expect(sceneText).toBe('Scene with references.')
    expect(textParts.join('\n')).not.toContain('Negative prompt (exclude)')
  })

  it('leaves small images untouched and compresses oversized >350KB PNGs to JPEG', async () => {
    const small = Buffer.from('small-image-bytes')
    const unchanged = await compressVideoConditioningImageBuffer(small, 'image/png')
    expect(unchanged.compressed).toBe(false)
    expect(unchanged.mimeType).toBe('image/png')
    expect(unchanged.buffer).toBe(small)

    // Synthesize a high-entropy 1200x1200 PNG (>350KB uncompressed) with sharp
    const { default: sharp } = await import('sharp')
    const width = 900
    const height = 900
    const raw = Buffer.alloc(width * height * 3)
    let seed = 1337
    for (let i = 0; i < raw.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      raw[i] = (seed >>> 24) & 0xff
    }
    const largePng = await sharp(raw, { raw: { width, height, channels: 3 } })
      .png({ compressionLevel: 0 })
      .toBuffer()
    expect(largePng.length).toBeGreaterThan(VIDEO_CONDITIONING_IMAGE_COMPRESS_THRESHOLD_BYTES)

    const result = await compressVideoConditioningImageBuffer(largePng, 'image/png')
    expect(result.compressed).toBe(true)
    expect(result.mimeType).toBe('image/jpeg')
    expect(result.buffer.length).toBeLessThan(largePng.length / 2)
  })
})
