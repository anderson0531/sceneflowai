import { afterEach, describe, expect, it } from 'vitest'
import {
  buildOmniInteractionInput,
  isOmniAudioReferenceEnabled,
} from '@/lib/gemini/omniVideoInteractions'
import {
  MAX_OMNI_VIDEO_REFERENCE_IMAGES,
  MAX_VERTEX_GEMINI_REFERENCE_IMAGES,
} from '@/lib/vision/referenceLimits'

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII='

describe('Omni 1.2 Flash 10-Ref Capacity & Allowlist-Ready Audio Reference Adapter', () => {
  const prevEnv = process.env.OMNI_AUDIO_REFERENCE_ENABLED

  afterEach(() => {
    if (prevEnv === undefined) {
      delete process.env.OMNI_AUDIO_REFERENCE_ENABLED
    } else {
      process.env.OMNI_AUDIO_REFERENCE_ENABLED = prevEnv
    }
  })

  it('unlocks 10 reference images on Omni 1.2 Flash while preserving 8 on Nano Banana stills', async () => {
    expect(MAX_VERTEX_GEMINI_REFERENCE_IMAGES).toBe(8)
    expect(MAX_OMNI_VIDEO_REFERENCE_IMAGES).toBe(10)

    const refs = Array.from({ length: 12 }, (_, idx) => ({
      base64Image: TINY_PNG_BASE64,
      label: `Ref ${idx + 1}`,
    }))

    const input = await buildOmniInteractionInput('Scene with full continuity refs', {
      referenceImages: refs,
    })

    expect(Array.isArray(input)).toBe(true)
    const imageParts = (input as Array<{ type: string }>).filter((p) => p.type === 'image')
    expect(imageParts).toHaveLength(10)
  })

  it('omits audio reference parts on GA projects when OMNI_AUDIO_REFERENCE_ENABLED is off', async () => {
    delete process.env.OMNI_AUDIO_REFERENCE_ENABLED
    expect(isOmniAudioReferenceEnabled()).toBe(false)

    const input = await buildOmniInteractionInput('Host welcomes listeners', {
      referenceImages: [{ base64Image: TINY_PNG_BASE64, label: 'person [1]' }],
      audioReference: {
        url: 'gs://sceneflow-assets/voice-ref.wav',
        mimeType: 'audio/wav',
        label: 'Verified Cast Avatar voice reference',
      },
    })

    const audioParts = (input as Array<{ type: string }>).filter((p) => p.type === 'audio')
    expect(audioParts).toHaveLength(0)
  })

  it('attaches audio reference part when OMNI_AUDIO_REFERENCE_ENABLED=true and strips cleanly when omitAudioReference=true', async () => {
    process.env.OMNI_AUDIO_REFERENCE_ENABLED = 'true'
    expect(isOmniAudioReferenceEnabled()).toBe(true)

    const withAudio = await buildOmniInteractionInput('Host welcomes listeners', {
      referenceImages: [{ base64Image: TINY_PNG_BASE64, label: 'person [1]' }],
      audioReference: {
        url: 'gs://sceneflow-assets/voice-ref.wav',
        mimeType: 'audio/wav',
        label: 'Verified Cast Avatar voice reference',
      },
      negativePrompt: 'no subtitles, no background music',
    })

    const parts = withAudio as Array<{ type: string; uri?: string; mime_type?: string; text?: string }>
    const audioParts = parts.filter((p) => p.type === 'audio')
    expect(audioParts).toHaveLength(1)
    expect(audioParts[0]).toEqual({
      type: 'audio',
      uri: 'gs://sceneflow-assets/voice-ref.wav',
      mime_type: 'audio/wav',
    })

    const finalText = parts[parts.length - 1]?.text || ''
    expect(finalText).toContain('no subtitles')
    expect(finalText).toContain('no background music')

    // Automatic strip-on-400 fallback
    const stripped = await buildOmniInteractionInput('Host welcomes listeners', {
      referenceImages: [{ base64Image: TINY_PNG_BASE64, label: 'person [1]' }],
      audioReference: {
        url: 'gs://sceneflow-assets/voice-ref.wav',
        mimeType: 'audio/wav',
      },
      omitAudioReference: true,
    })
    const strippedAudio = (stripped as Array<{ type: string }>).filter((p) => p.type === 'audio')
    expect(strippedAudio).toHaveLength(0)
  })
})
