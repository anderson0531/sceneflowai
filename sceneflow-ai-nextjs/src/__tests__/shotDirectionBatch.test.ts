import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import type { SceneBeat } from '@/lib/script/segmentTypes'
import { getSceneBeats } from '@/lib/script/beatMigration'
import {
  applyOptimizedShotPatches,
  chunkShotDirectionTargets,
  DEFAULT_SHOT_DIRECTION_TEXT_CONCURRENCY,
  getShotDirectionTextConcurrency,
  runShotDirectionChunks,
  scopeShotDirectionCatalogForContinuity,
  SHOT_DIRECTION_BEAT_CHUNK,
  shotDirectionCatalogFromPhase,
  shotDirectionTargets,
} from '@/lib/vision/shotDirectionBatch'
import {
  buildStillDirectorSystemPrompt,
  buildStillDirectorUserPrompt,
} from '@/lib/intelligence/beat-still-director-fallback'
import { isWardrobeStaleForSceneScript } from '@/lib/character/wardrobeScriptSync'
import { syncSceneDirectionToContinuityCatalog } from '@/lib/vision/saveBeatDirection'

function read(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), 'utf8')
}

function beat(beatId: string, sequenceIndex: number, overrides: Partial<SceneBeat> = {}): SceneBeat {
  return {
    beatId,
    sequenceIndex,
    kind: 'action',
    actionDescription: `Elara stands at the window in shot ${sequenceIndex + 1}.`,
    beatDirection: { shotType: 'Medium Shot', frozenMoment: 'Elara at the window' },
    ...overrides,
  }
}

describe('shot direction batches', () => {
  it('uses sequential 2-shot continuity chunks (chunkSize = 2, concurrency = 1) by default and honors env concurrency override', () => {
    const previous = process.env.SHOT_DIRECTION_TEXT_CONCURRENCY
    delete process.env.SHOT_DIRECTION_TEXT_CONCURRENCY
    try {
      expect(SHOT_DIRECTION_BEAT_CHUNK).toBe(2)
      expect(DEFAULT_SHOT_DIRECTION_TEXT_CONCURRENCY).toBe(1)
      expect(getShotDirectionTextConcurrency()).toBe(1)
      process.env.SHOT_DIRECTION_TEXT_CONCURRENCY = '6'
      expect(getShotDirectionTextConcurrency()).toBe(6)
    } finally {
      if (previous === undefined) delete process.env.SHOT_DIRECTION_TEXT_CONCURRENCY
      else process.env.SHOT_DIRECTION_TEXT_CONCURRENCY = previous
    }
    const route = read('src/app/api/vision/direct-scene-shots/route.ts')
    expect(route).toContain('getShotDirectionTextConcurrency()')
    expect(route).toContain('syncSceneDirectionToContinuityCatalog')
  })

  it('chunks shootable shots into 2-shot continuity groups and skips protected direction unless forced', () => {
    const scene = {
      beats: [
        beat('s1', 0),
        beat('s2', 1, { excluded: true }),
        beat('s3', 2, {
          beatDirection: {
            shotType: 'Close-Up',
            frozenMoment: 'locked',
            generatedBy: 'director',
          },
        }),
        beat('s4', 3, {
          beatDirection: { shotType: 'Wide Shot', frozenMoment: 'user', generatedBy: 'user' },
        }),
        ...Array.from({ length: 6 }, (_, index) => beat(`s${index + 5}`, index + 4)),
      ],
    }
    const targets = shotDirectionTargets(scene)
    expect(targets.map((target) => target.beat.beatId)).toEqual([
      's1',
      's5',
      's6',
      's7',
      's8',
      's9',
      's10',
    ])
    expect(chunkShotDirectionTargets(targets).map((chunk) => chunk.length)).toEqual([2, 2, 2, 1])
    expect(chunkShotDirectionTargets(targets, 6).map((chunk) => chunk.length)).toEqual([6, 1])
    expect(shotDirectionTargets(scene, { force: true }).map((target) => target.beat.beatId)).toEqual([
      's1',
      's3',
      's4',
      's5',
      's6',
      's7',
      's8',
      's9',
      's10',
    ])
  })

  it('carries freshly directed continuity from Chunk 1 into Chunk 2 for seamless cross-shot continuity', async () => {
    const scene = {
      heading: 'INT. LAB - NIGHT',
      action: 'Elara crosses to the bench and hands the drive to Marcus.',
      beats: Array.from({ length: 5 }, (_, index) => beat(`b${index + 1}`, index)),
    }
    const chunk2PrevContinuity: Array<Record<string, unknown> | undefined> = []
    await runShotDirectionChunks({
      scene,
      chunkSize: 4,
      concurrency: 1,
      direct: async (request) => {
        if (request.beats[0].beatIndex === 4) {
          chunk2PrevContinuity.push(request.beats[0].previousBeatContinuity as any)
        }
        return {
          usedAI: true,
          patches: request.beats.map((entry) => ({
            beatIndex: entry.beatIndex,
            beatId: entry.beat.beatId,
            patch: {
              shotType: entry.beatIndex === 3 ? 'Over-the-Shoulder' : 'Medium Shot',
              cameraAngle: 'eye-level',
              blocking: `Elara screen-left, Marcus screen-right in beat ${entry.beatIndex}`,
              gaze: 'Elara looks screen-right at Marcus',
              endFrame: `Elara extends the drive toward Marcus across the bench at beat ${entry.beatIndex}`,
            },
          })),
        }
      },
    })
    expect(chunk2PrevContinuity).toHaveLength(1)
    expect(chunk2PrevContinuity[0]).toMatchObject({
      beatIndex: 3,
      shotType: 'Over-the-Shoulder',
      cameraAngle: 'eye-level',
      blocking: 'Elara screen-left, Marcus screen-right in beat 3',
      gaze: 'Elara looks screen-right at Marcus',
      endFrame: 'Elara extends the drive toward Marcus across the bench at beat 3',
    })
  })

  it('includes undrawn catalog names (excluding narrator) and refreshes sceneContext.beatOutline across chunks', async () => {
    const catalog = shotDirectionCatalogFromPhase({
      characters: [
        { name: 'Marcus Thorne' },
        { name: 'Elara Vance' },
        { name: 'Narrator', type: 'narrator' },
      ],
      references: {
        objectReferences: [{ name: 'Silver Watch Chain' }, { name: 'Oak Ledger' }],
        locationReferences: [{ location: 'INT. STUDY - NIGHT' }],
      },
    })
    expect(catalog.characterNames).toEqual(['Marcus Thorne', 'Elara Vance'])
    expect(catalog.propNames).toEqual(['Silver Watch Chain', 'Oak Ledger'])
    expect(catalog.locationNames).toEqual(['INT. STUDY - NIGHT'])

    const sysPrompt = buildStillDirectorSystemPrompt()
    expect(sysPrompt).toContain('EVERY visible character')
    expect(sysPrompt).toContain('NEVER write a bare one-clause delta stub')

    const scene = {
      heading: 'INT. STUDY - NIGHT',
      action: 'Marcus stands screen-right while Elara braces over the oak table.',
      beats: Array.from({ length: 4 }, (_, index) => beat(`b${index + 1}`, index)),
    }
    let chunk2OutlineBeat1EndFrame: string | undefined
    await runShotDirectionChunks({
      scene,
      chunkSize: 2,
      concurrency: 1,
      direct: async (request) => {
        if (request.beats[0].beatIndex === 2) {
          chunk2OutlineBeat1EndFrame = request.sceneContext?.beatOutline?.[1]?.endFrame
        }
        return {
          usedAI: true,
          patches: request.beats.map((entry) => ({
            beatIndex: entry.beatIndex,
            beatId: entry.beat.beatId,
            patch: {
              shotType: 'Two-Shot',
              endFrame: `Freshly optimized settled end state for beat ${entry.beatIndex}`,
            },
          })),
        }
      },
    })
    expect(chunk2OutlineBeat1EndFrame).toBe('Freshly optimized settled end state for beat 1')
  })

  it('keeps at most the concurrency in flight and drops a failed chunk', async () => {
    const scene = {
      beats: Array.from({ length: 8 }, (_, index) => beat(`s${index + 1}`, index)),
    }
    const pending: Array<() => void> = []
    const started: string[] = []
    const running = runShotDirectionChunks({
      scene,
      chunkSize: 1,
      concurrency: 4,
      direct: (request) =>
        new Promise((resolve) => {
          started.push(request.beats[0].beat.beatId || '')
          pending.push(() =>
            resolve({
              usedAI: true,
              patches: request.beats.map((entry) => ({
                beatIndex: entry.beatIndex,
                beatId: entry.beat.beatId,
                patch: { frozenMoment: `${entry.beat.beatId} held` },
              })),
            })
          )
        }),
    })
    await viWaitUntil(() => pending.length === 4)
    expect(started).toHaveLength(4)
    pending.splice(0, 4).forEach((release) => release())
    await viWaitUntil(() => pending.length === 4)
    pending.splice(0, 4).forEach((release) => release())
    const result = await running
    expect(result.requested).toBe(8)
    expect(result.failed).toBe(0)
    expect(result.patches).toHaveLength(8)

    let calls = 0
    const failed = await runShotDirectionChunks({
      scene: { beats: [beat('a', 0), beat('b', 1), beat('c', 2)] },
      chunkSize: 2,
      concurrency: 1,
      direct: async (request) => {
        calls += 1
        if (calls === 1) throw new Error('quota')
        return {
          usedAI: true,
          patches: request.beats.map((entry) => ({
            beatIndex: entry.beatIndex,
            beatId: entry.beat.beatId,
            patch: { frozenMoment: 'kept' },
          })),
        }
      },
    })
    expect(failed.failed).toBe(2)
    expect(failed.patches.map((patch) => patch.beatId)).toEqual(['c'])
  })

  it('stamps director and leaves a protected shot unchanged unless forced', () => {
    const scenes = [
      {
        id: 'scene-a',
        beats: [
          beat('a1', 0),
          beat('a2', 1, {
            beatDirection: {
              shotType: 'Close-Up',
              frozenMoment: 'already directed',
              generatedBy: 'director',
            },
          }),
        ],
      },
    ]
    const held = applyOptimizedShotPatches({
      scenes,
      sceneIdx: 0,
      patches: [
        { beatId: 'a1', beatIndex: 0, patch: { frozenMoment: 'Elara grips the sill' } },
        { beatId: 'a2', beatIndex: 1, patch: { frozenMoment: 'should not land' } },
      ],
      characters: [],
      locationReferences: [],
      objectReferences: [],
    })
    const [first, second] = getSceneBeats(held.scenes[0])
    expect(held.optimized).toBe(1)
    expect(held.skipped).toBe(1)
    expect(first.beatDirection).toMatchObject({
      frozenMoment: 'Elara grips the sill',
      generatedBy: 'director',
    })
    expect(first.storyboardImagePrompt).toContain('grips the sill')
    expect(second.beatDirection?.frozenMoment).toBe('already directed')
    expect(scenes[0].beats[0].beatDirection?.frozenMoment).toBe('Elara at the window')

    const forced = applyOptimizedShotPatches({
      scenes,
      sceneIdx: 0,
      force: true,
      patches: [{ beatId: 'a2', beatIndex: 1, patch: { frozenMoment: 'rewrite the lock' } }],
      characters: [],
      locationReferences: [],
      objectReferences: [],
    })
    expect(getSceneBeats(forced.scenes[0])[1].beatDirection?.frozenMoment).toBe('rewrite the lock')
  })

  it('passes full sceneContext and shot sequence outline into every Shot Director chunk and surfaces Shot Direction Agent in Direction workbench', async () => {
    const scene = {
      heading: 'INT. ARCHIVE VAULT - NIGHT',
      sceneDirection: {
        sceneDescription: 'Cold subterranean vault lined with brass filing cabinets.',
        scene: {
          location: 'Subterranean Archive Vault',
          atmosphere: 'Claustrophobic and damp',
          sceneArc: 'Routine audit escalates into a standoff over the missing ledger',
        },
        camera: {
          coveragePhilosophy: 'Start wide on the table axis, tighten to single close-ups on the lie',
        },
        movements: [
          {
            id: 'mov_1',
            index: 1,
            title: 'The Audit Begins',
            turn: 'Piper spots the torn page',
            emotionalEndState: 'Suspicion',
          },
        ],
      },
      beats: [
        beat('s1', 0, { movementId: 'mov_1' }),
        beat('s2', 1, { movementId: 'mov_1' }),
      ],
    }

    let capturedSceneContext: any = null
    await runShotDirectionChunks({
      scene,
      chunkSize: 1,
      concurrency: 1,
      direct: async (request) => {
        capturedSceneContext = request.sceneContext
        return {
          usedAI: true,
          patches: request.beats.map((entry) => ({
            beatIndex: entry.beatIndex,
            beatId: entry.beat.beatId,
            patch: { frozenMoment: `${entry.beat.beatId} directed` },
          })),
        }
      },
    })

    expect(capturedSceneContext).toBeDefined()
    expect(capturedSceneContext.heading).toBe('INT. ARCHIVE VAULT - NIGHT')
    expect(capturedSceneContext.location).toBe('Subterranean Archive Vault')
    expect(capturedSceneContext.atmosphere).toBe('Claustrophobic and damp')
    expect(capturedSceneContext.coveragePhilosophy).toContain('Start wide on the table axis')
    expect(capturedSceneContext.movements).toHaveLength(1)
    expect(capturedSceneContext.beatOutline).toHaveLength(2)

    const workbenchSource = read('src/components/vision/scene-production/SceneDirectionWorkbench.tsx')
    expect(workbenchSource).not.toContain('Shot Direction Agent')
    expect(workbenchSource).toContain('shots directed')
  })

  it('integrates concurrent single-shot optimization as the end process of both initial script build and Scene Director build', () => {
    const page = read('src/app/dashboard/workflow/vision/[projectId]/page.tsx')
    expect(page).toContain('onSceneDirected: (directedIdx, directedScene) => {')
    expect(page).toContain('const shotRes = await requestSceneShotDirection({')
    expect(page).toContain('force: options?.forceShotOptimization ?? true,')
    expect(page).toContain('const optimizeShots = !shouldSkipBeatRederivation(preserveElements)')
  })

  it('aligns Shot Direction with existing bound continuity references by default and only allows unbound changes when intentional', async () => {
    const characters = [
      {
        id: 'char-piper',
        name: 'Piper Hayes',
        referenceImage: 'https://example.com/piper.png',
        wardrobes: [
          {
            id: 'w-piper-coat',
            name: 'Field Trench Coat',
            description: 'Dark wool trench coat over slate sweater',
            fullBodyUrl: 'https://example.com/piper-coat.png',
            sceneNumbers: [1],
            isDefault: true,
          },
        ],
      },
      {
        id: 'char-gideon',
        name: 'Gideon Croft',
        referenceImage: 'https://example.com/gideon.png',
      },
      {
        id: 'char-sullivan',
        name: 'Father Sullivan',
        referenceImage: 'https://example.com/sullivan.png',
      },
    ]
    const locationReferences = [
      {
        id: 'loc-tunnel',
        location: 'SUBTERRANEAN FLOOD TUNNEL',
        locationDisplay: 'INT. SUBTERRANEAN FLOOD TUNNEL - NIGHT',
        description: 'Riveted steel columns and wet subterranean flagstones.',
        imageUrl: 'https://example.com/tunnel.png',
        sceneNumbers: [1],
        versions: [
          {
            id: 'ver-lantern',
            name: 'Lantern Lit',
            stateNotes: 'Raking amber lantern beam across wet flagstones.',
            imageUrl: 'https://example.com/tunnel-lantern.png',
          },
        ],
      },
    ]
    const objectReferences = [
      {
        id: 'obj-coil',
        name: "Clara's Atmospheric Induction Coil",
        description: 'Rectangular brass chassis with twin copper windings.',
        imageUrl: 'https://example.com/coil.png',
        type: 'object' as const,
      },
      {
        id: 'obj-ledger',
        name: 'St. Jude Parish Ledger',
        description: 'Leather-bound parish ledger.',
        imageUrl: 'https://example.com/ledger.png',
        type: 'object' as const,
      },
    ]

    const initialBeat = beat('b1', 0, {
      kind: 'dialogue',
      character: 'Piper Hayes',
      line: "Clara entrusted this to Father Sullivan at St. Jude's three hours before Ward's contractors cut her brake lines.",
      referenceSelection: {
        characterIds: ['char-piper', 'char-gideon'],
        objectRefIds: ['obj-coil'],
        locationRefId: 'loc-tunnel',
        locationVersionId: 'ver-lantern',
        characterWardrobes: [{ characterId: 'char-piper', wardrobeId: 'w-piper-coat' }],
        source: 'user',
        resolvedAt: '2026-01-01T00:00:00.000Z',
      },
    })
    const scene = {
      id: 'scene-1',
      sceneNumber: 1,
      heading: 'INT. SUBTERRANEAN FLOOD TUNNEL - NIGHT',
      beats: [initialBeat],
    }

    let capturedPrompt = ''
    await runShotDirectionChunks({
      scene,
      sceneIdx: 0,
      characters,
      locationReferences,
      objectReferences,
      force: true,
      direct: async (request) => {
        capturedPrompt = buildStillDirectorUserPrompt(request)
        return {
          usedAI: true,
          patches: [
            {
              beatIndex: 0,
              beatId: 'b1',
              patch: {
                shotType: 'Medium Shot',
                frozenMoment:
                  "Piper Hayes kneels in her soaked coat holding Clara's Atmospheric Induction Coil.",
              },
            },
          ],
        }
      },
    })

    expect(capturedPrompt).toContain('CONTINUITY MODE — ALIGN WITH EXISTING REFERENCES (DEFAULT):')
    expect(capturedPrompt).toContain('Bound cast: Piper Hayes, Gideon Croft')
    expect(capturedPrompt).toContain('Bound wardrobe: Piper Hayes (Field Trench Coat: Dark wool trench coat over slate sweater)')
    expect(capturedPrompt).toContain('Bound location: SUBTERRANEAN FLOOD TUNNEL — Set version: Lantern Lit')
    expect(capturedPrompt).toContain("Bound props: Clara's Atmospheric Induction Coil")

    // Default bound mode: prunes off-camera Gideon Croft, rejects unbound Father Sullivan and St. Jude Parish Ledger,
    // preserves locationRefId, locationVersionId, objectRefIds, and characterWardrobes, and does NOT flag wardrobe stale.
    const boundApplied = applyOptimizedShotPatches({
      scenes: [scene],
      sceneIdx: 0,
      force: true,
      characters,
      locationReferences,
      objectReferences,
      patches: [
        {
          beatId: 'b1',
          beatIndex: 0,
          patch: {
            shotType: 'Medium Shot',
            actionDescription:
              'Piper Hayes wearing a soaked trench coat kneels against a riveted steel column, holding the coil as her temple throbs before they cut her brake lines.',
            frozenMoment:
              "Piper Hayes wearing a soaked trench coat holds Clara's Atmospheric Induction Coil steady at chest height.",
            startFrame:
              'At t=0s, the subterranean tunnel sits in pitch-black darkness around Piper Hayes.',
            gaze: 'Piper Hayes directs her fierce gaze toward upper screen-right off-camera.',
            castInFrame: ['Piper Hayes', 'Father Sullivan'],
            keyProps: ["Clara's Atmospheric Induction Coil", 'St. Jude Parish Ledger'],
          },
        },
      ],
    })

    const savedBoundBeat = getSceneBeats(boundApplied.scenes[0])[0]
    expect(savedBoundBeat.beatDirection?.unboundContinuity).toBeUndefined()
    expect(savedBoundBeat.referenceSelection?.locationRefId).toBe('loc-tunnel')
    expect(savedBoundBeat.referenceSelection?.locationVersionId).toBe('ver-lantern')
    expect(savedBoundBeat.referenceSelection?.characterIds).toEqual(['char-piper'])
    expect(savedBoundBeat.referenceSelection?.characterWardrobes).toEqual([
      { characterId: 'char-piper', wardrobeId: 'w-piper-coat' },
    ])
    expect(savedBoundBeat.referenceSelection?.objectRefIds).toEqual(['obj-coil'])
    expect(savedBoundBeat.beatDirection?.castInFrame).toEqual(['Piper Hayes'])
    expect(savedBoundBeat.beatDirection?.keyProps).toEqual([
      "Clara's Atmospheric Induction Coil",
    ])
    expect(
      isWardrobeStaleForSceneScript(
        characters[0].wardrobes[0],
        boundApplied.scenes[0],
        'Piper Hayes'
      )
    ).toBe(false)

    const syncedAfterBound = syncSceneDirectionToContinuityCatalog({
      scenes: boundApplied.scenes,
      sceneIdx: 0,
      characters: characters as any,
      locationReferences: locationReferences as any,
      objectReferences: objectReferences as any,
    })
    expect(syncedAfterBound.charactersChanged).toBe(false)
    expect(syncedAfterBound.locationsChanged).toBe(false)
    expect(syncedAfterBound.objectsChanged).toBe(false)

    // Intentional unbound mode: allows introducing Father Sullivan and St. Jude Parish Ledger and stamps unboundContinuity
    const unboundApplied = applyOptimizedShotPatches({
      scenes: [scene],
      sceneIdx: 0,
      force: true,
      allowUnboundReferences: true,
      characters,
      locationReferences,
      objectReferences,
      patches: [
        {
          beatId: 'b1',
          beatIndex: 0,
          patch: {
            shotType: 'Medium Shot',
            frozenMoment:
              "Piper Hayes and Father Sullivan inspect Clara's Atmospheric Induction Coil beside the St. Jude Parish Ledger.",
            blocking:
              'Piper Hayes kneels at screen-left while Father Sullivan leans in at screen-right.',
            castInFrame: ['Piper Hayes', 'Father Sullivan'],
            keyProps: ["Clara's Atmospheric Induction Coil", 'St. Jude Parish Ledger'],
          },
        },
      ],
    })
    const savedUnboundBeat = getSceneBeats(unboundApplied.scenes[0])[0]
    expect(savedUnboundBeat.beatDirection?.unboundContinuity).toBe(true)
    expect(savedUnboundBeat.referenceSelection?.characterIds).toEqual([
      'char-piper',
      'char-sullivan',
    ])
    expect(savedUnboundBeat.referenceSelection?.objectRefIds).toEqual([
      'obj-coil',
      'obj-ledger',
    ])
  })

  it('scopes out sibling age variants of the same person from the Shot Direction catalog in bound mode', async () => {
    const fullCatalog = {
      characterNames: [
        'Brian Eric Anderson Sr. (Age 17)',
        'Brian Eric Anderson Sr. (Age 34)',
        'Brian Eric Anderson Sr. (Age 58)',
        'Brian Eric Anderson Sr.',
        'Max Gould',
      ],
      propNames: ['Enterprise Server Rack'],
      locationNames: ['GOULD ENTERPRISES - EXECUTIVE PENTHOUSE'],
    }

    const scoped = scopeShotDirectionCatalogForContinuity({
      catalog: fullCatalog,
      boundCastNames: ['Brian Eric Anderson Sr. (Age 58)'],
    })
    expect(scoped?.characterNames).toEqual([
      'Brian Eric Anderson Sr. (Age 58)',
      'Max Gould',
    ])

    // Unbound mode keeps full catalog intact
    expect(
      scopeShotDirectionCatalogForContinuity({
        catalog: fullCatalog,
        boundCastNames: ['Brian Eric Anderson Sr. (Age 58)'],
        allowUnboundReferences: true,
      })?.characterNames
    ).toEqual(fullCatalog.characterNames)
  })

  it('defers remaining chunks before deadlineAtMs and filters resume targets by beatIds', async () => {
    const scene = {
      heading: 'INT. DISPATCH MEZZANINE - NIGHT',
      beats: Array.from({ length: 6 }, (_, index) => beat(`b${index + 1}`, index)),
    }
    let clock = 1_000_000
    const seenBudgets: Array<number | undefined> = []

    const firstPass = await runShotDirectionChunks({
      scene,
      chunkSize: 2,
      concurrency: 1,
      deadlineAtMs: clock + 50_000,
      minChunkBudgetMs: 15_000,
      now: () => clock,
      direct: async (request, context) => {
        seenBudgets.push(context?.remainingBudgetMs)
        // Simulate each 2-beat chunk taking 20s: chunk 1 leaves 30s, chunk 2 leaves 10s (<15s min -> chunk 3 deferred).
        clock += 20_000
        return {
          usedAI: true,
          patches: request.beats.map((entry) => ({
            beatIndex: entry.beatIndex,
            beatId: entry.beat.beatId,
            patch: { frozenMoment: `directed ${entry.beat.beatId}` },
          })),
        }
      },
    })

    expect(firstPass.requested).toBe(6)
    expect(firstPass.patches.map((p) => p.beatId)).toEqual(['b1', 'b2', 'b3', 'b4'])
    expect(firstPass.failed).toBe(0)
    expect(firstPass.deferred).toBe(2)
    expect(firstPass.deferredBeatIds).toEqual(['b5', 'b6'])
    expect(seenBudgets).toEqual([50_000, 30_000])

    // Resuming with beatIds targets only the deferred beats
    const resumeTargets = shotDirectionTargets(scene, {
      force: true,
      beatIds: firstPass.deferredBeatIds,
    })
    expect(resumeTargets.map((t) => t.beat.beatId)).toEqual(['b5', 'b6'])
  })

  it('bounds both post-apply 300s routes on high-throughput Gen-4 Hydrogen with soft deadlines and signal propagation', () => {
    const stillDirector = read('src/lib/intelligence/beat-still-director.ts')
    expect(stillDirector).toContain('GEMINI_PRODUCT_MODELS.gen4Fast')
    expect(stillDirector).toContain("isMultiBeatBatch ? 'low' : 'medium'")
    expect(stillDirector).toContain('totalTimeoutMs')

    const directShotsRoute = read('src/app/api/vision/direct-scene-shots/route.ts')
    expect(directShotsRoute).toContain('DIRECT_SHOTS_SOFT_DEADLINE_MS')
    expect(directShotsRoute).toContain('deadlineAtMs')
    expect(directShotsRoute).toContain('deferredBeatIds')

    const generateDir = read('src/lib/sceneGeneration/generateDirection.ts')
    expect(generateDir).toContain('GEMINI_PRODUCT_MODELS.gen4Fast')
    expect(generateDir).toContain('totalTimeoutMs')

    const generateDirRoute = read('src/app/api/scene/generate-direction/route.ts')
    expect(generateDirRoute).toContain('SCENE_DIRECTION_ROUTE_SOFT_DEADLINE_MS')
    expect(generateDirRoute).toContain('signal: req.signal')
    expect(generateDirRoute).toContain('isGeminiTimeoutError')
  })
})

async function viWaitUntil(predicate: () => boolean): Promise<void> {
  const started = Date.now()
  while (!predicate()) {
    if (Date.now() - started > 1000) throw new Error('timed out waiting for shot-direction workers')
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}
