import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import {
  extractBeatIllustrationsMap,
  isBeatIllustrationLocalizedForLanguage,
  mergeBeatIllustrationsIntoBeats,
  normalizeBeatIllustrationLanguage,
  resolveBeatIllustrationUrl,
} from '@/lib/blueprint/mergeBeatIllustrations'
import {
  buildIllustrationTranslationInstruction,
  parseIllustrationTextDetection,
} from '@/lib/blueprint/translateBeatIllustration'
import { normalizeStoryboardPlayerBeats } from '@/lib/blueprint/storyboardPlayerHelpers'

const ROOT = path.resolve(__dirname, '../..')

describe('Blueprint illustration translation & language sharing', () => {
  it('normalizes language codes consistently', () => {
    expect(normalizeBeatIllustrationLanguage('en-US')).toBe('en')
    expect(normalizeBeatIllustrationLanguage('th-TH')).toBe('th')
    expect(normalizeBeatIllustrationLanguage('zh-CN')).toBe('zh')
    expect(normalizeBeatIllustrationLanguage('cmn-CN')).toBe('zh')
    expect(normalizeBeatIllustrationLanguage('ar-EG')).toBe('ar')
  })

  it('uses localized URL when present and shares base illustration when text-free', () => {
    const beatWithText = {
      title: 'Substation Sign',
      imageUrl: 'https://blob.example/en-sign.png',
      imageHasText: true,
      imageUrlsByLanguage: {
        th: 'https://blob.example/th-sign.png',
        es: 'https://blob.example/es-sign.png',
      },
    }
    const beatNoText = {
      title: 'Rainy Harbor',
      imageUrl: 'https://blob.example/harbor.png',
      imageHasText: false,
    }

    expect(resolveBeatIllustrationUrl(beatWithText, 'en')).toBe('https://blob.example/en-sign.png')
    expect(resolveBeatIllustrationUrl(beatWithText, 'th-TH')).toBe('https://blob.example/th-sign.png')
    expect(resolveBeatIllustrationUrl(beatWithText, 'es')).toBe('https://blob.example/es-sign.png')
    expect(resolveBeatIllustrationUrl(beatWithText, 'fr')).toBe('https://blob.example/en-sign.png')
    expect(isBeatIllustrationLocalizedForLanguage(beatWithText, 'th')).toBe(true)
    expect(isBeatIllustrationLocalizedForLanguage(beatWithText, 'fr')).toBe(false)

    // Text-free beat shares the base illustration across every language
    expect(resolveBeatIllustrationUrl(beatNoText, 'th')).toBe('https://blob.example/harbor.png')
    expect(resolveBeatIllustrationUrl(beatNoText, 'ar')).toBe('https://blob.example/harbor.png')
    expect(isBeatIllustrationLocalizedForLanguage(beatNoText, 'th')).toBe(false)
  })

  it('merges localized illustrations cleanly and clears stale translations on base redraw', () => {
    const initial = [
      {
        title: 'Chapter 1',
        minutes: 3.5,
        imageUrl: 'https://blob.example/base-1.png',
        imageUrlsByLanguage: { es: 'https://blob.example/es-1.png' },
      },
      {
        title: 'Chapter 2',
        minutes: 2.0,
        imageUrl: 'https://blob.example/base-2.png',
      },
    ]

    const afterTranslate = mergeBeatIllustrationsIntoBeats(initial, {
      0: {
        imageHasText: true,
        detectedImageTexts: ['SECTOR 9'],
        imageUrlsByLanguage: { th: 'https://blob.example/th-1.png' },
      },
      1: {
        imageHasText: false,
        detectedImageTexts: [],
      },
    })

    // Preserves existing languages + beat metadata
    expect(afterTranslate[0]?.minutes).toBe(3.5)
    expect(afterTranslate[0]?.imageUrl).toBe('https://blob.example/base-1.png')
    expect(afterTranslate[0]?.imageUrlsByLanguage).toEqual({
      es: 'https://blob.example/es-1.png',
      th: 'https://blob.example/th-1.png',
    })
    expect(afterTranslate[1]?.imageHasText).toBe(false)
    expect(afterTranslate[1]?.imageUrlsByLanguage).toBeUndefined()

    // Extract map round-trips localized URLs and text flags
    const extracted = extractBeatIllustrationsMap(afterTranslate)
    expect(extracted[0]?.imageUrlsByLanguage?.th).toBe('https://blob.example/th-1.png')
    expect(extracted[1]?.imageHasText).toBe(false)

    // Base redraw clears stale localized translations
    const afterRedraw = mergeBeatIllustrationsIntoBeats(afterTranslate, {
      0: {
        imageUrl: 'https://blob.example/new-base-1.png',
        storyboardStillUrl: 'https://blob.example/new-base-1.png',
        illustratedAt: '2026-12-12T00:00:00Z',
        clearLocalizedImages: true,
      },
    })
    expect(afterRedraw[0]?.imageUrl).toBe('https://blob.example/new-base-1.png')
    expect(afterRedraw[0]?.imageUrlsByLanguage).toBeUndefined()
    expect(afterRedraw[0]?.imageHasText).toBeUndefined()
  })

  it('parses vision text detection JSON and builds surgical translation edit instructions', () => {
    const fenced = '```json\n{"hasVisibleText": true, "detectedTexts": ["POWER GRID", "EXIT"], "reason": "Signage"}\n```'
    const parsed = parseIllustrationTextDetection(fenced)
    expect(parsed.hasVisibleText).toBe(true)
    expect(parsed.detectedTexts).toEqual(['POWER GRID', 'EXIT'])

    const noText = parseIllustrationTextDetection('{"hasVisibleText": false, "detectedTexts": [], "reason": "Landscape only"}')
    expect(noText.hasVisibleText).toBe(false)
    expect(noText.detectedTexts).toEqual([])

    const instruction = buildIllustrationTranslationInstruction({
      targetLanguage: 'th',
      detectedTexts: ['POWER GRID', 'EXIT'],
      translatedTexts: ['โครงข่ายไฟฟ้า', 'ทางออก'],
    })
    expect(instruction).toContain('Thai')
    expect(instruction).toContain('"POWER GRID" -> "โครงข่ายไฟฟ้า"')
    expect(instruction).toContain('"EXIT" -> "ทางออก"')
    expect(instruction).toContain('Preserve the exact composition')
  })

  it('preserves localized illustration maps in Storyboard Player chapters and wires UI surfaces', () => {
    const chapters = normalizeStoryboardPlayerBeats([
      {
        title: 'Chapter 1: Dawn',
        imageUrl: 'https://blob.example/base.png',
        imageHasText: true,
        imageUrlsByLanguage: { th: 'https://blob.example/th.png' },
      },
    ])
    expect(chapters[0]?.imageUrlsByLanguage?.th).toBe('https://blob.example/th.png')
    expect(chapters[0]?.imageHasText).toBe(true)

    const routeSrc = readFileSync(
      path.join(ROOT, 'src/app/api/blueprint/beats/translate-illustrations/route.ts'),
      'utf8'
    )
    expect(routeSrc).toContain('detectIllustrationVisibleText')
    expect(routeSrc).toContain("status: 'shared_no_text'")
    expect(routeSrc).toContain('editVertexImage')

    const treatmentCardSrc = readFileSync(
      path.join(ROOT, 'src/components/blueprint/TreatmentCard.tsx'),
      'utf8'
    )
    expect(treatmentCardSrc).toContain('handleTranslateBeatIllustrations')
    expect(treatmentCardSrc).toContain('Translate Illustrations')
    expect(treatmentCardSrc).toContain('resolveBeatIllustrationUrl')

    const playerSrc = readFileSync(
      path.join(ROOT, 'src/components/blueprint/BlueprintStoryboardPlayer.tsx'),
      'utf8'
    )
    expect(playerSrc).toContain('resolveBeatIllustrationUrl')

    const reviewSrc = readFileSync(
      path.join(ROOT, 'src/components/blueprint/BlueprintReviewSection.tsx'),
      'utf8'
    )
    expect(reviewSrc).toContain('resolveBeatIllustrationUrl')
  })
})
