import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { NextRequest } from 'next/server'
import {
  formatChapterNumber,
  stripLeadingChapterNumber,
} from '@/lib/blueprint/beatFormatting'
import { buildSingleBeatNarrationText } from '@/lib/blueprint/generateShareSectionAudio'

const mockRequireOwner = vi.fn()
const mockResolveShare = vi.fn()
const mockRecoverStale = vi.fn()
const mockRunAudioGen = vi.fn()
const mockFindByPk = vi.fn()
const mockAuthenticate = vi.fn()

vi.mock('@/lib/blueprint/shareAuth', () => ({
  requireOwnerForSession: (...args: unknown[]) => mockRequireOwner(...args),
}))

vi.mock('@/lib/blueprint/shareSession', () => ({
  resolveBlueprintShareByToken: (...args: unknown[]) => mockResolveShare(...args),
  getPayload: (session: { payload?: unknown }) => session?.payload ?? null,
}))

vi.mock('@/lib/blueprint/generateShareSectionAudio', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/lib/blueprint/generateShareSectionAudio')>()
  return {
    ...actual,
    recoverStaleSectionAudioIfNeeded: (...args: unknown[]) => mockRecoverStale(...args),
    runShareSectionAudioGeneration: (...args: unknown[]) => mockRunAudioGen(...args),
  }
})

vi.mock('@/models/CollabSession', () => ({
  default: {
    findByPk: (...args: unknown[]) => mockFindByPk(...args),
  },
}))

vi.mock('@/config/database', () => ({
  sequelize: {
    authenticate: (...args: unknown[]) => mockAuthenticate(...args),
  },
}))

const root = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')

describe('Blueprint chapter number formatting', () => {
  it('strips redundant leading numbers and chapter prefixes', () => {
    expect(stripLeadingChapterNumber('1. The Hidden Load')).toBe('The Hidden Load')
    expect(stripLeadingChapterNumber('02. Blood on the Lines')).toBe('Blood on the Lines')
    expect(stripLeadingChapterNumber('3 - The Utilitarian Mandate')).toBe('The Utilitarian Mandate')
    expect(stripLeadingChapterNumber('Chapter 4: Into the Subterranean Vaults')).toBe(
      'Into the Subterranean Vaults'
    )
    expect(stripLeadingChapterNumber('Ch. 5 — Digital Lockdown')).toBe('Digital Lockdown')
    expect(stripLeadingChapterNumber('Beat 6: Lethal Corona Arcs')).toBe('Lethal Corona Arcs')
    expect(stripLeadingChapterNumber('Chapter 1: 1. The Hidden Load')).toBe('The Hidden Load')
  })

  it('preserves plain titles and avoids empty output', () => {
    expect(stripLeadingChapterNumber('The Hidden Load')).toBe('The Hidden Load')
    expect(stripLeadingChapterNumber('Chapter 1')).toBe('Chapter 1')
    expect(stripLeadingChapterNumber('')).toBe('')
    expect(stripLeadingChapterNumber(undefined)).toBe('')
  })

  it('formats zero-padded chapter numbers cleanly', () => {
    expect(formatChapterNumber(0)).toBe('01')
    expect(formatChapterNumber(8)).toBe('09')
    expect(formatChapterNumber(9)).toBe('10')
  })

  it('does not repeat chapter numbers in spoken beat narration', () => {
    const text = buildSingleBeatNarrationText(
      {
        title: '1. The Hidden Load',
        eraOrAge: 'T-Minus 40 Min',
        synopsis: 'Nadia discovers the hidden grid load.',
      },
      0
    )
    expect(text).toContain('Chapter 1: The Hidden Load.')
    expect(text).not.toContain('Chapter 1: 1.')
  })
})

describe('Blueprint share single language selector', () => {
  it('renders only a single GroupedLanguageSelector in BlueprintShareLanguageControls (no duplicate pill row)', () => {
    const src = readSource('src/components/blueprint/BlueprintShareLanguageControls.tsx')
    expect(src).toContain('<GroupedLanguageSelector')
    expect(src).not.toContain('SUPPORTED_CLIENT_PORTAL_LOCALES.map((loc) => {\n')
    expect(src).not.toContain('<button')
  })

  it('suppresses floating PageTranslateControl on /blueprint/share routes in ConditionalLayout', () => {
    const src = readSource('src/components/layout/ConditionalLayout.tsx')
    expect(src).toContain("pathname?.startsWith('/blueprint/share')")
    expect(src).toContain('!hasNativeShareLanguageControl')
  })
})

describe('POST /api/blueprint/share/[token]/audio/generate (JIT audio)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockAuthenticate.mockResolvedValue(undefined)
    mockRequireOwner.mockResolvedValue({ ok: false, status: 401, error: 'Unauthorized' })
  })

  it('allows anonymous share reviewer JIT generation for a selected language without letting them override voiceId', async () => {
    const payload = {
      projectId: 'proj_1',
      treatment: { title: 'White City Current', beats: [] },
      shareSettings: { allowTts: true },
      sectionAudioLanguage: 'en',
      sectionAudioStatus: 'ready',
      sectionAudioByLanguage: {
        en: { core: { url: 'https://blob.example/en/core.mp3', textHash: 'h1' } },
      },
    }
    mockResolveShare.mockResolvedValue({
      session: { id: 'sess_1' },
      payload,
      accessRole: 'standard',
    })
    mockRecoverStale.mockResolvedValue(payload)
    mockRunAudioGen.mockResolvedValue({
      skipped: false,
      status: 'ready',
      language: 'es',
      sectionAudio: { core: { url: 'https://blob.example/es/core.mp3', textHash: 'h2' } },
    })
    mockFindByPk.mockResolvedValue({
      id: 'sess_1',
      payload: {
        ...payload,
        sectionAudioStatus: 'ready',
        sectionAudioByLanguage: {
          ...payload.sectionAudioByLanguage,
          es: { core: { url: 'https://blob.example/es/core.mp3', textHash: 'h2' } },
        },
        sectionTranslations: { es: { core: 'Texto traducido' } },
        beatAudioByLanguage: { es: {} },
        beatTranslations: { es: {} },
      },
    })

    const { POST } = await import('@/app/api/blueprint/share/[token]/audio/generate/route')
    const req = new NextRequest('https://sceneflowai.studio/api/blueprint/share/tok_1/audio/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: 'es',
        voiceId: 'attacker-voice',
        directorNotes: 'attacker-notes',
      }),
    })

    const res = await POST(req, { params: Promise.resolve({ token: 'tok_1' }) })
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.success).toBe(true)
    expect(data.jit).toBe(true)
    expect(data.language).toBe('es')
    expect(mockRunAudioGen).toHaveBeenCalledWith('sess_1', { language: 'es' })
  })

  it('rejects JIT generation with 403 when allowTts is false', async () => {
    const payload = {
      projectId: 'proj_1',
      treatment: { title: 'Test' },
      shareSettings: { allowTts: false },
    }
    mockResolveShare.mockResolvedValue({
      session: { id: 'sess_1' },
      payload,
      accessRole: 'standard',
    })
    mockRecoverStale.mockResolvedValue(payload)

    const { POST } = await import('@/app/api/blueprint/share/[token]/audio/generate/route')
    const req = new NextRequest('https://sceneflowai.studio/api/blueprint/share/tok_1/audio/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'fr' }),
    })

    const res = await POST(req, { params: Promise.resolve({ token: 'tok_1' }) })
    expect(res.status).toBe(403)
    expect(mockRunAudioGen).not.toHaveBeenCalled()
  })

  it('returns 202 inProgress when audio generation is already pending', async () => {
    const payload = {
      projectId: 'proj_1',
      treatment: { title: 'Test' },
      shareSettings: { allowTts: true },
      sectionAudioStatus: 'pending',
      sectionAudioStartedAt: new Date().toISOString(),
      sectionAudioByLanguage: {},
    }
    mockResolveShare.mockResolvedValue({
      session: { id: 'sess_1' },
      payload,
      accessRole: 'standard',
    })
    mockRecoverStale.mockResolvedValue(payload)

    const { POST } = await import('@/app/api/blueprint/share/[token]/audio/generate/route')
    const req = new NextRequest('https://sceneflowai.studio/api/blueprint/share/tok_1/audio/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'de' }),
    })

    const res = await POST(req, { params: Promise.resolve({ token: 'tok_1' }) })
    const data = await res.json()
    expect(res.status).toBe(202)
    expect(data.inProgress).toBe(true)
    expect(mockRunAudioGen).not.toHaveBeenCalled()
  })

  it('returns 400 for invalid language codes', async () => {
    const { POST } = await import('@/app/api/blueprint/share/[token]/audio/generate/route')
    const req = new NextRequest('https://sceneflowai.studio/api/blueprint/share/tok_1/audio/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: '../../etc/passwd' }),
    })

    const res = await POST(req, { params: Promise.resolve({ token: 'tok_1' }) })
    expect(res.status).toBe(400)
    expect(mockRunAudioGen).not.toHaveBeenCalled()
  })

  it('returns 429 when distinct cached language limit is reached for a new uncached language', async () => {
    const byLang: Record<string, { core: { url: string; textHash: string } }> = {}
    for (const code of ['en', 'es', 'fr', 'de', 'it', 'pt', 'ja', 'ko', 'zh', 'ar', 'hi', 'ru']) {
      byLang[code] = { core: { url: `https://blob.example/${code}/core.mp3`, textHash: 'h' } }
    }
    const payload = {
      projectId: 'proj_1',
      treatment: { title: 'Test' },
      shareSettings: { allowTts: true },
      sectionAudioStatus: 'ready',
      sectionAudioByLanguage: byLang,
    }
    mockResolveShare.mockResolvedValue({
      session: { id: 'sess_1' },
      payload,
      accessRole: 'standard',
    })
    mockRecoverStale.mockResolvedValue(payload)

    const { POST } = await import('@/app/api/blueprint/share/[token]/audio/generate/route')
    const req = new NextRequest('https://sceneflowai.studio/api/blueprint/share/tok_1/audio/generate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ language: 'nl' }),
    })

    const res = await POST(req, { params: Promise.resolve({ token: 'tok_1' }) })
    expect(res.status).toBe(429)
    expect(mockRunAudioGen).not.toHaveBeenCalled()
  })
})
