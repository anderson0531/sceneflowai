import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  computeSectionNarrationPlan,
  hashShareAudioContent,
  isShareSectionAudioCurrent,
  planWithLanguageHashes,
  scheduleShareSectionAudioGeneration,
  STALE_PENDING_MS,
  runShareSectionAudioGeneration,
} from '@/lib/blueprint/generateShareSectionAudio'
import {
  DEFAULT_BLUEPRINT_GEMINI_VOICE,
  DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL,
  normalizeBlueprintGeminiVoiceId,
} from '@/lib/tts/blueprintTtsConstants'
import { DEFAULT_CINEMATIC_NARRATOR } from '@/lib/tts/cinematicNarratorPresets'
import { hashForLanguage, normalizeShareAudioPayload } from '@/lib/blueprint/shareAudioPayload'
import { hashSectionNarrationText } from '@/lib/blueprint/sectionNarrationText'
import type { BlueprintSectionAudioMap, BlueprintSessionPayload } from '@/lib/blueprint/shareTypes'

const fixture: Record<string, unknown> = {
  title: 'Midnight Run',
  logline: 'A courier races against dawn.',
  genre: 'Thriller',
  synopsis: 'Alex Chen delivers a package.',
  setting: 'Neo-Tokyo',
  protagonist: 'Alex Chen',
  beats: [
    { title: 'Opening', synopsis: 'The job begins.' },
    { title: 'Midpoint', synopsis: 'Everything shifts.' },
  ],
  tone: 'Tense',
}

describe('scheduleShareSectionAudioGeneration', () => {
  it('delegates to runShareSectionAudioGeneration', () => {
    expect(scheduleShareSectionAudioGeneration).toBe(runShareSectionAudioGeneration)
  })
})

describe('computeSectionNarrationPlan', () => {
  it('returns sections with stable text hashes', () => {
    const plan = computeSectionNarrationPlan(fixture)
    expect(plan.length).toBeGreaterThan(0)
    expect(plan[0]?.textHash).toBe(hashSectionNarrationText(plan[0]!.text))
  })
})

describe('isShareSectionAudioCurrent', () => {
  it('returns true when ready and all hashes match', () => {
    const plan = computeSectionNarrationPlan(fixture)
    const sectionAudio: BlueprintSectionAudioMap = {}
    for (const { section, textHash } of plan) {
      sectionAudio[section] = { url: `https://example.com/${section}.mp3`, textHash }
    }
    expect(isShareSectionAudioCurrent(sectionAudio, 'ready', plan)).toBe(true)
  })

  it('returns false when a section hash differs', () => {
    const plan = computeSectionNarrationPlan(fixture)
    const sectionAudio: BlueprintSectionAudioMap = {}
    for (const { section, textHash } of plan) {
      sectionAudio[section] = { url: `https://example.com/${section}.mp3`, textHash }
    }
    const first = plan[0]!
    sectionAudio[first.section] = {
      url: sectionAudio[first.section]!.url,
      textHash: 'outdated',
    }
    expect(isShareSectionAudioCurrent(sectionAudio, 'ready', plan)).toBe(false)
  })

  it('returns false when status is pending', () => {
    const plan = computeSectionNarrationPlan(fixture)
    expect(isShareSectionAudioCurrent({}, 'pending', plan)).toBe(false)
  })

  it('uses language-prefixed hashes', () => {
    const plan = planWithLanguageHashes(computeSectionNarrationPlan(fixture), 'es')
    const sectionAudio: BlueprintSectionAudioMap = {}
    for (const { section, textHash } of plan) {
      sectionAudio[section] = { url: `https://example.com/${section}.mp3`, textHash }
    }
    expect(isShareSectionAudioCurrent(sectionAudio, 'ready', plan)).toBe(true)
    expect(sectionAudio.core?.textHash).toMatch(/^es:/)
  })

  it('invalidates cache when voice or director notes change', () => {
    const basePlan = computeSectionNarrationPlan(fixture)
    const first = basePlan[0]!
    const voiceA = DEFAULT_BLUEPRINT_GEMINI_VOICE
    const voiceB = 'gemini-Puck'
    const hashA = hashShareAudioContent(first.text, voiceA, 'warm')
    const hashB = hashShareAudioContent(first.text, voiceB, 'warm')
    const hashC = hashShareAudioContent(first.text, voiceA, 'dramatic')
    expect(hashA).not.toBe(hashB)
    expect(hashA).not.toBe(hashC)

    const planA = planWithLanguageHashes(basePlan, 'en', voiceA, 'warm')
    const planB = planWithLanguageHashes(basePlan, 'en', voiceB, 'warm')
    const sectionAudio: BlueprintSectionAudioMap = {}
    for (const { section, textHash } of planA) {
      sectionAudio[section] = { url: `https://example.com/${section}.mp3`, textHash }
    }
    expect(isShareSectionAudioCurrent(sectionAudio, 'ready', planA)).toBe(true)
    expect(isShareSectionAudioCurrent(sectionAudio, 'ready', planB)).toBe(false)
  })
})

describe('hashShareAudioContent', () => {
  it('is stable for the same inputs', () => {
    const h1 = hashShareAudioContent('Hello world', DEFAULT_BLUEPRINT_GEMINI_VOICE, 'notes')
    const h2 = hashShareAudioContent('Hello world', DEFAULT_BLUEPRINT_GEMINI_VOICE, 'notes')
    expect(h1).toBe(h2)
  })
})

describe('normalizeBlueprintGeminiVoiceId', () => {
  it('defaults to the cinematic narrator voice (gemini-Algenib) matching Vision and Series studios', () => {
    expect(DEFAULT_BLUEPRINT_GEMINI_VOICE).toBe(DEFAULT_CINEMATIC_NARRATOR.voiceId)
    expect(DEFAULT_BLUEPRINT_GEMINI_VOICE).toBe('gemini-Algenib')
    expect(DEFAULT_BLUEPRINT_GEMINI_VOICE_LABEL).toBe('Algenib (Male)')
  })

  it('keeps gemini voice ids', () => {
    expect(normalizeBlueprintGeminiVoiceId('gemini-Puck')).toBe('gemini-Puck')
  })

  it('replaces legacy ElevenLabs narrator ids', () => {
    expect(normalizeBlueprintGeminiVoiceId('2WZUpLnG1rGcQpTL3sVC')).toBe(
      DEFAULT_BLUEPRINT_GEMINI_VOICE
    )
  })
})

describe('normalizeShareAudioPayload', () => {
  it('maps phantom pending without startedAt to idle', () => {
    const payload: BlueprintSessionPayload = {
      type: 'blueprint',
      projectId: 'p1',
      variantId: 'v1',
      treatment: fixture,
      sectionAudioStatus: 'pending',
    }
    const normalized = normalizeShareAudioPayload(payload)
    expect(normalized.sectionAudioStatus).toBe('idle')
  })

  it('migrates legacy sectionAudio to sectionAudioByLanguage.en', () => {
    const payload: BlueprintSessionPayload = {
      type: 'blueprint',
      projectId: 'p1',
      variantId: 'v1',
      treatment: fixture,
      sectionAudio: {
        core: { url: 'https://x/core.mp3', textHash: hashForLanguage('abc', 'en') },
      },
    }
    const normalized = normalizeShareAudioPayload(payload)
    expect(normalized.sectionAudioByLanguage?.en?.core?.url).toBe('https://x/core.mp3')
  })
})

describe('Share audio reliability, overwrite safety, and live progress', () => {
  const readSource = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')

  it('passes allowOverwrite: true on every Vercel Blob put() in generateShareSectionAudio', () => {
    const src = readSource('src/lib/blueprint/generateShareSectionAudio.ts')
    const putCalls = src.match(/await put\([\s\S]*?\}\)/g) || []
    expect(putCalls.length).toBeGreaterThanOrEqual(4)
    for (const call of putCalls) {
      expect(call, 'put() must include allowOverwrite: true for @vercel/blob v2').toContain(
        'allowOverwrite: true'
      )
    }
  })

  it('uses smaller share chunks, bounded TTS timeouts, heartbeat pending recovery, and source-text hashing for non-English sections', () => {
    expect(STALE_PENDING_MS).toBeLessThanOrEqual(4 * 60 * 1000)

    const genSrc = readSource('src/lib/blueprint/generateShareSectionAudio.ts')
    expect(genSrc).toContain('SHARE_SECTION_CHUNK_BYTES = 1600')
    expect(genSrc).toContain('chunkNarrationText(text, SHARE_SECTION_CHUNK_BYTES)')
    expect(genSrc).toContain('maxRetries: 1')
    expect(genSrc).toContain('timeoutMs: chunkTimeoutMs')
    expect(genSrc).toContain('saveSharedNarrationCache')
    expect(genSrc).toContain('sourceTextHash')
    expect(genSrc).toContain('sectionAudioStartedAt: new Date().toISOString()')

    const routeSrc = readSource('src/app/api/blueprint/share/[token]/audio/generate/route.ts')
    expect(routeSrc).toContain('const IN_FLIGHT_PENDING_GUARD_MS = 3 * 60 * 1000')
    expect(routeSrc).toContain('lastError: result.lastError')
  })

  it('guards client fetches with a timeout, stops zero-progress loops, and renders live polled progress', () => {
    const helperSrc = readSource('src/lib/blueprint/createBlueprintShare.ts')
    expect(helperSrc).toContain('SHARE_AUDIO_FETCH_TIMEOUT_MS')
    expect(helperSrc).toContain('if (beatsReady <= prevBeatsReady && !beatData.rateLimited)')

    const panelSrc = readSource('src/components/blueprint/SidePanelTabs.tsx')
    expect(panelSrc).toContain('sectionCountsByLang')
    expect(panelSrc).toContain('audioGenPhase')
    expect(panelSrc).not.toContain('audioGenLabel')
  })
})
