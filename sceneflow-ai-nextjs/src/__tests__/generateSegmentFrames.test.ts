import { describe, expect, it, vi } from 'vitest'

vi.mock('@/models/Project', () => ({
  default: {
    belongsTo: vi.fn(),
    hasMany: vi.fn(),
    findByPk: vi.fn(),
  },
}))
vi.mock('@/lib/auth', () => ({ authOptions: {} }))
vi.mock('@/lib/credits/meteredGateway', () => ({
  executeMeteredProviderCall: vi.fn(),
}))
vi.mock('../../config/database', () => ({
  ensureDatabaseConnection: vi.fn(),
}))
vi.mock('@/lib/kling/generateKlingOmniStill', () => ({
  generateKlingOmniStill: vi.fn(),
}))

import {
  resolveEndFrameEditReferenceImage,
  resolveStartFrameGenerationPlan,
} from '@/app/api/production/generate-segment-frames/route'

const PREVIZ_URL = 'https://example.com/previz-beat-1.jpg'

describe('resolveStartFrameGenerationPlan', () => {
  it('skips start regeneration for both when Pre-Vis URL is provided', () => {
    const plan = resolveStartFrameGenerationPlan({
      frameType: 'both',
      providedStartFrameUrl: PREVIZ_URL,
    })
    expect(plan.skipStartGeneration).toBe(true)
    expect(plan.preservedStartUrl).toBe(PREVIZ_URL)
  })

  it('skips start regeneration for start-only when Pre-Vis URL is provided', () => {
    const plan = resolveStartFrameGenerationPlan({
      frameType: 'start',
      providedStartFrameUrl: PREVIZ_URL,
    })
    expect(plan.skipStartGeneration).toBe(true)
  })

  it('regenerates start when forceRegenerateStart is true', () => {
    const plan = resolveStartFrameGenerationPlan({
      frameType: 'start',
      providedStartFrameUrl: PREVIZ_URL,
      forceRegenerateStart: true,
    })
    expect(plan.skipStartGeneration).toBe(false)
  })

  it('does not skip when generating end-only', () => {
    const plan = resolveStartFrameGenerationPlan({
      frameType: 'end',
      providedStartFrameUrl: PREVIZ_URL,
    })
    expect(plan.skipStartGeneration).toBe(false)
    expect(plan.preservedStartUrl).toBe(PREVIZ_URL)
  })

  it('does not skip when no Pre-Vis URL exists', () => {
    const plan = resolveStartFrameGenerationPlan({
      frameType: 'both',
    })
    expect(plan.skipStartGeneration).toBe(false)
    expect(plan.preservedStartUrl).toBeUndefined()
  })

  it('does not skip start copy when continuous mode explicitly copies previousEndFrameUrl even if a Pre-Vis still exists', () => {
    const plan = resolveStartFrameGenerationPlan({
      frameType: 'both',
      providedStartFrameUrl: PREVIZ_URL,
      startTransitionMode: 'continuous',
      previousEndFrameUrl: 'https://example.com/prev-shot-end.png',
    })
    expect(plan.skipStartGeneration).toBe(false)
  })
})

describe('resolveEndFrameEditReferenceImage', () => {
  it('omits identity portrait even when characters have reference URLs', () => {
    const ref = resolveEndFrameEditReferenceImage({
      characters: [
        { name: 'Sarah', referenceUrl: 'https://example.com/sarah-headshot.jpg' } as {
          referenceUrl?: string
        },
      ],
      startFrameReference: 'https://example.com/start-frame.jpg',
    })
    expect(ref).toBeUndefined()
  })
})
