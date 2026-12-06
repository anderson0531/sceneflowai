import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { refreshQueuedScriptPut } from '@/lib/projects/refreshQueuedScriptPut'
import {
  captureSaveBaselineFromMetadata,
  diffProjectPutAgainstBaseline,
} from '@/lib/projects/deltaProjectSave'
import { isStoredReviewStale } from '@/lib/script/audienceResonance/staleness'

const visionPageSource = fs.readFileSync(
  path.resolve(__dirname, '../app/dashboard/workflow/vision/[projectId]/page.tsx'),
  'utf8'
)

describe('AR review staleness false-positive prevention', () => {
  it('refreshQueuedScriptPut preserves scriptUpdatedAt when mintScriptUpdatedAt is false', () => {
    const baseAt = '2026-12-06T06:00:00.000Z'
    const body = {
      metadata: {
        visionPhase: {
          scriptUpdatedAt: baseAt,
          script: {
            script: {
              scenes: [{ id: 's1', heading: 'INT. ROOM', action: 'Old' }],
            },
          },
        },
      },
    }
    const liveScript = {
      script: {
        scenes: [
          {
            id: 's1',
            heading: 'INT. ROOM',
            action: 'Old',
            audienceAnalysis: { score: 88, analyzedAt: '2026-12-06T06:02:00.000Z' },
          },
        ],
      },
    }

    const refreshed = refreshQueuedScriptPut(body, {
      liveScript,
      replaceScript: true,
      mintScriptUpdatedAt: false,
      nowIso: '2026-12-06T06:05:00.000Z',
    })

    expect(refreshed.metadata.visionPhase.scriptUpdatedAt).toBe(baseAt)
    expect(refreshed.metadata.visionPhase.script.script.scenes[0].audienceAnalysis.score).toBe(88)
    expect(
      isStoredReviewStale(
        { baseScriptUpdatedAt: baseAt, stale: false },
        refreshed.metadata.visionPhase.scriptUpdatedAt
      )
    ).toBe(false)
  })

  it('diffProjectPutAgainstBaseline does not synthesize scriptUpdatedAt when preserveScriptUpdatedAt is true', () => {
    const baseline = captureSaveBaselineFromMetadata({
      visionPhase: {
        script: {
          script: {
            scenes: [
              { id: 's1', heading: 'INT. ROOM', action: 'A' },
              { id: 's2', heading: 'EXT. STREET', action: 'B' },
            ],
          },
        },
      },
    })

    const nextBody = {
      metadata: {
        visionPhase: {
          script: {
            script: {
              scenes: [
                { id: 's1', heading: 'INT. ROOM', action: 'A', audienceAnalysis: { score: 91 } },
                { id: 's2', heading: 'EXT. STREET', action: 'B' },
              ],
            },
          },
        },
      },
    }

    const delta = diffProjectPutAgainstBaseline(nextBody, baseline, {
      preserveScriptUpdatedAt: true,
    })

    expect(delta.noOp).toBe(false)
    expect(delta.dirtySceneIds).toEqual(['s1'])
    expect(delta.body.metadata?.visionPhase?.scriptUpdatedAt).toBeUndefined()
  })

  it('non-editorial Vision saves preserve scriptUpdatedAt and sync server timestamps', () => {
    expect(visionPageSource).toContain(
      "'debouncedSaveSceneAnalysis', { refreshLiveScript: true, mintScriptUpdatedAt: false }"
    )
    expect(visionPageSource).toContain(
      "'refreshAllStalePrompts',\n        { preserveScriptUpdatedAt: true }"
    )
    expect(visionPageSource).toContain(
      'const serverScriptUpdatedAt = data?.project?.metadata?.visionPhase?.scriptUpdatedAt'
    )
    expect(visionPageSource).toContain(
      'mintScriptUpdatedAt: !audioRegenInProgressRef.current'
    )
    expect(visionPageSource).toContain(
      "'handleAudioClipChange',\n              { refreshLiveScript: true, mintScriptUpdatedAt: false }"
    )
    expect(visionPageSource).toContain(
      "'handleCleanupStaleAudioUrl',\n                { refreshLiveScript: true, mintScriptUpdatedAt: false }"
    )
  })
})
