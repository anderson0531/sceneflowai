/**
 * Phase 1.4: One-Click Series / Project Remaster Planner
 *
 * Preserves the prior cut snapshot (`remasterHistory`) for A/B comparison and
 * prepares a versioned remaster specification bound to the latest provider
 * capability envelope (`getVideoProviderCapabilities`) without altering the
 * underlying Blueprint, Continuity Vault, or spoken script timing.
 */

import crypto from 'crypto'
import {
  getVideoProviderCapabilities,
  resolveVideoGeneration,
  type VideoGenerationMode,
  type VideoGenerationParams,
  type VideoGenerationQuality,
  type VideoProviderCapabilities,
  type VideoProviderId,
} from '@/lib/video/videoGenerationPolicy'

export type RemasterTargetResolution = '1080p' | '4k'

export interface RemasterCutSnapshot {
  snapshotId: string
  capturedAt: string
  exportedMasterUrl: string | null
  streamCount: number
  languages: string[]
}

export interface RemasterJobRecord {
  remasterId: string
  status: 'queued' | 'processing' | 'completed' | 'failed'
  queuedAt: string
  requestedBy: string
  targetMode: VideoGenerationMode
  targetQuality: VideoGenerationQuality
  targetResolution: RemasterTargetResolution
  enableTensorRtVsr: boolean
  enableAudio2FaceLipSync: boolean
  targetLanguages: string[]
  resolvedPolicy: VideoGenerationParams
  capabilityEnvelope: VideoProviderCapabilities
  sceneCount: number
  segmentCount: number
  sourceSnapshot: RemasterCutSnapshot
}

export function buildRemasterPlan(input: {
  projectMetadata: Record<string, unknown> | null | undefined
  requestedBy: string
  targetMode?: VideoGenerationMode
  targetQuality?: VideoGenerationQuality
  targetResolution?: RemasterTargetResolution
  enableTensorRtVsr?: boolean
  enableAudio2FaceLipSync?: boolean
  targetLanguages?: string[]
}): {
  remaster: RemasterJobRecord
  nextMetadata: Record<string, unknown>
} {
  const meta = { ...(input.projectMetadata || {}) } as Record<string, any>
  const visionPhase = (meta.visionPhase || {}) as Record<string, any>
  const scenes = Array.isArray(visionPhase.scenes) ? visionPhase.scenes : []
  const productionScenes = (visionPhase.production?.scenes || {}) as Record<string, any>

  let segmentCount = 0
  for (const sceneKey of Object.keys(productionScenes)) {
    const segs = productionScenes[sceneKey]?.segments
    if (Array.isArray(segs)) {
      segmentCount += segs.length
    }
  }
  if (segmentCount === 0) {
    for (const scene of scenes) {
      if (Array.isArray(scene?.segments)) {
        segmentCount += scene.segments.length
      }
    }
  }

  const existingStreams = Array.isArray(visionPhase.streams) ? visionPhase.streams : []
  const existingLanguages = Array.from(
    new Set(
      existingStreams
        .map((s: any) => (typeof s?.language === 'string' ? s.language.trim() : ''))
        .filter(Boolean)
    )
  ) as string[]

  const targetMode: VideoGenerationMode = input.targetMode === 'creative' ? 'creative' : 'standard'
  const targetQuality: VideoGenerationQuality =
    input.targetQuality === 'draft' ? 'draft' : 'final'
  const resolvedPolicy = resolveVideoGeneration({
    mode: targetMode,
    quality: targetQuality,
    sourceMethod: targetMode === 'creative' ? 'frame' : 'reference',
  })
  const capabilityEnvelope = getVideoProviderCapabilities(
    resolvedPolicy.videoProvider as VideoProviderId
  )
  const targetResolution: RemasterTargetResolution =
    input.targetResolution === '1080p' ? '1080p' : '4k'

  const targetLanguages =
    input.targetLanguages && input.targetLanguages.length > 0
      ? Array.from(new Set(input.targetLanguages.map((l) => l.trim()).filter(Boolean)))
      : existingLanguages.length > 0
        ? existingLanguages
        : ['en']

  const snapshot: RemasterCutSnapshot = {
    snapshotId: crypto.randomUUID(),
    capturedAt: new Date().toISOString(),
    exportedMasterUrl:
      typeof meta.finalCut?.exportedMasterUrl === 'string'
        ? meta.finalCut.exportedMasterUrl
        : typeof meta.exportedMasterUrl === 'string'
          ? meta.exportedMasterUrl
          : null,
    streamCount: existingStreams.length,
    languages: existingLanguages,
  }

  const remaster: RemasterJobRecord = {
    remasterId: crypto.randomUUID(),
    status: 'queued',
    queuedAt: new Date().toISOString(),
    requestedBy: input.requestedBy,
    targetMode,
    targetQuality,
    targetResolution,
    enableTensorRtVsr: input.enableTensorRtVsr !== false && targetResolution === '4k',
    enableAudio2FaceLipSync: Boolean(input.enableAudio2FaceLipSync),
    targetLanguages,
    resolvedPolicy,
    capabilityEnvelope,
    sceneCount: scenes.length,
    segmentCount,
    sourceSnapshot: snapshot,
  }

  const history = Array.isArray(meta.remasterHistory) ? [...meta.remasterHistory] : []
  history.unshift(remaster)

  const nextMetadata: Record<string, unknown> = {
    ...meta,
    activeRemaster: remaster,
    remasterHistory: history.slice(0, 20),
  }

  return { remaster, nextMetadata }
}
