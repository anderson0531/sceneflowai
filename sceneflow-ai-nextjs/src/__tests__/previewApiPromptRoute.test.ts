import { describe, expect, it, vi, beforeEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/segments/[segmentId]/preview-api-prompt/route'

vi.mock('next-auth', () => ({
  getServerSession: vi.fn(),
}))

vi.mock('@/lib/auth', () => ({
  authOptions: {},
}))

import { getServerSession } from 'next-auth'

describe('POST /api/segments/[segmentId]/preview-api-prompt', () => {
  const params = Promise.resolve({ segmentId: 'seg-1' })

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('returns 401 when unauthenticated', async () => {
    vi.mocked(getServerSession).mockResolvedValue(null)

    const req = new NextRequest('http://localhost/api/segments/seg-1/preview-api-prompt', {
      method: 'POST',
      body: JSON.stringify({ prompt: 'A scene in an office.' }),
    })

    const res = await POST(req, { params })
    expect(res.status).toBe(401)
  })

  it('returns 400 when prompt is missing', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'user-1' } } as never)

    const req = new NextRequest('http://localhost/api/segments/seg-1/preview-api-prompt', {
      method: 'POST',
      body: JSON.stringify({ guidePrompt: 'Only guide' }),
    })

    const res = await POST(req, { params })
    const data = await res.json()

    expect(res.status).toBe(400)
    expect(data.error).toContain('prompt')
  })

  it('returns assembled apiPrompt for authenticated requests', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'user-1' } } as never)

    const req = new NextRequest('http://localhost/api/segments/seg-1/preview-api-prompt', {
      method: 'POST',
      body: JSON.stringify({
        prompt: 'Slow dolly on Elara in an office.',
        guidePrompt: "ELARA says: 'Hello there.'",
        generationMethod: 'T2V',
      }),
    })

    const res = await POST(req, { params })
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.apiPrompt).toContain('Slow dolly on Elara')
    expect(data.apiPrompt).toContain("ELARA says: 'Hello there.'")
    expect(data.apiPrompt).toContain('native synchronized audio')
  })

  it('forwards hasEndFrame for FTV previews, strips REF static inventory bloat, and suppresses lip movement on silent clips', async () => {
    vi.mocked(getServerSession).mockResolvedValue({ user: { id: 'user-1' } } as never)

    const req = new NextRequest('http://localhost/api/segments/seg-1/preview-api-prompt', {
      method: 'POST',
      body: JSON.stringify({
        prompt:
          '0s–2s (Start frame): Elara stands by the doorway. 2s–8s (Action): Elara steps forward and closes the heavy ledger. Shot: Medium Shot. Angle: Eye level. Props: Ledger. Camera: Slow push-in. Emotion: quiet resolve. Only these people are visible: Elara. No other people. Only these objects: Ledger. Do not add other objects. No spoken dialogue. photorealistic, cinematic motion, professional cinematography, natural lighting, shallow depth of field',
        generationMethod: 'FTV',
        startFrameUrl: 'https://blob.test/start.jpg',
        endFrameUrl: 'https://blob.test/end.jpg',
      }),
    })

    const res = await POST(req, { params })
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.apiPrompt).toContain('Smooth continuous motion from start frame to end frame:')
    expect(data.apiPrompt).toContain('Camera: Slow push-in.')
    expect(data.apiPrompt).toContain('Emotion: quiet resolve.')
    expect(data.apiPrompt).toContain('Transition smoothly from the start frame composition and pose')
    expect(data.apiPrompt).not.toContain('0s–2s (Start frame):')
    expect(data.apiPrompt).not.toContain('Shot:')
    expect(data.apiPrompt).not.toContain('Angle:')
    expect(data.apiPrompt).not.toContain('Props:')
    expect(data.apiPrompt).not.toContain('Only these people are visible:')
    expect(data.apiPrompt).not.toContain('Only these objects:')
    expect(data.apiPrompt).not.toContain('prioritize natural lip movement')
  })
})
