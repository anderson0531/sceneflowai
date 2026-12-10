import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  applyVisionPhasePatchToProject,
  mergeFetchedProjectPreservingPendingBookmark,
  shouldAdvanceScriptTimestamp,
} from '@/lib/projects/visionProjectStateSync'

const visionPageSource = fs.readFileSync(
  path.resolve(__dirname, '../app/dashboard/workflow/vision/[projectId]/page.tsx'),
  'utf8'
)
const scriptPanelSource = fs.readFileSync(
  path.resolve(__dirname, '../components/vision/ScriptPanel.tsx'),
  'utf8'
)
const narrationCuePanelSource = fs.readFileSync(
  path.resolve(__dirname, '../components/vision/SceneNarrationCuePanel.tsx'),
  'utf8'
)

describe('visionProjectStateSync', () => {
  it('shouldAdvanceScriptTimestamp enforces monotonic ISO timestamps', () => {
    const t1 = '2026-12-10T01:00:00.000Z'
    const t2 = '2026-12-10T01:05:00.000Z'
    expect(shouldAdvanceScriptTimestamp(undefined, t1)).toBe(true)
    expect(shouldAdvanceScriptTimestamp(t1, t1)).toBe(true)
    expect(shouldAdvanceScriptTimestamp(t1, t2)).toBe(true)
    expect(shouldAdvanceScriptTimestamp(t2, t1)).toBe(false)
    expect(shouldAdvanceScriptTimestamp(t1, 'invalid-date')).toBe(false)
  })

  it('applyVisionPhasePatchToProject preserves concurrent bookmark and siblings while advancing scriptUpdatedAt', () => {
    const prevProject = {
      id: 'proj-1',
      metadata: {
        imageQuality: 'max',
        visionPhase: {
          bookmark: { sceneId: 'scene-3', sceneNumber: 4 },
          scriptUpdatedAt: '2026-12-10T01:05:00.000Z',
          characters: [{ id: 'c1', name: 'Marcus' }],
          script: { script: { scenes: [{ id: 'scene-1' }] } },
        },
      },
    }

    const updated = applyVisionPhasePatchToProject(prevProject, {
      script: { script: { scenes: [{ id: 'scene-1', edited: true }] } },
      scriptUpdatedAt: '2026-12-10T01:00:00.000Z',
    })

    expect(updated.metadata.imageQuality).toBe('max')
    expect(updated.metadata.visionPhase.bookmark).toEqual({
      sceneId: 'scene-3',
      sceneNumber: 4,
    })
    expect(updated.metadata.visionPhase.characters).toEqual([{ id: 'c1', name: 'Marcus' }])
    expect(updated.metadata.visionPhase.scriptUpdatedAt).toBe('2026-12-10T01:05:00.000Z')
    expect(updated.metadata.visionPhase.script.script.scenes[0].edited).toBe(true)
  })

  it('applyVisionPhasePatchToProject allows authoritative timestamp rewind when requested', () => {
    const prevProject = {
      id: 'proj-1',
      metadata: {
        visionPhase: {
          bookmark: { sceneId: 'scene-2', sceneNumber: 3 },
          scriptUpdatedAt: '2026-12-10T01:10:00.000Z',
        },
      },
    }

    const updated = applyVisionPhasePatchToProject(
      prevProject,
      { scriptUpdatedAt: '2026-12-10T01:04:00.000Z' },
      undefined,
      { allowTimestampRewind: true }
    )

    expect(updated.metadata.visionPhase.scriptUpdatedAt).toBe('2026-12-10T01:04:00.000Z')
    expect(updated.metadata.visionPhase.bookmark).toEqual({
      sceneId: 'scene-2',
      sceneNumber: 3,
    })
  })

  it('applyVisionPhasePatchToProject supports functional visionPhase patchers', () => {
    const prevProject = {
      id: 'proj-1',
      metadata: {
        visionPhase: {
          bookmark: { sceneId: 'scene-5', sceneNumber: 6 },
          references: { locationReferences: [{ id: 'loc-1' }], objectReferences: [{ id: 'obj-1' }] },
        },
      },
    }

    const updated = applyVisionPhasePatchToProject(prevProject, (prevVision) => ({
      references: {
        ...(prevVision.references || {}),
        locationReferences: [{ id: 'loc-1' }, { id: 'loc-2' }],
      },
    }))

    expect(updated.metadata.visionPhase.bookmark).toEqual({
      sceneId: 'scene-5',
      sceneNumber: 6,
    })
    expect(updated.metadata.visionPhase.references.objectReferences).toEqual([{ id: 'obj-1' }])
    expect(updated.metadata.visionPhase.references.locationReferences).toHaveLength(2)
  })

  it('mergeFetchedProjectPreservingPendingBookmark protects new or cleared bookmarks across slow GET fetches', () => {
    const fetchedWithoutBookmark = {
      id: 'proj-1',
      metadata: { visionPhase: { scenes: [] } },
    }
    const keptSet = mergeFetchedProjectPreservingPendingBookmark(fetchedWithoutBookmark, {
      bookmarkChangedDuringFetch: true,
      pendingBookmark: { sceneId: 'scene-7', sceneNumber: 8 },
    })
    expect(keptSet.preservedBookmark).toBe(true)
    expect(keptSet.project.metadata.visionPhase.bookmark).toEqual({
      sceneId: 'scene-7',
      sceneNumber: 8,
    })

    const fetchedWithOldBookmark = {
      id: 'proj-1',
      metadata: { visionPhase: { bookmark: { sceneId: 'scene-1', sceneNumber: 2 } } },
    }
    const keptCleared = mergeFetchedProjectPreservingPendingBookmark(fetchedWithOldBookmark, {
      bookmarkChangedDuringFetch: true,
      pendingBookmark: null,
    })
    expect(keptCleared.preservedBookmark).toBe(true)
    expect(keptCleared.project.metadata.visionPhase.bookmark).toBeNull()

    const untouched = mergeFetchedProjectPreservingPendingBookmark(fetchedWithOldBookmark, {
      bookmarkChangedDuringFetch: false,
      pendingBookmark: null,
    })
    expect(untouched.preservedBookmark).toBe(false)
    expect(untouched.project.metadata.visionPhase.bookmark).toEqual({
      sceneId: 'scene-1',
      sceneNumber: 2,
    })
  })
})

describe('Vision page bookmark and scriptUpdatedAt sync wiring', () => {
  it('syncs bookmark refs, pending guards, and rollback on failure', () => {
    expect(visionPageSource).toContain('sceneBookmarkRef.current = normalizedBookmark')
    expect(visionPageSource).toContain('bookmarkMutationSeqRef.current')
    expect(visionPageSource).toContain('pendingBookmarkSaveCountRef.current')
    expect(visionPageSource).toContain('mergeFetchedProjectPreservingPendingBookmark')
    expect(visionPageSource).toContain('throw error')
  })

  it('keeps handleScriptChange, saveScenesToDatabase, and serializedProjectSave synchronized with server scriptUpdatedAt', () => {
    const scriptChangeStart = visionPageSource.indexOf('const handleScriptChange = useCallback')
    const scriptChangeEnd = visionPageSource.indexOf(
      'const handleAudioSlotSaved = useCallback',
      scriptChangeStart
    )
    const scriptChangeFn = visionPageSource.slice(scriptChangeStart, scriptChangeEnd)
    expect(scriptChangeFn).toContain('visionPhasePut({')
    expect(scriptChangeFn).toContain('serverScriptUpdatedAt')
    expect(scriptChangeFn).toContain('putAck?.scriptUpdatedAt')
    expect(scriptChangeFn).toContain('updateProjectState({')

    const saveScenesStart = visionPageSource.indexOf('const saveScenesToDatabase = async')
    const saveScenesEnd = visionPageSource.indexOf('const getUserId = () =>', saveScenesStart)
    const saveScenesFn = visionPageSource.slice(saveScenesStart, saveScenesEnd)
    expect(saveScenesFn).toContain('updateProjectState((prevVision) => ({')

    expect(visionPageSource).toContain('liveScriptUpdatedAt')
    expect(narrationCuePanelSource).toContain('data.scriptUpdatedAt')
    expect(scriptPanelSource).toContain('serverScriptUpdatedAt: meta.scriptUpdatedAt')
  })

  it('prevents stale pre-load closures in Continuity Agent / Stills Agent reference preflight', () => {
    const refreshStart = visionPageSource.indexOf('const refreshPromoSceneDirection = async')
    const refreshEnd = visionPageSource.indexOf('const ensurePromoContinuityPlates = async', refreshStart)
    const refreshFn = visionPageSource.slice(refreshStart, refreshEnd)
    expect(refreshFn).toContain('projectRef.current?.id || project?.id || projectId')

    const sceneRefsStart = visionPageSource.indexOf('const handleExpressSceneReferences = useCallback')
    const sceneRefsEnd = visionPageSource.indexOf('const handleRegenerateScene = async', sceneRefsStart)
    const sceneRefsFn = visionPageSource.slice(sceneRefsStart, sceneRefsEnd)
    expect(sceneRefsFn).toContain('refreshPromoSceneDirectionRef.current(')
    expect(sceneRefsFn).toContain('handleExpressGenerateReferencesRef.current(')
    expect(sceneRefsFn).toContain('[projectId, project?.id, referenceExpressJob.isActive]')
  })
})
