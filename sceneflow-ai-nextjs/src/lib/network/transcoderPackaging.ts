/**
 * Phase 2: Google Cloud Video Transcoder HLS Packaging for SceneFlow Network
 *
 * Packages accepted 4K GCS mezzanine masters into an adaptive HLS ladder
 * (360p / 720p / 1080p) ready for Google Media CDN signed playback.
 */

export interface HlsPackagingRequest {
  titleId: string
  inputUri: string
  outputUriPrefix: string
  locales?: string[]
}

export interface HlsPackagingResult {
  submitted: boolean
  mode: 'live_transcoder' | 'dry_run'
  jobName?: string
  hlsManifestUri: string
  config: Record<string, unknown>
}

export function buildHlsPackagingJobConfig(input: HlsPackagingRequest): Record<string, unknown> {
  const inputUri = input.inputUri.trim()
  const normalizedPrefix = input.outputUriPrefix.endsWith('/')
    ? input.outputUriPrefix
    : `${input.outputUriPrefix}/`

  return {
    inputUri,
    outputUri: normalizedPrefix,
    config: {
      elementaryStreams: [
        {
          key: 'video-360p',
          videoStream: {
            h264: {
              widthPixels: 640,
              heightPixels: 360,
              bitrateBps: 800_000,
              frameRate: 24,
            },
          },
        },
        {
          key: 'video-720p',
          videoStream: {
            h264: {
              widthPixels: 1280,
              heightPixels: 720,
              bitrateBps: 2_800_000,
              frameRate: 24,
            },
          },
        },
        {
          key: 'video-1080p',
          videoStream: {
            h264: {
              widthPixels: 1920,
              heightPixels: 1080,
              bitrateBps: 5_500_000,
              frameRate: 24,
            },
          },
        },
        {
          key: 'audio-aac',
          audioStream: {
            codec: 'aac',
            bitrateBps: 128_000,
            channelCount: 2,
            sampleRateHertz: 48_000,
          },
        },
      ],
      muxStreams: [
        {
          key: 'hls-360p',
          container: 'ts',
          elementaryStreams: ['video-360p', 'audio-aac'],
        },
        {
          key: 'hls-720p',
          container: 'ts',
          elementaryStreams: ['video-720p', 'audio-aac'],
        },
        {
          key: 'hls-1080p',
          container: 'ts',
          elementaryStreams: ['video-1080p', 'audio-aac'],
        },
      ],
      manifests: [
        {
          fileName: 'master.m3u8',
          type: 'HLS',
          muxStreams: ['hls-360p', 'hls-720p', 'hls-1080p'],
        },
      ],
      labels: {
        sceneflow_title_id: input.titleId.slice(0, 63).toLowerCase(),
        locale_count: String(Math.max(1, input.locales?.length || 1)),
      },
    },
  }
}

export async function submitNetworkHlsTranscodeJob(
  input: HlsPackagingRequest & { dryRun?: boolean }
): Promise<HlsPackagingResult> {
  const normalizedPrefix = input.outputUriPrefix.endsWith('/')
    ? input.outputUriPrefix
    : `${input.outputUriPrefix}/`
  const hlsManifestUri = `${normalizedPrefix}master.m3u8`
  const jobPayload = buildHlsPackagingJobConfig(input)

  const projectId = process.env.GCP_PROJECT_ID || process.env.VERTEX_PROJECT_ID
  const location = process.env.GCP_TRANSCODER_LOCATION || 'us-central1'

  if (
    input.dryRun ||
    process.env.VITEST ||
    process.env.NODE_ENV === 'test' ||
    !projectId ||
    !input.inputUri.startsWith('gs://') ||
    !normalizedPrefix.startsWith('gs://')
  ) {
    return {
      submitted: false,
      mode: 'dry_run',
      hlsManifestUri,
      config: jobPayload,
    }
  }

  const { TranscoderServiceClient } = await import('@google-cloud/video-transcoder')
  const client = new TranscoderServiceClient()
  const parent = client.locationPath(projectId, location)
  const [job] = await client.createJob({
    parent,
    job: jobPayload as any,
  })

  return {
    submitted: true,
    mode: 'live_transcoder',
    jobName: job.name || undefined,
    hlsManifestUri,
    config: jobPayload,
  }
}
