import { describe, expect, it } from 'vitest'
import {
  buildMultilanguageTaskKey,
  planMultilanguageRegenWaves,
  type MultilanguageRegenTask,
} from '@/lib/production/multilanguageWaveScheduler'
import { buildMultilanguagePlan } from '@/lib/streams/hybridShotClassifier'
import {
  applyApprovedPlanToMetadata,
  buildPendingRegenTasksFromPlan,
  computeMultilanguageJobProgress,
  createInitialMultilanguageWorkerState,
} from '@/lib/jobs/multilanguageStreamWorker'
import { MAX_CONCURRENT_SCENE_RENDERS_PER_PROJECT } from '@/lib/jobs/sceneRenderJob'
import type { SceneProductionData } from '@/components/vision/scene-production/types'

describe('planMultilanguageRegenWaves', () => {
  it('interleaves tasks round-robin across target languages into bounded parallel waves and skips processed keys', () => {
    const tasks: MultilanguageRegenTask[] = [
      {
        taskKey: buildMultilanguageTaskKey('es', 'scene-1', 'seg-1'),
        language: 'es',
        sceneIndex: 0,
        sceneId: 'scene-1',
        sceneNumber: 1,
        segmentId: 'seg-1',
        shotNumber: 1,
        targetResolution: '1080p',
        durationSeconds: 15,
      },
      {
        taskKey: buildMultilanguageTaskKey('es', 'scene-1', 'seg-2'),
        language: 'es',
        sceneIndex: 0,
        sceneId: 'scene-1',
        sceneNumber: 1,
        segmentId: 'seg-2',
        shotNumber: 2,
        targetResolution: '1080p',
        durationSeconds: 15,
      },
      {
        taskKey: buildMultilanguageTaskKey('fr', 'scene-1', 'seg-1'),
        language: 'fr',
        sceneIndex: 0,
        sceneId: 'scene-1',
        sceneNumber: 1,
        segmentId: 'seg-1',
        shotNumber: 1,
        targetResolution: '1080p',
        durationSeconds: 15,
      },
      {
        taskKey: buildMultilanguageTaskKey('ja', 'scene-1', 'seg-1'),
        language: 'ja',
        sceneIndex: 0,
        sceneId: 'scene-1',
        sceneNumber: 1,
        segmentId: 'seg-1',
        shotNumber: 1,
        targetResolution: '1080p',
        durationSeconds: 15,
      },
    ]

    const res = planMultilanguageRegenWaves(tasks, {
      concurrency: 3,
      processedTaskKeys: new Set([buildMultilanguageTaskKey('es', 'scene-1', 'seg-1')]),
    })

    expect(res.skippedProcessed).toBe(1)
    expect(res.totalPending).toBe(3)
    expect(res.waves).toHaveLength(1)
    // First wave contains 1 from each remaining language queue: es seg-2, fr seg-1, ja seg-1
    expect(res.waves[0].map((t) => `${t.language}:${t.segmentId}`)).toEqual([
      'es:seg-2',
      'fr:seg-1',
      'ja:seg-1',
    ])
  })
})

describe('multilanguageStreamWorker state & metadata persistence', () => {
  it('persists approved 2-way plan methods & signage overrides to mixerSettingsByLanguage and tracks monotonic progress', () => {
    const scenes = [
      {
        id: 'scene-1',
        sceneNumber: 1,
        heading: 'INT. CAFE - DAY',
        beats: [
          {
            beatId: 'b1',
            sequenceIndex: 0,
            kind: 'dialogue',
            character: 'CLARA',
            lineId: 'l1',
            line: 'This coffee tastes like home.',
            durationSeconds: 15,
            beatDirection: { shotType: 'Close-up', castInFrame: ['CLARA'] },
          },
          {
            beatId: 'b2',
            sequenceIndex: 1,
            kind: 'narration',
            character: 'NARRATOR',
            lineId: 'l2',
            line: 'Outside, the city woke up.',
            durationSeconds: 15,
          },
        ],
      },
    ]

    const sceneProductions: Record<string, SceneProductionData> = {
      'scene-1': {
        isSegmented: true,
        targetSegmentDuration: 15,
        segments: [
          {
            segmentId: 'seg-1',
            beatId: 'b1',
            sequenceIndex: 0,
            startTime: 0,
            endTime: 15,
            status: 'COMPLETE',
            assetType: 'video',
            activeAssetUrl: 'https://example.com/s1.mp4',
            actualVideoDuration: 15,
            dialogueLineIds: ['l1'],
            references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
            takes: [
              {
                id: 't1',
                createdAt: '2026-01-01T00:00:00.000Z',
                assetUrl: 'https://example.com/s1.mp4',
                status: 'COMPLETE',
                durationSec: 15,
                resolution: '1080p',
              } as any,
            ],
            currentTakeId: 't1',
          },
          {
            segmentId: 'seg-2',
            beatId: 'b2',
            sequenceIndex: 1,
            startTime: 15,
            endTime: 30,
            status: 'COMPLETE',
            assetType: 'video',
            activeAssetUrl: 'https://example.com/s2.mp4',
            actualVideoDuration: 15,
            dialogueLineIds: ['l2'],
            references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
            takes: [],
          },
        ],
      },
    }

    const plan = buildMultilanguagePlan({
      projectMetadata: {},
      scenes,
      sceneProductions,
      targetLanguages: ['es', 'fr'],
      preset: 'hybrid_cinema',
      signageOverrides: { 'seg-1': 'CAFÉ CENTRAL' },
    })

    const nextMeta = applyApprovedPlanToMetadata(
      { visionPhase: { production: { scenes: sceneProductions } } },
      plan
    )
    const esConfigs =
      nextMeta.visionPhase.production.scenes['scene-1'].mixerSettingsByLanguage.es.languageShotConfigs
    expect(esConfigs['seg-1']).toEqual({ method: 'regenerate', signageText: 'CAFÉ CENTRAL' })
    expect(esConfigs['seg-2']).toEqual({ method: 'double' })

    const tasks = buildPendingRegenTasksFromPlan(plan)
    expect(tasks).toHaveLength(2) // seg-1 for es + fr
    expect(tasks.every((t) => t.targetResolution === '1080p')).toBe(true)

    const worker = createInitialMultilanguageWorkerState(plan)
    expect(worker.stage).toBe('stems')
    const p0 = computeMultilanguageJobProgress(worker, plan)
    worker.stage = 'translate'
    const p1 = computeMultilanguageJobProgress(worker, plan)
    worker.stage = 'generate'
    const p2 = computeMultilanguageJobProgress(worker, plan)
    worker.stage = 'render_scenes'
    const p3 = computeMultilanguageJobProgress(worker, plan)
    worker.stage = 'final_cut'
    const p4 = computeMultilanguageJobProgress(worker, plan)
    worker.stage = 'done'
    const p5 = computeMultilanguageJobProgress(worker, plan)

    expect(p0).toBeLessThanOrEqual(p1)
    expect(p1).toBeLessThanOrEqual(p2)
    expect(p2).toBeLessThanOrEqual(p3)
    expect(p3).toBeLessThanOrEqual(p4)
    expect(p4).toBeLessThan(p5)
    expect(p5).toBe(100)
    expect(MAX_CONCURRENT_SCENE_RENDERS_PER_PROJECT).toBe(6)
  })
})
