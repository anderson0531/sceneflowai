import { describe, expect, it } from 'vitest'
import {
  extensionCountForSpokenSeconds,
  planContinuousDialogueBeat,
  planVeoExtensionChain,
  totalVideoSecondsForChain,
  VEO_EXTENSION_DELTA_SEC,
  VEO_SPOKEN_CHUNK_SEC,
} from '@/lib/scene/veoExtensionChain'

describe('veoExtensionChain', () => {
  it('returns 0 extensions for dialogue within 12s spoken chunk (single 15s Omni clip)', () => {
    expect(extensionCountForSpokenSeconds(8)).toBe(0)
    expect(extensionCountForSpokenSeconds(10)).toBe(0)
    expect(extensionCountForSpokenSeconds(12)).toBe(0)
  })

  it('returns 1 extension for spoken just over 12s', () => {
    expect(extensionCountForSpokenSeconds(13)).toBe(1)
    expect(extensionCountForSpokenSeconds(15)).toBe(1)
  })

  it('plans 1 extension for ~15s spoken (15s initial REF + 10s EXT)', () => {
    expect(extensionCountForSpokenSeconds(15)).toBe(1)
    const plan = planVeoExtensionChain(15, ['first chunk', 'second chunk'])
    expect(plan.extensionCount).toBe(1)
    expect(plan.parts).toHaveLength(2)
    expect(plan.parts[0].method).toBe('REF')
    expect(plan.parts[0].requestedDurationSeconds).toBe(15)
    expect(plan.parts[1].method).toBe('EXT')
    expect(plan.parts[1].requestedDurationSeconds).toBe(10)
    expect(plan.parts[1].chainMethod).toBe('extension')
    expect(plan.totalVideoSeconds).toBe(12 + VEO_EXTENSION_DELTA_SEC)
  })

  it('plans multiple extensions for ~30s spoken', () => {
    expect(extensionCountForSpokenSeconds(30)).toBe(2)
    const plan = planVeoExtensionChain(29)
    expect(plan.parts).toHaveLength(3)
    expect(plan.parts.filter((p) => p.method === 'EXT')).toHaveLength(2)
    expect(plan.totalVideoSeconds).toBe(12 + 2 * VEO_EXTENSION_DELTA_SEC)
  })

  it('uses extension chain when spoken exceeds 12s chunk', () => {
    const plan = planVeoExtensionChain(14)
    expect(plan.usesExtensionChain).toBe(true)
    expect(plan.parts).toHaveLength(2)
    expect(plan.parts[0].method).toBe('REF')
  })

  it('single 15s part for 12s or less (eliminates short split EXT chains)', () => {
    const plan = planVeoExtensionChain(10)
    expect(plan.usesExtensionChain).toBe(false)
    expect(plan.parts).toHaveLength(1)
    expect(plan.parts[0].method).toBe('REF')
    expect(plan.parts[0].requestedDurationSeconds).toBe(15)
  })

  it('totalVideoSecondsForChain matches initial + extensions', () => {
    expect(totalVideoSecondsForChain(6, 1)).toBe(6 + VEO_EXTENSION_DELTA_SEC)
    expect(totalVideoSecondsForChain(10, 3)).toBe(10 + 3 * VEO_EXTENSION_DELTA_SEC)
  })

  it('planContinuousDialogueBeat uses extension chain for long line', () => {
    const longLine =
      'We have to move now before they find us at the warehouse loading dock tonight. '.repeat(3)
    const plan = planContinuousDialogueBeat(longLine)
    expect(plan.usesExtensionChain).toBe(true)
    expect(plan.parts.length).toBeGreaterThan(1)
    expect(plan.parts[0].excerpt.length).toBeGreaterThan(0)
  })

  it('planContinuousDialogueBeat respects spokenSeconds override', () => {
    const shortLine = 'Hello.'
    const plan = planContinuousDialogueBeat(shortLine, { spokenSeconds: 14 })
    expect(plan.usesExtensionChain).toBe(true)
    expect(plan.extensionCount).toBeGreaterThan(0)
  })

  it('respects preferFtv on initial part and caps FTV request to 10s API limit', () => {
    const plan = planVeoExtensionChain(15, ['a', 'b'], { preferFtv: true })
    expect(plan.parts[0].method).toBe('FTV')
    expect(plan.parts[0].requestedDurationSeconds).toBe(10)
  })

  it('caps extension count at API max', () => {
    const count = extensionCountForSpokenSeconds(200)
    expect(count).toBeLessThanOrEqual(20)
  })

  it('spoken chunk constant is 12 seconds (extension split threshold inside 15s clip)', () => {
    expect(VEO_SPOKEN_CHUNK_SEC).toBe(12)
  })
})
