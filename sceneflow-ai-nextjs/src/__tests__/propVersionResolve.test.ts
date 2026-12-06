import { describe, expect, it } from 'vitest'
import type { VisualReference } from '@/types/visionReferences'
import {
  appendDirectedPropVersion,
  buildPropVariationPrompt,
  objectReferenceForGeneration,
  patchPropVersion,
  removePropVersion,
  resolveAnchorForPropVersion,
  resolvePropVersionForBeat,
  sortPropVersionsChronologically,
  withStaleDownstreamPropVersionsAfterVersionChange,
  withStalePropVersionsAfterBaseChange,
} from '@/lib/vision/propVersionResolve'
import {
  countObjectAgentItems,
  formatReferenceActionCue,
  objectReferenceActions,
  summarizeLibraryRequiredActions,
} from '@/lib/vision/libraryKindAgents'
import { resolveVerifiedBeatRefsForApi } from '@/lib/vision/beatFrameGenerationContext'
import { resolveBeatVideoReferences } from '@/lib/vision/resolveBeatVideoReferences'
import {
  planReferenceExpressItems,
  shouldIncludeNestedStills,
} from '@/lib/vision/referenceExpress/planItems'

const baseCompass: VisualReference = {
  id: 'prop-compass',
  type: 'object',
  name: 'Brass Compass',
  description: 'Antique pocket brass compass with ivory dial',
  category: 'prop',
  importance: 'critical',
  dimensions: '3-inch diameter pocket brass compass',
  imageUrl: 'https://cdn.example/compass-base.png',
  versions: [
    {
      id: 'ver-burned',
      name: 'Charred & Shattered',
      stateNotes: 'Glass face completely shattered and brass rim blackened by fire',
      sceneNumbers: [5],
      appliesFrom: { sceneNumber: 5, beatIndex: 0, beatId: 's5-b0' },
      imageUrl: 'https://cdn.example/compass-burned.png',
      createdAt: '2026-01-02T00:00:00.000Z',
    },
    {
      id: 'ver-cracked',
      name: 'Cracked Glass',
      stateNotes: 'Diagonal hairline crack across the glass face',
      sceneNumbers: [2],
      appliesFrom: { sceneNumber: 2, beatIndex: 1, beatId: 's2-b1' },
      imageUrl: 'https://cdn.example/compass-cracked.png',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ],
}

describe('propVersionResolve', () => {
  it('sorts variations chronologically by appliesFrom beat position', () => {
    const sorted = sortPropVersionsChronologically(baseCompass.versions || [])
    expect(sorted.map((v) => v.id)).toEqual(['ver-cracked', 'ver-burned'])
  })

  it('anchors Step 1 to Base and Step 2 to Step 1 when Step 1 is drawn', () => {
    const step1 = resolveAnchorForPropVersion(baseCompass, 'ver-cracked')
    expect(step1.stepIndex).toBe(0)
    expect(step1.anchorLabel).toBe('Base')
    expect(step1.anchorImageUrl).toBe('https://cdn.example/compass-base.png')
    expect(step1.anchoredToPreviousVersion).toBe(false)

    const step2 = resolveAnchorForPropVersion(baseCompass, 'ver-burned')
    expect(step2.stepIndex).toBe(1)
    expect(step2.anchorLabel).toBe('Step 1 (Cracked Glass)')
    expect(step2.anchorImageUrl).toBe('https://cdn.example/compass-cracked.png')
    expect(step2.anchoredToPreviousVersion).toBe(true)
  })

  it('falls back to Base anchor for Step 2 when Step 1 has no image yet', () => {
    const undrawnStep1 = patchPropVersion(baseCompass, 'ver-cracked', {
      imageUrl: '',
    })
    const step2 = resolveAnchorForPropVersion(undrawnStep1, 'ver-burned')
    expect(step2.anchorLabel).toBe('Base')
    expect(step2.anchorImageUrl).toBe('https://cdn.example/compass-base.png')
    expect(step2.anchoredToPreviousVersion).toBe(false)
  })

  it('resolves sticky-forward variations across scenes and beats', () => {
    // Before Scene 2 Beat 1 -> intact base
    expect(
      resolvePropVersionForBeat(baseCompass, { sceneNumber: 1, beatIndex: 0 })
    ).toBeUndefined()
    expect(
      resolvePropVersionForBeat(baseCompass, { sceneNumber: 2, beatIndex: 0 })
    ).toBeUndefined()

    // At Scene 2 Beat 1 -> Cracked Glass
    expect(
      resolvePropVersionForBeat(baseCompass, { sceneNumber: 2, beatIndex: 1 })?.id
    ).toBe('ver-cracked')

    // Sticky-forward in Scene 4 -> still Cracked Glass
    expect(
      resolvePropVersionForBeat(baseCompass, { sceneNumber: 4, beatIndex: 2 })?.id
    ).toBe('ver-cracked')

    // Scene 5 Beat 0 -> Charred & Shattered
    expect(
      resolvePropVersionForBeat(baseCompass, { sceneNumber: 5, beatIndex: 0 })?.id
    ).toBe('ver-burned')

    // Scene 7 -> stays Charred & Shattered
    expect(
      resolvePropVersionForBeat(baseCompass, { sceneNumber: 7, beatIndex: 1 })?.id
    ).toBe('ver-burned')
  })

  it('swaps imageUrl and enriches description in objectReferenceForGeneration', () => {
    const scene1 = objectReferenceForGeneration(baseCompass, {
      sceneNumber: 1,
      beatIndex: 0,
    })
    expect(scene1.imageUrl).toBe('https://cdn.example/compass-base.png')
    expect(scene1.boundVersionId).toBeUndefined()

    const scene3 = objectReferenceForGeneration(baseCompass, {
      sceneNumber: 3,
      beatIndex: 0,
    })
    expect(scene3.imageUrl).toBe('https://cdn.example/compass-cracked.png')
    expect(scene3.boundVersionId).toBe('ver-cracked')
    expect(scene3.description).toContain('Cracked Glass')
    expect(scene3.description).toContain('hairline crack')
  })

  it('falls back to base image when an applicable variation is undrawn', () => {
    const draftOnly = patchPropVersion(baseCompass, 'ver-cracked', {
      imageUrl: '',
    })
    const scene3 = objectReferenceForGeneration(draftOnly, {
      sceneNumber: 3,
      beatIndex: 0,
    })
    expect(scene3.imageUrl).toBe('https://cdn.example/compass-base.png')
    expect(scene3.boundVersionId).toBeUndefined()
  })

  it('marks downstream drawn variations stale when Base or earlier variation changes', () => {
    const afterBase = withStalePropVersionsAfterBaseChange(baseCompass)
    expect(afterBase.versions?.every((v) => v.needsImageRegen)).toBe(true)

    const afterStep1 = withStaleDownstreamPropVersionsAfterVersionChange(
      baseCompass,
      'ver-cracked'
    )
    const cracked = afterStep1.versions?.find((v) => v.id === 'ver-cracked')
    const burned = afterStep1.versions?.find((v) => v.id === 'ver-burned')
    expect(cracked?.needsImageRegen).toBeFalsy()
    expect(burned?.needsImageRegen).toBe(true)
  })

  it('supports appending and removing variations cleanly', () => {
    const { prop: appended, version } = appendDirectedPropVersion(
      { ...baseCompass, versions: [] },
      {
        name: 'Open Dial',
        stateNotes: 'Brass lid flipped open revealing glowing needle',
        appliesFrom: { sceneNumber: 3, beatIndex: 0 },
      }
    )
    expect(appended.versions).toHaveLength(1)
    expect(version.needsImageRegen).toBe(true)

    const prompt = buildPropVariationPrompt(appended, version, {
      anchorLabel: 'Base',
      anchoredToPreviousVersion: false,
    })
    expect(prompt).toContain('Brass Compass')
    expect(prompt).toContain('Open Dial')
    expect(prompt).toContain('Brass lid flipped open')

    const removed = removePropVersion(appended, version.id)
    expect(removed.versions).toBeUndefined()
  })
})

describe('objectReferenceActions & library summary with prop variations', () => {
  it('computes stoplight tones (ready / attention / action) for props with variations', () => {
    // All drawn and current -> green ready
    expect(objectReferenceActions(baseCompass).tone).toBe('ready')

    // Drawn variation marked stale -> amber attention
    const staleProp = patchPropVersion(baseCompass, 'ver-burned', {
      needsImageRegen: true,
    })
    const staleSummary = objectReferenceActions(staleProp)
    expect(staleSummary.tone).toBe('attention')
    expect(formatReferenceActionCue(staleSummary.primary!)).toBe(
      'Changed · Charred & Shattered'
    )

    // Missing variation image -> red action
    const missingVarProp = patchPropVersion(baseCompass, 'ver-cracked', {
      imageUrl: '',
    })
    const missingSummary = objectReferenceActions(missingVarProp)
    expect(missingSummary.tone).toBe('action')
    expect(formatReferenceActionCue(missingSummary.primary!)).toBe(
      'Missing · Cracked Glass'
    )
  })

  it('counts pending prop variations in countObjectAgentItems and summarizeLibraryRequiredActions', () => {
    const staleProp = patchPropVersion(baseCompass, 'ver-burned', {
      needsImageRegen: true,
    })
    expect(countObjectAgentItems([staleProp])).toBe(1)

    const libSummary = summarizeLibraryRequiredActions({
      characters: [{ type: 'lead', name: 'Mira', referenceImage: 'https://cdn/mira.png' }],
      locationReferences: [{ location: 'FOYER', imageUrl: 'https://cdn/foyer.png' }],
      objectReferences: [staleProp],
    })
    expect(libSummary.primaryAction).toBe('object')
    expect(libSummary.reason).toBe('missing-object-versions')
    expect(libSummary.objectCount).toBe(1)
    expect(libSummary.objects).toEqual({
      missing: 0,
      missingVersions: 0,
      staleVersions: 1,
    })
    expect(libSummary.tabAttention.object).toBe('stale')
  })

  it('queues missing/stale prop variations in planReferenceExpressItems for Prop Agent', () => {
    expect(shouldIncludeNestedStills({ kinds: ['prop'] })).toBe(true)
    const missingVarProp = patchPropVersion(baseCompass, 'ver-cracked', {
      imageUrl: '',
    })
    const items = planReferenceExpressItems(
      {
        characters: [],
        locations: [],
        props: [missingVarProp],
      },
      ['prop'],
      { includeNestedStills: true }
    )
    // Missing Step 1 plus cascaded downstream Step 2
    expect(items.map((i) => ({ targetId: i.targetId, versionId: i.versionId }))).toEqual([
      { targetId: 'prop-compass', versionId: 'ver-cracked' },
      { targetId: 'prop-compass', versionId: 'ver-burned' },
    ])
  })
})

describe('downstream Stills & Video binding of active PropVersion', () => {
  const scene3 = {
    sceneNumber: 3,
    heading: 'INT. ARCHIVE - NIGHT',
    action: 'Mira inspects the Brass Compass closely.',
    beats: [
      {
        beatId: 's3-b0',
        kind: 'action',
        actionDescription: 'Mira holds up the Brass Compass.',
        referenceSelection: {
          characterIds: [],
          objectRefIds: ['prop-compass'],
          source: 'user',
          resolvedAt: '2026-01-01T00:00:00.000Z',
        },
      },
    ],
  }

  it('binds the active PropVersion in resolveVerifiedBeatRefsForApi (Stills)', () => {
    const resolved = resolveVerifiedBeatRefsForApi({
      beat: scene3.beats[0] as any,
      scene: scene3,
      sceneIndex: 2,
      projectCharacters: [],
      locationReferences: [],
      objectReferences: [baseCompass],
    })
    expect(resolved.objectReferences).toHaveLength(1)
    expect(resolved.objectReferences[0].imageUrl).toBe(
      'https://cdn.example/compass-cracked.png'
    )
    expect(resolved.objectReferences[0].boundVersionId).toBe('ver-cracked')
  })

  it('binds the active PropVersion in resolveBeatVideoReferences (Video)', () => {
    const videoRefs = resolveBeatVideoReferences({
      scene: scene3,
      beat: scene3.beats[0] as any,
      sceneIndex: 2,
      projectCharacters: [],
      locationReferences: [],
      objectReferences: [baseCompass],
    })
    expect(videoRefs.urlList).toContain('https://cdn.example/compass-cracked.png')
    expect(videoRefs.urlList).not.toContain('https://cdn.example/compass-base.png')
  })
})
