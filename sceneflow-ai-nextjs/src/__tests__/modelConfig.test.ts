import { describe, it, expect } from 'vitest'
import {
  DEFAULT_VEO_CLIP_DURATION,
  DEFAULT_VEO_SFX_QUALITY,
  getVeoCostEstimate,
  getVeoModel,
  getVertexApiBaseUrl,
  getVertexHostname,
  getVertexLocation,
  isOmniVideoModel,
  isOmniInteractionContinuationRef,
  resolveVideoModel,
  clampDurationForVeoPredictLongRunning,
  clampOmniDurationForMethod,
  MAX_OMNI_FTV_EXT_SECONDS,
  MAX_OMNI_VIDEO_CLIP_SECONDS,
  MAX_VEO_VIDEO_CLIP_SECONDS,
  OMNI_CLIP_DURATION_OPTIONS,
  OMNI_FTV_DURATION_OPTIONS,
  VEO_CLIP_DURATION_OPTIONS,
  clampToVeoClipDuration,
  VEO_MODELS,
} from '@/lib/config/modelConfig'

describe('modelConfig Veo tiers', () => {
  it('resolves lite model id for SFX tier', () => {
    expect(getVeoModel('lite')).toBe('veo-3.1-lite-generate-001')
    expect(VEO_MODELS.lite).toBe('veo-3.1-lite-generate-001')
  })

  it('routes fast and premium tiers to Veo 3.1 production models and Omni to Gemini Omni 1.2 Flash', () => {
    expect(getVeoModel('fast')).toBe('veo-3.1-fast-generate-001')
    expect(getVeoModel('premium')).toBe('veo-3.1-generate-001')
    expect(getVeoModel('standard')).toBe('veo-3.1-generate-001')
    expect(VEO_MODELS.omni).toBe('gemini-omni-1.2-flash')
  })

  it('defaults Veo predictLongRunning duration to 8s and allows Omni up to 15s (10s FTV/EXT cap)', () => {
    expect(DEFAULT_VEO_CLIP_DURATION).toBe(8)
    expect(MAX_OMNI_FTV_EXT_SECONDS).toBe(10)
    expect(MAX_OMNI_VIDEO_CLIP_SECONDS).toBe(15)
    expect(MAX_VEO_VIDEO_CLIP_SECONDS).toBe(15)
    expect(OMNI_CLIP_DURATION_OPTIONS).toEqual([4, 6, 8, 10, 12, 15])
    expect(OMNI_FTV_DURATION_OPTIONS).toEqual([4, 6, 8, 10])
    expect(VEO_CLIP_DURATION_OPTIONS).toEqual([4, 6, 8, 10, 12, 15])
  })

  it('resolveVideoModel routes Omni for explicit 10s+ or EXT interaction refs', () => {
    expect(resolveVideoModel('fast', { durationSeconds: 10 })).toBe(VEO_MODELS.omni)
    expect(resolveVideoModel('fast', { durationSeconds: 15 })).toBe(VEO_MODELS.omni)
    expect(resolveVideoModel('fast', { sourceVideo: 'interaction:v1_abc123' })).toBe(VEO_MODELS.omni)
    expect(resolveVideoModel('fast', { sourceVideo: 'v1_abc123' })).toBe(VEO_MODELS.omni)
    expect(resolveVideoModel('fast', { durationSeconds: 8 })).toBe(VEO_MODELS.fast)
    expect(resolveVideoModel('premium', { durationSeconds: 8 })).toBe(VEO_MODELS.premium)
  })

  it('resolveVideoModel preferOmni always returns Omni 1.2 Flash', () => {
    expect(resolveVideoModel('fast', { preferOmni: true, durationSeconds: 8 })).toBe(VEO_MODELS.omni)
    expect(resolveVideoModel('fast', { preferOmni: true, hasReferenceImages: true })).toBe(
      VEO_MODELS.omni
    )
  })

  it('resolveVideoModel routes reference-image requests to premium Veo', () => {
    expect(resolveVideoModel('fast', { hasReferenceImages: true })).toBe(VEO_MODELS.premium)
    expect(resolveVideoModel('premium', { hasReferenceImages: true })).toBe(VEO_MODELS.premium)
  })

  it('detects Omni interaction continuation refs', () => {
    expect(isOmniInteractionContinuationRef('interaction:v1_abc')).toBe(true)
    expect(isOmniInteractionContinuationRef('v1_abc')).toBe(true)
    expect(isOmniInteractionContinuationRef('projects/p/locations/global/interactions/abc')).toBe(true)
    expect(isOmniInteractionContinuationRef('gs://bucket/video.mp4')).toBe(false)
  })

  it('clamps duration for Veo predictLongRunning to 8s max', () => {
    expect(clampDurationForVeoPredictLongRunning(10)).toBe(8)
    expect(clampDurationForVeoPredictLongRunning(6)).toBe(6)
    expect(clampDurationForVeoPredictLongRunning(undefined)).toBe(8)
  })

  it('clamps numeric durations to valid clip lengths and enforces 10s FTV/EXT vs 15s REF/I2V/T2V caps', () => {
    expect(clampToVeoClipDuration(3)).toBe(4)
    expect(clampToVeoClipDuration(5)).toBe(4)
    expect(clampToVeoClipDuration(7)).toBe(6)
    expect(clampToVeoClipDuration(9)).toBe(8)
    expect(clampToVeoClipDuration(11)).toBe(10)
    expect(clampToVeoClipDuration(12)).toBe(12)
    expect(clampToVeoClipDuration(15)).toBe(15)
    expect(clampOmniDurationForMethod(15, 'REF')).toBe(15)
    expect(clampOmniDurationForMethod(15, 'I2V')).toBe(15)
    expect(clampOmniDurationForMethod(15, 'T2V')).toBe(15)
    expect(clampOmniDurationForMethod(15, 'FTV')).toBe(10)
    expect(clampOmniDurationForMethod(15, 'EXT')).toBe(10)
  })

  it('detects Omni video models', () => {
    expect(isOmniVideoModel('gemini-omni-1.2-flash')).toBe(true)
    expect(isOmniVideoModel('gemini-omni-1.1-flash-preview')).toBe(true)
    expect(isOmniVideoModel('veo-3.1-fast-generate-001')).toBe(false)
  })

  it('defaults SFX quality to lite', () => {
    expect(DEFAULT_VEO_SFX_QUALITY).toBe('lite')
  })

  it('estimates lower cost for lite vs fast', () => {
    expect(getVeoCostEstimate('lite', 8)).toBeLessThan(getVeoCostEstimate('fast', 8))
  })

  it('scales cost estimate with duration', () => {
    expect(getVeoCostEstimate('fast', 10)).toBeGreaterThan(getVeoCostEstimate('fast', 8))
  })

  it('routes Omni models to global Vertex location', () => {
    expect(getVertexLocation('gemini-omni-1.2-flash')).toBe('global')
    expect(getVertexLocation('gemini-omni-1.1-flash-preview')).toBe('global')
    expect(getVertexLocation('veo-3.1-fast-generate-001')).toBe('us-central1')
  })

  it('builds correct Vertex hostnames', () => {
    expect(getVertexHostname('global')).toBe('aiplatform.googleapis.com')
    expect(getVertexHostname('us-central1')).toBe('us-central1-aiplatform.googleapis.com')
  })

  it('builds Omni Interactions API base URL on global endpoint', () => {
    expect(getVertexApiBaseUrl('my-project', 'global', 'v1beta1')).toBe(
      'https://aiplatform.googleapis.com/v1beta1/projects/my-project/locations/global'
    )
  })
})

describe('modelConfig Gemini text defaults', () => {
  it('exports Gateway-verified flash and pro ids via the GA workhorse pin', async () => {
    const {
      GEMINI_PRODUCT_MODELS,
      getGeminiProductModel,
      getGeminiTextModel,
      normalizeGeminiTextModel,
      GEMINI_TEXT_MODELS,
      getAudienceResonanceModel,
      getScriptGenerationModel,
    } = await import('@/lib/config/modelConfig')
    expect(GEMINI_PRODUCT_MODELS.workhorse).toBe('gemini-3.8-flash')
    expect(getGeminiProductModel('blueprint')).toBe('gemini-3.8-flash')
    expect(getGeminiTextModel('flash')).toBe('gemini-3.8-flash')
    expect(getGeminiTextModel('pro')).toBe('gemini-3.1-pro-preview')
    expect(GEMINI_TEXT_MODELS['3-flash-lite']).toBe('gemini-3.5-flash-lite')
    expect(normalizeGeminiTextModel('gemini-3.0-flash')).toBe('gemini-3.8-flash')
    expect(getAudienceResonanceModel()).toBe('gemini-3.8-flash')
    expect(getScriptGenerationModel()).toBe('gemini-3.8-flash')
  })
})
