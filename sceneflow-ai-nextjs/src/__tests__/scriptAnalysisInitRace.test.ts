import { beforeEach, describe, expect, it, vi } from 'vitest'

const findByPkMock = vi.fn()
const updateMock = vi.fn()
const loadScriptForAnalysisMock = vi.fn()
const analyzeSceneChunkMock = vi.fn()
const updateGenerationJobMock = vi.fn()
const patchGenerationJobPayloadMock = vi.fn()
const notifyUserMock = vi.fn()

vi.mock('@/models', () => ({}))
vi.mock('@/models/GenerationJob', () => ({
  default: {
    findByPk: (...args: unknown[]) => findByPkMock(...args),
    update: (...args: unknown[]) => updateMock(...args),
  },
}))
vi.mock('@/lib/jobs/jobService', () => ({
  updateGenerationJob: (...args: unknown[]) => updateGenerationJobMock(...args),
  patchGenerationJobPayload: (...args: unknown[]) => patchGenerationJobPayloadMock(...args),
  notifyUser: (...args: unknown[]) => notifyUserMock(...args),
}))
vi.mock('@/lib/script/audienceResonance/persistReview', () => ({
  loadScriptForAnalysis: (...args: unknown[]) => loadScriptForAnalysisMock(...args),
  persistAudienceReview: vi.fn(),
}))
vi.mock('@/lib/script/audienceResonance/scenePass', () => ({
  analyzeSceneChunk: (...args: unknown[]) => analyzeSceneChunkMock(...args),
}))
vi.mock('@/lib/script/audienceResonance/synthesisPass', () => ({
  synthesizeReview: vi.fn(),
}))
vi.mock('@/i18n/server/storyLocale', () => ({
  resolveStoryLocale: vi.fn(async () => ({ storyLocale: 'en', properNouns: [] })),
}))

import { runScriptAnalysisStep } from '@/lib/jobs/scriptAnalysisWorker'

describe('runScriptAnalysisStep concurrent init race protection', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns inFlight=true (never done=true) when another worker is mid-init', async () => {
    findByPkMock.mockResolvedValue({
      id: 'job-race-1',
      job_type: 'script_analysis',
      status: 'processing',
      user_id: 'user-1',
      project_id: 'proj-1',
      updated_at: new Date().toISOString(),
      payload: {
        _worker: {
          phase: 'init',
          chunkIndex: 0,
          sceneAnalysis: [],
          inFlightAt: new Date().toISOString(),
        },
      },
    })

    const outcome = await runScriptAnalysisStep('job-race-1')
    expect(outcome).toEqual({ done: false, phase: 'init', inFlight: true })
    expect(updateGenerationJobMock).not.toHaveBeenCalled()
  })

  it('returns claim_pending inFlight=true (never done=true) if a recent processing row has no _worker yet', async () => {
    findByPkMock.mockResolvedValue({
      id: 'job-race-2',
      job_type: 'script_analysis',
      status: 'processing',
      user_id: 'user-1',
      project_id: 'proj-1',
      updated_at: new Date().toISOString(),
      payload: { sceneCount: 25, chunkCount: 7 },
    })

    const outcome = await runScriptAnalysisStep('job-race-2')
    expect(outcome).toEqual({ done: false, phase: 'claim_pending', inFlight: true })
    expect(updateGenerationJobMock).not.toHaveBeenCalled()
  })

  it('atomically persists payload._worker with phase=init in the queued->processing claim UPDATE', async () => {
    findByPkMock.mockResolvedValue({
      id: 'job-claim-1',
      job_type: 'script_analysis',
      status: 'queued',
      user_id: 'user-1',
      project_id: 'proj-1',
      updated_at: new Date().toISOString(),
      payload: { sceneCount: 4, chunkCount: 1 },
    })
    updateMock.mockResolvedValue([1])
    loadScriptForAnalysisMock.mockResolvedValue({
      script: {
        title: 'Test',
        scenes: [
          { heading: 'INT. ROOM - DAY', action: 'Test action.' },
          { heading: 'EXT. STREET - DAY', action: 'Test action 2.' },
        ],
      },
      scriptUpdatedAt: '2026-12-06T00:00:00.000Z',
    })
    analyzeSceneChunkMock.mockResolvedValue({
      sceneAnalysis: [
        { sceneNumber: 1, sceneHeading: 'INT. ROOM - DAY', score: 85, pacing: 'moderate', tension: 'medium', characterDevelopment: 'moderate', visualPotential: 'high', notes: 'Good', recommendations: [] },
        { sceneNumber: 2, sceneHeading: 'EXT. STREET - DAY', score: 86, pacing: 'moderate', tension: 'medium', characterDevelopment: 'moderate', visualPotential: 'high', notes: 'Good', recommendations: [] },
      ],
      modelId: 'gemini-3.8-flash',
      requestedModelId: 'gemini-3.8-flash',
    })

    const outcome = await runScriptAnalysisStep('job-claim-1')
    expect(outcome).toEqual({ done: false, phase: 'synthesis' })

    // Verify the atomic claim UPDATE wrote BOTH status='processing' AND payload._worker.phase='init'
    expect(updateMock).toHaveBeenCalledTimes(1)
    const [claimFields, claimWhere] = updateMock.mock.calls[0]
    expect(claimWhere).toEqual({ where: { id: 'job-claim-1', status: 'queued' } })
    expect(claimFields.status).toBe('processing')
    expect(claimFields.payload?._worker?.phase).toBe('init')
    expect(typeof claimFields.payload?._worker?.inFlightAt).toBe('string')
  })
})
