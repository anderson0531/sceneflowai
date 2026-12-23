import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  ALLOWED_OMNI_UPSCALE_PATHS,
  buildOmniInteractionRequestBody,
  extractVideoFromOmniInteraction,
  isOmniInteractionRefFresh,
  isValidOmniUpscaleTransition,
  OMNI_INTERACTION_TTL_HOURS,
} from '@/lib/gemini/omniVideoInteractions'
import {
  OMNI_MODEL_ID,
  operationForVideoUpscale,
  quoteGenerationCredits,
  quoteVideoUpscaleCredits,
} from '@/lib/credits/quoteGenerationCredits'
import {
  estimateVideoAgentCredits,
  parseVideoGenerationQuality,
  resolveVideoGeneration,
  VIDEO_PROVIDER_CAPABILITIES,
} from '@/lib/video/videoGenerationPolicy'

function readSource(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8')
}

describe('Omni 1.2 Flash — Upscale, Natural Language Edit, 360p Preview & SynthID', () => {
  describe('P0 #1: Standalone Draft -> Upscale pipeline', () => {
    it('enforces allowed Omni 1.2 upscale transitions (blocks direct 360p -> 4K)', () => {
      expect(ALLOWED_OMNI_UPSCALE_PATHS['360p']).toEqual(['720p', '1080p'])
      expect(ALLOWED_OMNI_UPSCALE_PATHS['720p']).toEqual(['1080p', '4k'])
      expect(ALLOWED_OMNI_UPSCALE_PATHS['1080p']).toEqual(['4k'])
      expect(ALLOWED_OMNI_UPSCALE_PATHS['4k']).toEqual([])

      expect(isValidOmniUpscaleTransition('360p', '720p')).toBe(true)
      expect(isValidOmniUpscaleTransition('360p', '1080p')).toBe(true)
      expect(isValidOmniUpscaleTransition('720p', '1080p')).toBe(true)
      expect(isValidOmniUpscaleTransition('720p', '4k')).toBe(true)
      expect(isValidOmniUpscaleTransition('1080p', '4K')).toBe(true)

      expect(isValidOmniUpscaleTransition('360p', '4k')).toBe(false)
      expect(isValidOmniUpscaleTransition('1080p', '720p')).toBe(false)
      expect(isValidOmniUpscaleTransition('4k', '4k')).toBe(false)
    })

    it('builds live-verified Vertex upscale payload (video-only input, no text, no aspect_ratio/duration, GCS URI delivery)', async () => {
      const body = await buildOmniInteractionRequestBody(OMNI_MODEL_ID, 'ignored text', {
        task: 'upscale',
        resolution: '1080p',
        sourceVideoUri: 'gs://sceneflow-render-jobs/omni-inputs/clip-1.mp4',
        delivery: 'uri',
        gcsOutputUri: 'gs://sceneflow-render-jobs/omni-outputs/proj-1/',
        aspectRatio: '16:9',
        durationSeconds: 15,
      })

      expect(body.model).toBe(OMNI_MODEL_ID)
      expect(body.input).toEqual([
        {
          type: 'video',
          uri: 'gs://sceneflow-render-jobs/omni-inputs/clip-1.mp4',
          mime_type: 'video/mp4',
        },
      ])
      expect(body.generation_config).toEqual({
        video_config: { task: 'upscale' },
      })
      expect(body.response_format).toEqual({
        type: 'video',
        resolution: '1080p',
        delivery: 'uri',
        gcs_uri: 'gs://sceneflow-render-jobs/omni-outputs/proj-1/',
      })
      const rf = body.response_format as Record<string, unknown>
      expect(rf.aspect_ratio).toBeUndefined()
      expect(rf.duration).toBeUndefined()
    })

    it('quotes upscale credits accurately and delivers 66% savings on 720p -> 1080p vs full regeneration', () => {
      expect(operationForVideoUpscale({ fromResolution: '720p', toResolution: '1080p' })).toBe(
        'omni_upscale_720p_to_1080p'
      )
      expect(operationForVideoUpscale({ fromResolution: '360p', toResolution: '720p' })).toBe(
        'omni_upscale_360p_to_720p'
      )
      expect(operationForVideoUpscale({ fromResolution: '360p', toResolution: '1080p' })).toBe(
        'omni_upscale_360p_to_1080p'
      )
      expect(operationForVideoUpscale({ fromResolution: '720p', toResolution: '4k' })).toBe(
        'omni_upscale_to_4k'
      )
      expect(operationForVideoUpscale({ fromResolution: '360p', toResolution: '4k' })).toBeNull()

      const upscale720To1080 = quoteVideoUpscaleCredits({
        fromResolution: '720p',
        toResolution: '1080p',
        durationSeconds: 15,
      })!
      const direct1080 = quoteGenerationCredits({
        kind: 'clip',
        provider: 'google_vertex',
        model: OMNI_MODEL_ID,
        resolution: '1080p',
        durationSeconds: 15,
      })
      const upscaleTo4k = quoteVideoUpscaleCredits({
        fromResolution: '720p',
        toResolution: '4k',
        durationSeconds: 15,
      })!
      const direct4k = quoteGenerationCredits({
        kind: 'clip',
        provider: 'google_vertex',
        model: OMNI_MODEL_ID,
        resolution: '4k',
        durationSeconds: 15,
      })

      expect(upscale720To1080.credits).toBe(105)
      expect(direct1080.credits).toBe(312)
      expect(upscale720To1080.credits).toBeLessThan(direct1080.credits * 0.4)

      expect(upscaleTo4k.credits).toBe(417)
      expect(direct4k.credits).toBe(627)
      expect(upscaleTo4k.credits).toBeLessThan(direct4k.credits)
    })
  })

  describe('P0 #2: Natural Language Video Edit (stateful & stateless)', () => {
    it('omits generation_config.video_config.task and aspect_ratio on stateful previous_interaction_id edits', async () => {
      const body = await buildOmniInteractionRequestBody(
        OMNI_MODEL_ID,
        'Change the wooden desk to dark slate stone while keeping the camera identical.',
        {
          previousInteractionId: 'interaction:v1_prev_handle',
          resolution: '720p',
          delivery: 'uri',
          gcsOutputUri: 'gs://sceneflow-render-jobs/omni-outputs/proj-1/',
          omitAspectRatio: true,
        }
      )

      expect(body.previous_interaction_id).toBe('v1_prev_handle')
      expect(body.generation_config).toBeUndefined()
      expect(body.input).toBe(
        'Change the wooden desk to dark slate stone while keeping the camera identical.'
      )
      expect(body.response_format).toEqual({
        type: 'video',
        delivery: 'uri',
        gcs_uri: 'gs://sceneflow-render-jobs/omni-outputs/proj-1/',
        resolution: '720p',
      })
    })

    it('builds stateless task=edit payload with GCS video input, optional reference plates, and no aspect_ratio', async () => {
      const body = await buildOmniInteractionRequestBody(
        OMNI_MODEL_ID,
        'Swap the lamp with the brass lantern from the reference plate.',
        {
          task: 'edit',
          sourceVideoUri: 'gs://sceneflow-render-jobs/omni-inputs/take-2.mp4',
          referenceImages: [
            {
              base64Image: Buffer.from('lantern-img').toString('base64'),
              label: 'Prop reference: Brass lantern',
            },
          ],
          resolution: '1080p',
          delivery: 'uri',
          gcsOutputUri: 'gs://sceneflow-render-jobs/omni-outputs/proj-1/',
        }
      )

      expect(body.generation_config).toEqual({
        video_config: { task: 'edit' },
      })
      expect(Array.isArray(body.input)).toBe(true)
      const parts = body.input as Array<{ type: string; uri?: string; text?: string }>
      expect(parts[0]).toEqual({
        type: 'video',
        uri: 'gs://sceneflow-render-jobs/omni-inputs/take-2.mp4',
        mime_type: 'video/mp4',
      })
      expect(parts.some((p) => p.type === 'image')).toBe(true)
      expect(parts[parts.length - 1]?.text).toContain('Swap the lamp')
      const rf = body.response_format as Record<string, unknown>
      expect(rf.aspect_ratio).toBeUndefined()
      expect(rf.resolution).toBe('1080p')
    })

    it('tracks 7-day (168h) interaction TTL and validates fresh vs expired handles', () => {
      expect(OMNI_INTERACTION_TTL_HOURS).toBe(168)
      const now = Date.now()
      const extracted = extractVideoFromOmniInteraction({
        id: 'ChBkMTllZTIxMWIxZDM5NWEwEAgaAmJlKgRtYWlu',
        steps: [
          {
            type: 'model_output',
            content: [
              {
                type: 'video',
                mime_type: 'video/mp4',
                uri: 'gs://sceneflow-render-jobs/omni-outputs/test.mp4',
              },
            ],
          },
        ],
      })
      expect(extracted?.veoVideoRef).toBe('interaction:ChBkMTllZTIxMWIxZDM5NWEwEAgaAmJlKgRtYWlu')
      const expMs = Date.parse(extracted!.veoVideoRefExpiry!)
      expect(expMs - now).toBeGreaterThan(167 * 60 * 60 * 1000)

      expect(isOmniInteractionRefFresh(extracted!.veoVideoRef, extracted!.veoVideoRefExpiry)).toBe(true)
      expect(
        isOmniInteractionRefFresh(
          'interaction:v1_expired',
          new Date(Date.now() - 60_000).toISOString()
        )
      ).toBe(false)
      expect(isOmniInteractionRefFresh('files/legacy_veo_ref')).toBe(false)
    })
  })

  describe('P1 & P2: 8 Reference Plates, 360p Preview Tier & SynthID Provenance', () => {
    it('supports all 8 reference images in reference_to_video requests', async () => {
      const refs = Array.from({ length: 8 }, (_, idx) => ({
        base64Image: Buffer.from(`ref-${idx}`).toString('base64'),
        label: `Reference plate ${idx + 1}`,
      }))
      const body = await buildOmniInteractionRequestBody(OMNI_MODEL_ID, 'Tabletop ensemble shot.', {
        referenceImages: refs,
        resolution: '720p',
        durationSeconds: 15,
      })
      const parts = body.input as Array<{ type: string }>
      expect(parts.filter((p) => p.type === 'image')).toHaveLength(8)
      expect(body.generation_config).toEqual({
        video_config: { task: 'reference_to_video' },
      })
      expect(VIDEO_PROVIDER_CAPABILITIES.vertex.maxReferenceImages).toBe(8)
    })

    it('supports 360p ultra-fast preview tier in videoGenerationPolicy without breaking Draft/Final', () => {
      expect(parseVideoGenerationQuality('preview')).toBe('preview')
      expect(VIDEO_PROVIDER_CAPABILITIES.vertex.supportedResolutions).toContain('360p')

      const stdPreview = resolveVideoGeneration({ quality: 'preview', mode: 'standard' })
      expect(stdPreview).toMatchObject({
        quality: 'preview',
        mode: 'standard',
        videoProvider: 'vertex',
        qualityTier: 'fast',
        resolution: '360p',
      })

      // Creative (Kling) does not offer 360p; preview maps cleanly to Kling std 720p
      const creativePreview = resolveVideoGeneration({ quality: 'preview', mode: 'creative' })
      expect(creativePreview).toMatchObject({
        quality: 'preview',
        mode: 'creative',
        videoProvider: 'kling',
        klingQuality: 'std',
        resolution: '720p',
      })

      expect(estimateVideoAgentCredits({ count: 2, quality: 'preview', mode: 'standard' })).toBe(140)
    })

    it('wires Upscale, Edit Clip, 360p toggle, and SynthID badge end-to-end across API routes and UI', () => {
      const upscaleRoute = readSource('src/app/api/segments/[segmentId]/upscale-video/route.ts')
      const editRoute = readSource('src/app/api/segments/[segmentId]/edit-video/route.ts')
      const genRoute = readSource('src/app/api/segments/[segmentId]/generate-asset/route.ts')
      const gallery = readSource('src/components/vision/scene-production/BeatVideoGallery.tsx')
      const consoleSrc = readSource('src/components/vision/scene-production/DirectorConsoleImpl.tsx')
      const retakeDialog = readSource('src/components/vision/scene-production/IntelligentRetakeDialog.tsx')
      const clipDirectorDialog = readSource('src/components/vision/scene-production/OmniVideoEditDialog.tsx')

      expect(upscaleRoute).toContain('upscaleVideoWithOmni')
      expect(upscaleRoute).toContain('appendTakeToProductionSceneFast')
      expect(upscaleRoute).toContain("provenanceProvider: 'google_vertex_synthid'")

      expect(editRoute).toContain('editVideoWithOmni')
      expect(editRoute).toContain('appendTakeToProductionSceneFast')
      expect(editRoute).toContain("provenanceProvider: 'google_vertex_synthid'")

      expect(genRoute).toContain('synthIdEmbedded:')
      expect(genRoute).toContain("google_vertex_synthid")

      expect(gallery).toContain('SynthID')
      expect(gallery).toContain('onUpscaleClip')
      expect(gallery).toContain('onEditClip')
      expect(gallery).toContain('Upscale ${opt.label}')
      expect(gallery).toContain('Clip Director')
      expect(gallery).not.toContain('Omni 1.2')

      expect(clipDirectorDialog).toContain('<span>Clip Director</span>')
      expect(clipDirectorDialog).not.toContain('Omni 1.2')

      expect(consoleSrc).toContain('handleUpscaleClip')
      expect(consoleSrc).toContain('handleEditClipSubmit')
      expect(consoleSrc).toContain('OmniVideoEditDialog')
      expect(consoleSrc).toContain('previewLabel="360p"')

      expect(retakeDialog).toContain('Clip Director (Revise Take)')
      expect(retakeDialog).toContain('onSubmitOmniEdit')
    })
  })
})
