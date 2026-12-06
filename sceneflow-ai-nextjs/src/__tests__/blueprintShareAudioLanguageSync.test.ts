import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  getSectionAudioForLanguage,
  hashForLanguage,
  isAudioEntryValidForLanguage,
  isSameShareAudioLanguage,
  normalizeShareAudioPayload,
  sanitizeBeatAudioMapForLanguage,
  sanitizeResonanceAudioEntryForLanguage,
  sanitizeSectionAudioMapForLanguage,
} from '@/lib/blueprint/shareAudioPayload'
import { resolveBeatAudioForLanguage } from '@/lib/blueprint/storyboardPlayerHelpers'
import type { BlueprintSessionPayload } from '@/lib/blueprint/shareTypes'

const readSource = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8')

const sampleTreatment: Record<string, unknown> = {
  title: 'The Last Signal',
  logline: 'An engineer races to restore power.',
  synopsis: 'A gripping story of resilience.',
}

describe('Blueprint Share audio & language synchronization', () => {
  it('rejects Spanish section audio stored under English (both by URL path and textHash prefix)', () => {
    expect(
      isAudioEntryValidForLanguage(
        {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/story.mp3',
          textHash: 'en:abc123',
        },
        'en'
      )
    ).toBe(false)

    expect(
      isAudioEntryValidForLanguage(
        {
          url: 'https://blob.vercel-storage.com/audio/blueprint-narration/deadbeef.mp3',
          textHash: hashForLanguage('abc123', 'es'),
        },
        'en'
      )
    ).toBe(false)

    expect(
      isAudioEntryValidForLanguage(
        {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/en/story.mp3',
          textHash: hashForLanguage('abc123', 'en'),
        },
        'en-US'
      )
    ).toBe(true)

    expect(
      isAudioEntryValidForLanguage(
        {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/story.mp3',
          textHash: hashForLanguage('abc123', 'es'),
        },
        'es-MX'
      )
    ).toBe(true)
  })

  it('never leaks Spanish legacy payload.sectionAudio when resolving English audio', () => {
    const payload: BlueprintSessionPayload = {
      type: 'blueprint',
      projectId: 'p1',
      variantId: 'v1',
      treatment: sampleTreatment,
      sectionAudioLanguage: 'es',
      sectionAudio: {
        core: {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/core.mp3',
          textHash: hashForLanguage('c1', 'es'),
        },
        story: {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/story.mp3',
          textHash: hashForLanguage('s1', 'es'),
        },
      },
      sectionAudioByLanguage: {
        es: {
          core: {
            url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/core.mp3',
            textHash: hashForLanguage('c1', 'es'),
          },
          story: {
            url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/story.mp3',
            textHash: hashForLanguage('s1', 'es'),
          },
        },
      },
    }

    expect(getSectionAudioForLanguage(payload, 'en')).toEqual({})
    expect(getSectionAudioForLanguage(payload, 'es').story?.url).toContain('/es/story.mp3')
    expect(getSectionAudioForLanguage(payload, 'es-ES').story?.url).toContain('/es/story.mp3')
  })

  it('heals contaminated English section maps by stripping Spanish story audio while keeping valid clips', () => {
    const payload: BlueprintSessionPayload = {
      type: 'blueprint',
      projectId: 'p1',
      variantId: 'v1',
      treatment: sampleTreatment,
      sectionAudioLanguage: 'es',
      sectionAudioByLanguage: {
        en: {
          core: {
            url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/en/core.mp3',
            textHash: hashForLanguage('c1', 'en'),
          },
          // Contaminated Spanish story clip inside the English bucket:
          story: {
            url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/story.mp3',
            textHash: hashForLanguage('s1', 'es'),
          },
        },
        es: {
          story: {
            url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/story.mp3',
            textHash: hashForLanguage('s1', 'es'),
          },
        },
      },
    }

    const normalized = normalizeShareAudioPayload(payload)
    expect(normalized.sectionAudioByLanguage?.en?.core?.url).toContain('/en/core.mp3')
    expect(normalized.sectionAudioByLanguage?.en?.story).toBeUndefined()
    expect(normalized.sectionAudioByLanguage?.es?.story?.url).toContain('/es/story.mp3')

    const enAudio = getSectionAudioForLanguage(payload, 'en')
    expect(enAudio.core?.url).toContain('/en/core.mp3')
    expect(enAudio.story).toBeUndefined()
  })

  it('sanitizes beat and resonance audio maps against cross-language contamination and matches BCP-47 variants symmetrically', () => {
    expect(isSameShareAudioLanguage('es', 'es-ES')).toBe(true)
    expect(isSameShareAudioLanguage('es-MX', 'es')).toBe(true)
    expect(isSameShareAudioLanguage('en', 'es')).toBe(false)

    const cleanBeats = sanitizeBeatAudioMapForLanguage(
      {
        '0': {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/en/beat-0.mp3',
          textHash: hashForLanguage('b0', 'en'),
        },
        '1': {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/beat-1.mp3',
          textHash: hashForLanguage('b1', 'es'),
        },
      },
      'en'
    )
    expect(cleanBeats['0']?.url).toContain('/en/beat-0.mp3')
    expect(cleanBeats['1']).toBeUndefined()

    const beatResolution = resolveBeatAudioForLanguage(
      {
        'es-ES': {
          '0': {
            url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/beat-0.mp3',
            textHash: hashForLanguage('b0', 'es'),
          },
        },
      },
      'es'
    )
    expect(beatResolution.matchedLanguage).toBe('es-ES')
    expect(beatResolution.beatAudioMap?.['0']?.url).toContain('/es/beat-0.mp3')

    expect(
      sanitizeResonanceAudioEntryForLanguage(
        {
          url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/resonance.mp3',
          textHash: hashForLanguage('r1', 'es'),
        },
        'en'
      )
    ).toBeUndefined()

    expect(
      sanitizeSectionAudioMapForLanguage(
        {
          story: {
            url: 'https://blob.vercel-storage.com/audio/blueprint-share/p1/s1/es/story.mp3',
            textHash: 'es:hash',
          },
        },
        'en'
      ).story
    ).toBeUndefined()
  })

  it('keeps BlueprintShareViewer, language controls, section audio player, beats list, and server patching strictly language-synced', () => {
    const viewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const langControlsSrc = readSource('src/components/blueprint/BlueprintShareLanguageControls.tsx')
    const sectionAudioPlayerSrc = readSource('src/components/blueprint/BlueprintSectionAudioPlayer.tsx')
    const reviewSectionSrc = readSource('src/components/blueprint/BlueprintReviewSection.tsx')
    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const genAudioSrc = readSource('src/lib/blueprint/generateShareSectionAudio.ts')

    // Viewer derives sectionAudio directly from reviewLanguage (no stale flat fallback)
    expect(viewerSrc).not.toContain('setSectionAudio(')
    expect(viewerSrc).not.toMatch(/data\.payload\?\.sectionAudio\b/)
    expect(viewerSrc).toContain('sanitizeSectionAudioMapForLanguage')
    expect(viewerSrc).toContain('handleReviewLanguageChange')

    // Language control normalizes BCP-47 variants (es-ES, es-MX, en-US, zh-CN)
    expect(langControlsSrc).toContain('normalizeAudioLanguageCodes([language])[0]')

    // Section audio player resets <audio> cleanly on URL/language switch
    expect(sectionAudioPlayerSrc).toContain('key={audio.url}')
    expect(sectionAudioPlayerSrc).toContain('src={audio.url}')

    // Inline chapter player reacts to language/audio-map switches immediately
    expect(reviewSectionSrc).toContain('beatAudioSignature')

    // Storyboard player uses symmetric language matching and clears notices on switch
    expect(playerSrc).toContain('isSameShareAudioLanguage')

    // Server audio generator only mirrors legacy sectionAudio for default English
    expect(genAudioSrc).toContain('lang === DEFAULT_SHARE_AUDIO_LANGUAGE && sectionAudio')
  })
})
