import { describe, expect, it } from 'vitest'
import {
  allocateUniqueReferenceId,
  repairDuplicateReferenceIds,
} from '@/lib/vision/dedupeReferenceIds'
import { buildVisionPhaseContinuityFromVariant } from '@/lib/blueprint/blueprintContinuity'
import { mergeVisionPhaseReferences } from '@/lib/projects/mergeVisionPhaseReferences'
import { mergeVisualReferences } from '@/lib/vision/hydrateVisionProjectImages'
import { updateObjectReferenceInList } from '@/lib/vision/updateObjectReference'
import type { VisualReference } from '@/types/visionReferences'

describe('duplicate prop reference ID prevention & self-healing', () => {
  const synchroscopeDesc =
    "A vintage 1910 cast-iron and beveled-glass Westinghouse synchroscope meter with a balanced brass pointer that sweeps across a dial face marked 'SLOW' and 'FAST' — Significance: The critical instrument Nadia and Marcus monitor in Beat 13."
  const dressingStoneDesc =
    "Mateo's vintage trade kit: precision spring-steel feeler blades and a curved abrasive stone used to manually re-dress grooved copper slip rings."

  it('prevents positional prop-bp-1 collision in buildVisionPhaseContinuityFromVariant across blueprint revisions', () => {
    const existingVisionPhase = {
      characters: [],
      references: {
        sceneReferences: [],
        locationReferences: [],
        objectReferences: [
          {
            id: 'prop-bp-1',
            type: 'object',
            name: 'Mechanical Synchroscope & Rotary Tie-Breaker Dial',
            description: synchroscopeDesc,
            imageUrl: 'https://cdn.example/synchroscope.png',
          },
        ],
      },
    }

    // Revised Blueprint puts a brand-new prop at index 0 without an id
    const revisedVariant = {
      character_descriptions: [],
      scene_descriptions: [],
      prop_descriptions: [
        {
          name: 'Silicon-Carbide Commutator Dressing Stone & Feeler Gauges',
          category: 'prop',
          description: dressingStoneDesc,
          importance: 'high',
        },
      ],
    }

    const result = buildVisionPhaseContinuityFromVariant(
      revisedVariant,
      existingVisionPhase
    )

    expect(result.references.objectReferences).toHaveLength(2)
    const ids = result.references.objectReferences.map((o) => o.id)
    expect(new Set(ids).size).toBe(2)

    const synchro = result.references.objectReferences.find((o) =>
      o.name.includes('Mechanical Synchroscope')
    )!
    const stone = result.references.objectReferences.find((o) =>
      o.name.includes('Silicon-Carbide')
    )!
    expect(synchro.id).toBe('prop-bp-1')
    expect(synchro.imageUrl).toBe('https://cdn.example/synchroscope.png')
    expect(stone.id).not.toBe('prop-bp-1')
    expect(stone.imageUrl).toBe('')
  })

  it('prevents duplicate explicit IDs from colliding across characters, locations, and props', () => {
    const used = new Set<string>(['prop-bp-1'])
    const first = allocateUniqueReferenceId('prop-bp-1', used, 'prop-bp-1', 'Dressing Stone')
    const second = allocateUniqueReferenceId('prop-bp-1', used, 'prop-bp-2', 'Dressing Stone')
    expect(first).toBe('prop-bp-1--dressing-stone')
    expect(second).toBe('prop-bp-1--dressing-stone-2')
  })

  it('deterministically repairs already-corrupted duplicate prop IDs and clears the cloned image on the second prop', () => {
    const corrupted: VisualReference[] = [
      {
        id: 'prop-bp-1',
        type: 'object',
        name: 'Mechanical Synchroscope & Rotary Tie-Breaker Dial',
        description: synchroscopeDesc,
        imageUrl: 'https://cdn.example/synchroscope.png',
      },
      {
        id: 'prop-bp-1',
        type: 'object',
        name: 'Silicon-Carbide Commutator Dressing Stone & Feeler Gauges',
        description: dressingStoneDesc,
        imageUrl: 'https://cdn.example/synchroscope.png',
      },
    ]

    const firstPass = repairDuplicateReferenceIds(corrupted, { fallbackPrefix: 'prop' })
    const secondPass = repairDuplicateReferenceIds(corrupted, { fallbackPrefix: 'prop' })

    expect(firstPass.repaired).toBe(true)
    expect(firstPass.reassigned).toHaveLength(1)
    expect(firstPass.reassigned[0].clearedClonedImage).toBe(true)

    // First prop keeps original ID and image
    expect(firstPass.rows[0].id).toBe('prop-bp-1')
    expect(firstPass.rows[0].imageUrl).toBe('https://cdn.example/synchroscope.png')

    // Second prop gets deterministic unique ID and clears the mistakenly cloned image
    expect(firstPass.rows[1].id).toBe(secondPass.rows[1].id)
    expect(firstPass.rows[1].id).not.toBe('prop-bp-1')
    expect(firstPass.rows[1].imageUrl).toBe('')

    // Updating the second prop's image no longer touches the first prop
    const updated = updateObjectReferenceInList(firstPass.rows, firstPass.rows[1].id, {
      imageUrl: 'https://cdn.example/dressing-stone.png',
    })
    expect(updated[0].imageUrl).toBe('https://cdn.example/synchroscope.png')
    expect(updated[1].imageUrl).toBe('https://cdn.example/dressing-stone.png')
  })

  it('prevents cross-contamination in mergeVisionPhaseReferences when existing DB rows had duplicate IDs', () => {
    const existingCorrupted = {
      objectReferences: [
        {
          id: 'prop-bp-1',
          type: 'object',
          name: 'Mechanical Synchroscope & Rotary Tie-Breaker Dial',
          imageUrl: 'https://cdn.example/synchroscope.png',
        },
        {
          id: 'prop-bp-1',
          type: 'object',
          name: 'Silicon-Carbide Commutator Dressing Stone & Feeler Gauges',
          imageUrl: 'https://cdn.example/synchroscope.png',
        },
      ],
    }

    const repairedClient = repairDuplicateReferenceIds(
      existingCorrupted.objectReferences,
      { fallbackPrefix: 'prop' }
    ).rows
    const incomingWithNewStoneImage = repairedClient.map((row, idx) =>
      idx === 1 ? { ...row, imageUrl: 'https://cdn.example/dressing-stone.png' } : row
    )

    const merged = mergeVisionPhaseReferences(existingCorrupted, {
      objectReferences: incomingWithNewStoneImage,
      replaceObjectReferences: true,
    })

    expect(merged.objectReferences).toHaveLength(2)
    expect(merged.objectReferences![0].id).toBe('prop-bp-1')
    expect(merged.objectReferences![0].imageUrl).toBe('https://cdn.example/synchroscope.png')
    expect(merged.objectReferences![1].id).not.toBe('prop-bp-1')
    expect(merged.objectReferences![1].imageUrl).toBe('https://cdn.example/dressing-stone.png')
  })

  it('keeps distinct prop images separate during lite-to-full hydration', () => {
    const lite: VisualReference[] = [
      {
        id: 'prop-bp-1',
        type: 'object',
        name: 'Mechanical Synchroscope & Rotary Tie-Breaker Dial',
        imageUrl: 'deferred',
      },
      {
        id: 'prop-bp-1',
        type: 'object',
        name: 'Silicon-Carbide Commutator Dressing Stone & Feeler Gauges',
        imageUrl: 'deferred',
      },
    ]
    const full: VisualReference[] = [
      {
        id: 'prop-bp-1',
        type: 'object',
        name: 'Mechanical Synchroscope & Rotary Tie-Breaker Dial',
        imageUrl: 'https://cdn.example/synchroscope.png',
      },
      {
        id: 'prop-bp-1',
        type: 'object',
        name: 'Silicon-Carbide Commutator Dressing Stone & Feeler Gauges',
        imageUrl: 'https://cdn.example/synchroscope.png',
      },
    ]

    const hydrated = mergeVisualReferences(lite, full)
    expect(hydrated).toHaveLength(2)
    expect(hydrated[0].id).toBe('prop-bp-1')
    expect(hydrated[0].imageUrl).toBe('https://cdn.example/synchroscope.png')
    expect(hydrated[1].id).not.toBe('prop-bp-1')
    expect(hydrated[1].imageUrl).toBeUndefined()
  })

  it('is a zero-cost no-op when all IDs are already unique', () => {
    const clean: VisualReference[] = [
      { id: 'prop-1', type: 'object', name: 'A', imageUrl: 'https://cdn.example/same.png' },
      { id: 'prop-2', type: 'object', name: 'B', imageUrl: 'https://cdn.example/same.png' },
    ]
    const res = repairDuplicateReferenceIds(clean)
    expect(res.repaired).toBe(false)
    expect(res.rows).toBe(clean)
  })
})
