import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ReferenceExpressItem } from '@/lib/vision/referenceExpress/types'

type Row = {
  id: string
  user_id: string
  project_id: string
  job_type: string
  status: string
  progress: number
  payload: Record<string, unknown>
  result: Record<string, unknown> | null
  error: string | null
}

const ITEMS: ReferenceExpressItem[] = [
  { kind: 'cast', targetId: 'c1', label: 'Mira', sourceFingerprint: 'aaaa' },
  { kind: 'location', targetId: 'l1', label: 'Dockyard', sourceFingerprint: 'bbbb' },
]

/** Cast, then the contiguous non-cast tail the planner always produces. */
const WIDE_ITEMS: ReferenceExpressItem[] = [
  { kind: 'cast', targetId: 'c1', label: 'Mira', sourceFingerprint: 'aaaa' },
  { kind: 'location', targetId: 'l1', label: 'Dockyard', sourceFingerprint: 'bbbb' },
  { kind: 'location', targetId: 'l2', label: 'Bridge', sourceFingerprint: 'cccc' },
  { kind: 'prop', targetId: 'p1', label: 'Lantern', sourceFingerprint: 'dddd' },
]

let row: Row

vi.mock('@/models', () => ({}))

vi.mock('@/models/Project', () => ({ Project: { findByPk: vi.fn(async () => null) } }))

vi.mock('@/models/GenerationJob', () => ({
  default: {
    findByPk: vi.fn(async () => ({ ...row })),
    update: vi.fn(async (patch: Partial<Row>, options: { where: Record<string, unknown> }) => {
      if (options.where.status && options.where.status !== row.status) return [0]
      Object.assign(row, patch)
      return [1]
    }),
  },
}))

vi.mock('@/lib/jobs/jobService', () => ({
  notifyUser: vi.fn(async () => {}),
  updateGenerationJob: vi.fn(async (_jobId: string, patch: Partial<Row>) => {
    Object.assign(row, patch)
  }),
  patchGenerationJobPayload: vi.fn(
    async (_jobId: string, patch: Record<string, unknown>) => {
      row.payload = { ...row.payload, ...patch }
      return row.payload
    }
  ),
}))

vi.mock('@/lib/vision/referenceExpress/runItem', () => ({
  runReferenceExpressItem: vi.fn(),
}))

vi.mock('@/lib/vision/referenceExpress/catalogSync', () => ({
  runLocationCatalogSyncStep: vi.fn(),
}))

import GenerationJob from '@/models/GenerationJob'
import { notifyUser, updateGenerationJob } from '@/lib/jobs/jobService'
import { runReferenceExpressItem } from '@/lib/vision/referenceExpress/runItem'
import { runLocationCatalogSyncStep } from '@/lib/vision/referenceExpress/catalogSync'
import { runReferenceExpressStep } from '@/lib/jobs/referenceExpressWorker'
import { readReferenceExpressWorkerState } from '@/lib/jobs/referenceExpressWorkerState'
import { resolveReferenceExpressWindow } from '@/lib/vision/referenceExpress/window'

const mockRunItem = vi.mocked(runReferenceExpressItem)
const mockCatalogSync = vi.mocked(runLocationCatalogSyncStep)

const worker = () => readReferenceExpressWorkerState(row.payload)

const succeeded = (item: ReferenceExpressItem) =>
  ({
    kind: item.kind,
    targetId: item.targetId,
    label: item.label,
    status: 'succeeded',
    imageUrl: `https://cdn/${item.targetId}.png`,
  }) as const

let randomSpy: ReturnType<typeof vi.spyOn> | undefined

beforeEach(() => {
  vi.clearAllMocks()
  // Full jitter's short end is 0ms. Pin the ceiling so a 429 holds the cursor.
  randomSpy = vi.spyOn(Math, 'random').mockReturnValue(1)
  row = {
    id: 'job-1',
    user_id: 'user-1',
    project_id: 'project-1',
    job_type: 'reference_express',
    status: 'queued',
    progress: 0,
    payload: { items: ITEMS, itemCount: ITEMS.length },
    result: null,
    error: null,
  }
  mockRunItem.mockImplementation(async ({ item }) => succeeded(item))
})

afterEach(() => {
  randomSpy?.mockRestore()
})

describe('runReferenceExpressStep', () => {
  it('claims a queued job and seeds the cursor without generating anything', async () => {
    const outcome = await runReferenceExpressStep('job-1')

    expect(outcome).toEqual({ done: false, cursor: 0 })
    expect(row.status).toBe('processing')
    expect(mockRunItem).not.toHaveBeenCalled()
    expect(worker()).toMatchObject({ cursor: 0, attempt: 0, results: [] })
  })

  it('abandons a processing job whose worker state was lost', async () => {
    row.status = 'processing'

    expect(await runReferenceExpressStep('job-1')).toEqual({
      done: true,
      error: 'Reference worker state missing — cancel and start a new batch',
    })
    expect(mockRunItem).not.toHaveBeenCalled()
  })

  it('does not re-initialize a job another caller claimed first', async () => {
    // The claim is a conditional update, so the loser sees zero rows changed
    // while the winner has already moved the job on.
    vi.mocked(GenerationJob.update).mockImplementationOnce(async () => {
      row.status = 'processing'
      row.payload = {
        ...row.payload,
        _worker: {
          cursor: 1,
          attempt: 0,
          nextAttemptAt: null,
          results: [succeeded(ITEMS[0]!)],
          inFlightAt: null,
        },
      }
      return [0] as never
    })

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    // Picks up where the winner left off rather than restarting from zero.
    expect(mockRunItem).toHaveBeenCalledOnce()
    expect(mockRunItem.mock.calls[0]![0]!.item.targetId).toBe('l1')
    expect(row.result).toMatchObject({ total: 2, succeeded: 2 })
  })

  it('waits instead of restarting when the winner has not written state yet', async () => {
    vi.mocked(GenerationJob.update).mockResolvedValueOnce([0] as never)

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, inFlight: true })
    expect(mockRunItem).not.toHaveBeenCalled()
  })

  it('generates exactly one image per step and walks the cursor to completion', async () => {
    await runReferenceExpressStep('job-1')

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 1 })
    expect(mockRunItem).toHaveBeenCalledTimes(1)
    expect(mockRunItem.mock.calls[0]![0]!.item.targetId).toBe('c1')

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    expect(mockRunItem).toHaveBeenCalledTimes(2)
    expect(mockRunItem.mock.calls[1]![0]!.item.targetId).toBe('l1')

    expect(row.status).toBe('completed')
    expect(row.result).toMatchObject({ total: 2, succeeded: 2, failed: 0, staleCount: 0 })
    expect(notifyUser).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'job_completed' })
    )
  })

  it('holds the cursor and backs off when an item hits a rate limit', async () => {
    await runReferenceExpressStep('job-1')

    mockRunItem.mockRejectedValueOnce(Object.assign(new Error('rate limited'), { status: 429 }))
    const deferred = await runReferenceExpressStep('job-1')

    expect(deferred.cursor).toBe(0)
    expect(deferred.done).toBe(false)
    expect(deferred.retryInMs).toBeGreaterThan(0)

    // The item is still pending, so no result was recorded for it.
    expect(worker()).toMatchObject({ cursor: 0, attempt: 1, results: [] })
    expect(worker()?.nextAttemptAt).toBeTruthy()
  })

  it('refuses to start the retry before the backoff window elapses', async () => {
    await runReferenceExpressStep('job-1')
    mockRunItem.mockRejectedValueOnce(Object.assign(new Error('429'), { status: 429 }))
    await runReferenceExpressStep('job-1')

    const blocked = await runReferenceExpressStep('job-1')
    expect(blocked.retryInMs).toBeGreaterThan(0)
    expect(mockRunItem).toHaveBeenCalledTimes(1)
  })

  it('succeeds on the retry once the window passes, leaving no failure behind', async () => {
    await runReferenceExpressStep('job-1')
    mockRunItem.mockRejectedValueOnce(Object.assign(new Error('429'), { status: 429 }))
    await runReferenceExpressStep('job-1')

    row.payload = {
      ...row.payload,
      _worker: { ...worker(), nextAttemptAt: new Date(Date.now() - 1).toISOString() },
    }

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 1 })
    expect(worker()).toMatchObject({ cursor: 1, attempt: 0, nextAttemptAt: null })
    expect(worker()?.results).toEqual([
      expect.objectContaining({ targetId: 'c1', status: 'succeeded' }),
    ])
  })

  it('records a non-retryable failure and moves on instead of stalling the batch', async () => {
    await runReferenceExpressStep('job-1')

    mockRunItem.mockRejectedValueOnce(new Error('Prompt blocked by safety filters'))
    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 1 })

    expect(worker()?.results).toEqual([
      expect.objectContaining({
        targetId: 'c1',
        status: 'failed',
        error: 'Prompt blocked by safety filters',
      }),
    ])
    expect(row.status).toBe('processing')
  })

  it('gives up on an item after the attempt budget and finishes the run', async () => {
    await runReferenceExpressStep('job-1')

    const rateLimited = () => Object.assign(new Error('429'), { status: 429 })
    const clearBackoff = () => {
      row.payload = { ...row.payload, _worker: { ...worker(), nextAttemptAt: null } }
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      mockRunItem.mockRejectedValueOnce(rateLimited())
      await runReferenceExpressStep('job-1')
      clearBackoff()
    }

    expect(mockRunItem).toHaveBeenCalledTimes(3)
    expect(worker()).toMatchObject({ cursor: 1, attempt: 0 })
    expect(worker()?.results).toEqual([
      expect.objectContaining({ targetId: 'c1', status: 'failed' }),
    ])

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    expect(row.result).toMatchObject({ total: 2, succeeded: 1, failed: 1 })
  })

  it('yields to a live lease so two callers never generate the same image', async () => {
    await runReferenceExpressStep('job-1')
    row.payload = {
      ...row.payload,
      _worker: { ...worker(), inFlightAt: new Date().toISOString() },
    }

    expect(await runReferenceExpressStep('job-1')).toEqual({
      done: false,
      cursor: 0,
      inFlight: true,
    })
    expect(mockRunItem).not.toHaveBeenCalled()
  })

  it('reclaims an item whose lease expired mid-run', async () => {
    await runReferenceExpressStep('job-1')
    row.payload = {
      ...row.payload,
      _worker: {
        ...worker(),
        inFlightAt: new Date(Date.now() - 10 * 60 * 1000).toISOString(),
      },
    }

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 1 })
    expect(mockRunItem).toHaveBeenCalledOnce()
  })

  it('carries staleSource through to the run summary', async () => {
    await runReferenceExpressStep('job-1')
    mockRunItem.mockImplementation(async ({ item }) => ({
      ...succeeded(item),
      staleSource: true,
    }))

    await runReferenceExpressStep('job-1')
    await runReferenceExpressStep('job-1')

    expect(row.result).toMatchObject({ total: 2, succeeded: 2, staleCount: 2 })
    expect(notifyUser).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringContaining('changed while the batch ran'),
      })
    )
  })

  it('is a no-op once the job is terminal', async () => {
    row.status = 'cancelled'

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    expect(updateGenerationJob).not.toHaveBeenCalled()
  })

  it('fails a claimed job that has no items to work through', async () => {
    row.payload = { items: [] }

    const outcome = await runReferenceExpressStep('job-1')
    expect(outcome.done).toBe(true)
    expect(outcome.error).toBe('No references needed generation')
    expect(row.status).toBe('failed')
  })

  it('ignores jobs of another type', async () => {
    row.job_type = 'script_analysis'

    expect(await runReferenceExpressStep('job-1')).toEqual({
      done: true,
      error: 'Job not found',
    })
    expect(GenerationJob.update).not.toHaveBeenCalled()
  })

  it('starts a Location Agent catalog job even when no stills are planned yet', async () => {
    row.payload = { items: [], itemCount: 0, catalogSync: 'location' }

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 0 })
    expect(row.status).toBe('processing')
    expect(mockRunItem).not.toHaveBeenCalled()
    expect(mockCatalogSync).not.toHaveBeenCalled()
    expect(worker()).toMatchObject({
      cursor: 0,
      catalogSync: { status: 'pending', cursor: 0, locationIds: [] },
    })
  })

  it('appends set stills after catalog sync and then generates them', async () => {
    const still: ReferenceExpressItem = {
      kind: 'location',
      targetId: 'l1',
      versionId: 'v-door',
      label: 'Dockyard — Door gone',
      sourceFingerprint: 'vvvv',
    }
    row.payload = { items: [], itemCount: 0, catalogSync: 'location' }

    await runReferenceExpressStep('job-1')
    mockCatalogSync.mockResolvedValueOnce({
      kind: 'continue',
      catalogSync: { status: 'done', cursor: 1, locationIds: ['l1'] },
      items: [still],
    })

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 0 })
    expect(mockRunItem).not.toHaveBeenCalled()
    expect(row.payload.items).toEqual([still])
    expect(worker()?.catalogSync?.status).toBe('done')

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    expect(mockRunItem).toHaveBeenCalledOnce()
    expect(mockRunItem.mock.calls[0]![0]!.item).toEqual(still)
    expect(row.status).toBe('completed')
    expect(row.result).toMatchObject({ total: 1, succeeded: 1, nothingToGenerate: false })
  })

  it('completes cleanly when catalog sync finds nothing to generate', async () => {
    row.payload = { items: [], itemCount: 0, catalogSync: 'location' }

    await runReferenceExpressStep('job-1')
    mockCatalogSync.mockResolvedValueOnce({
      kind: 'nothing-to-generate',
      catalogSync: { status: 'done', cursor: 0, locationIds: [] },
    })

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    expect(mockRunItem).not.toHaveBeenCalled()
    expect(row.status).toBe('completed')
    expect(row.result).toMatchObject({ total: 0, nothingToGenerate: true })
    expect(notifyUser).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Location Agent finished',
        message: 'Locations already match the script — nothing to generate.',
      })
    )
  })
})

describe('resolveReferenceExpressWindow', () => {
  it('gives a cast item the step to itself', () => {
    expect(resolveReferenceExpressWindow(WIDE_ITEMS, 0, 3)).toBe(1)
  })

  it('batches the location and prop tail up to the cap', () => {
    expect(resolveReferenceExpressWindow(WIDE_ITEMS, 1, 3)).toBe(3)
    expect(resolveReferenceExpressWindow(WIDE_ITEMS, 1, 2)).toBe(2)
  })

  it('stops at the next cast item rather than mixing kinds', () => {
    const interleaved: ReferenceExpressItem[] = [
      WIDE_ITEMS[1]!,
      WIDE_ITEMS[0]!,
      WIDE_ITEMS[2]!,
    ]
    expect(resolveReferenceExpressWindow(interleaved, 0, 3)).toBe(1)
  })

  it('runs out at the end of the list', () => {
    expect(resolveReferenceExpressWindow(WIDE_ITEMS, 3, 3)).toBe(1)
    expect(resolveReferenceExpressWindow(WIDE_ITEMS, 4, 3)).toBe(0)
  })

  it('does not batch a location base with that location’s set version', () => {
    const mixed: ReferenceExpressItem[] = [
      { kind: 'location', targetId: 'l1', label: 'Dockyard', sourceFingerprint: 'b' },
      {
        kind: 'location',
        targetId: 'l1',
        versionId: 'v-door',
        label: 'Dockyard — Door',
        sourceFingerprint: 'v',
      },
    ]
    expect(resolveReferenceExpressWindow(mixed, 0, 2)).toBe(1)
    expect(resolveReferenceExpressWindow(mixed, 1, 2)).toBe(1)
  })

  it('batches wardrobe items across different characters while separating wardrobes of the same character', () => {
    const wardrobes: ReferenceExpressItem[] = [
      {
        kind: 'cast',
        targetId: 'c1',
        wardrobeId: 'w-c1-base',
        label: 'Mira — Default',
        sourceFingerprint: 'w1',
      },
      {
        kind: 'cast',
        targetId: 'c2',
        wardrobeId: 'w-c2-base',
        label: 'Bo — Default',
        sourceFingerprint: 'w2',
      },
      {
        kind: 'cast',
        targetId: 'c1',
        wardrobeId: 'w-c1-scene2',
        label: 'Mira — Scene 2',
        sourceFingerprint: 'w3',
      },
    ]
    // First two belong to c1 and c2 -> share window 1; third belongs to c1 -> starts window 2
    expect(resolveReferenceExpressWindow(wardrobes, 0, 6)).toBe(2)
    expect(resolveReferenceExpressWindow(wardrobes, 2, 6)).toBe(1)
  })
})

describe('runReferenceExpressStep concurrency', () => {
  const prevConcurrency = process.env.REFERENCE_EXPRESS_CONCURRENCY

  beforeEach(() => {
    process.env.REFERENCE_EXPRESS_CONCURRENCY = '2'
    row.payload = { items: WIDE_ITEMS, itemCount: WIDE_ITEMS.length }
  })

  afterEach(() => {
    if (prevConcurrency === undefined) delete process.env.REFERENCE_EXPRESS_CONCURRENCY
    else process.env.REFERENCE_EXPRESS_CONCURRENCY = prevConcurrency
  })

  it('draws the location and prop tail together but never alongside cast', async () => {
    await runReferenceExpressStep('job-1')

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 1 })
    expect(mockRunItem.mock.calls.map((call) => call[0]!.item.targetId)).toEqual(['c1'])

    // With REFERENCE_EXPRESS_CONCURRENCY=2, the three non-cast items take two more steps.
    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 3 })
    expect(mockRunItem.mock.calls.map((call) => call[0]!.item.targetId)).toEqual([
      'c1',
      'l1',
      'l2',
    ])

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    expect(row.result).toMatchObject({ total: 4, succeeded: 4 })
  })

  it('keeps results in item order even when the pool resolves out of order', async () => {
    await runReferenceExpressStep('job-1')
    await runReferenceExpressStep('job-1')

    mockRunItem.mockImplementation(async ({ item }) => {
      if (item.targetId === 'l1') await new Promise((resolve) => setTimeout(resolve, 5))
      return succeeded(item)
    })
    await runReferenceExpressStep('job-1')

    expect(worker()?.results.map((result) => result.targetId)).toEqual(['c1', 'l1', 'l2'])
  })

  /**
   * The whole point of holding partial window results: a 429 on one image used
   * to mean its siblings were redrawn on the retry, paying twice for work that
   * had already succeeded.
   */
  it('does not redraw the siblings of an item that hit a rate limit', async () => {
    await runReferenceExpressStep('job-1')
    await runReferenceExpressStep('job-1')
    mockRunItem.mockClear()

    mockRunItem.mockImplementation(async ({ item }) => {
      if (item.targetId === 'l2') {
        throw Object.assign(new Error('429'), { status: 429 })
      }
      return succeeded(item)
    })

    const deferred = await runReferenceExpressStep('job-1')
    expect(deferred).toMatchObject({ done: false, cursor: 1 })
    expect(deferred.retryInMs).toBeGreaterThan(0)
    expect(worker()).toMatchObject({ cursor: 1, attempt: 1 })
    // Only the cast window has been committed; l1 is held aside for the retry.
    expect(worker()?.results.map((result) => result.targetId)).toEqual(['c1'])
    expect(Object.keys(worker()?.windowResults ?? {})).toEqual(['1'])

    row.payload = { ...row.payload, _worker: { ...worker(), nextAttemptAt: null } }
    mockRunItem.mockClear()
    mockRunItem.mockImplementation(async ({ item }) => succeeded(item))

    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 3 })
    expect(mockRunItem.mock.calls.map((call) => call[0]!.item.targetId)).toEqual(['l2'])
    expect(worker()?.results.map((result) => result.targetId)).toEqual(['c1', 'l1', 'l2'])
    expect(worker()?.windowResults).toEqual({})
    // Step-down persisted: 2 -> 1 after the 429
    expect(worker()?.effectiveConcurrency).toBe(1)
  })

  it('steps down concurrency across retries and subsequent windows on 429s (6 -> 3 -> 1)', async () => {
    process.env.REFERENCE_EXPRESS_CONCURRENCY = '6'
    const eightLocations: ReferenceExpressItem[] = Array.from({ length: 8 }, (_, idx) => ({
      kind: 'location',
      targetId: `l${idx + 1}`,
      label: `Location ${idx + 1}`,
      sourceFingerprint: `fp-${idx + 1}`,
    }))
    row.payload = { items: eightLocations, itemCount: eightLocations.length }

    // Init
    await runReferenceExpressStep('job-1')
    mockRunItem.mockClear()

    // Window 1 fires 6 items; 1 item (l4) hits 429 -> steps down 6 -> 3
    mockRunItem.mockImplementation(async ({ item }) => {
      if (item.targetId === 'l4') {
        throw Object.assign(new Error('HTTP 429 RESOURCE_EXHAUSTED'), { status: 429 })
      }
      return succeeded(item)
    })

    const step1 = await runReferenceExpressStep('job-1')
    expect(step1.retryInMs).toBeGreaterThan(0)
    expect(mockRunItem).toHaveBeenCalledTimes(6)
    expect(worker()?.effectiveConcurrency).toBe(3)
    expect(worker()?.rateLimitHits).toBe(1)

    // Retry l4 — hits a 2nd 429 -> drops straight to sequential (1)
    row.payload = { ...row.payload, _worker: { ...worker(), nextAttemptAt: null } }
    mockRunItem.mockClear()
    const step2 = await runReferenceExpressStep('job-1')
    expect(step2.retryInMs).toBeGreaterThan(0)
    expect(mockRunItem.mock.calls.map((c) => c[0]!.item.targetId)).toEqual(['l4'])
    expect(worker()?.effectiveConcurrency).toBe(1)
    expect(worker()?.rateLimitHits).toBe(2)

    // Retry l4 succeeds -> advances cursor to 6 while keeping effectiveConcurrency = 1
    row.payload = { ...row.payload, _worker: { ...worker(), nextAttemptAt: null } }
    mockRunItem.mockClear()
    mockRunItem.mockImplementation(async ({ item }) => succeeded(item))
    const step3 = await runReferenceExpressStep('job-1')
    expect(step3).toEqual({ done: false, cursor: 6 })
    expect(worker()?.effectiveConcurrency).toBe(1)

    // Remaining items l7 and l8 MUST now run sequentially (1 per step), NOT concurrently!
    mockRunItem.mockClear()
    expect(await runReferenceExpressStep('job-1')).toEqual({ done: false, cursor: 7 })
    expect(mockRunItem.mock.calls.map((c) => c[0]!.item.targetId)).toEqual(['l7'])

    mockRunItem.mockClear()
    expect(await runReferenceExpressStep('job-1')).toEqual({ done: true })
    expect(mockRunItem.mock.calls.map((c) => c[0]!.item.targetId)).toEqual(['l8'])
    expect(row.result).toMatchObject({ total: 8, succeeded: 8, failed: 0 })
  })
})
