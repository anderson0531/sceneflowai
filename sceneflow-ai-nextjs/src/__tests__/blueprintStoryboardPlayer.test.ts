import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildChapterSpokenScript,
  formatPlayerClock,
  getKenBurnsMotionForChapter,
  getNextChapterIndex,
  getPreviousChapterIndex,
  KEN_BURNS_PRESETS,
  matchPublishedAudioLanguage,
  normalizeAudioLanguageCodes,
  normalizeStoryboardPlayerBeats,
  resolveAvailableAudioLanguages,
  resolveBeatAudioForLanguage,
} from '@/lib/blueprint/storyboardPlayerHelpers'
import {
  formatStoryboardCopy,
  getLocalizedMusicMoodLabel,
  getStoryboardPlayerCopy,
  hasBuiltInStoryboardPlayerLocale,
  STORYBOARD_PLAYER_COPY,
  STORYBOARD_PLAYER_COPY_KEYS,
} from '@/lib/blueprint/storyboardPlayerCopy'
import {
  BLUEPRINT_SHARE_FIELD_COPY,
  getBlueprintShareFieldCopy,
} from '@/lib/blueprint/blueprintShareFieldCopy'
import {
  applyShareTranslationsToAR,
  applyShareTranslationsToVariant,
  collectShareTranslatableStrings,
} from '@/lib/blueprint/useShareBlueprintTranslation'

const root = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')

describe('Blueprint Storyboard Player helpers', () => {
  it('normalizes beats cleanly without redundant leading chapter numbers', () => {
    const beats = normalizeStoryboardPlayerBeats([
      {
        title: '1. The Hidden Load',
        synopsis: 'Nadia uncovers the hidden grid drain.',
        eraOrAge: 'T-Minus 40 Min',
        minutes: 2.5,
        imageUrl: 'https://blob.example/ch1.png',
        characters: ['Nadia', 'Marcus'],
      },
      {
        title: 'Chapter 2: Blood on the Lines',
        intent: 'Escalation beneath the city',
        minutes: '3',
        storyboardStillUrl: 'https://blob.example/ch2.png',
      },
    ])

    expect(beats).toHaveLength(2)
    expect(beats[0]?.chapterNumber).toBe('01')
    expect(beats[0]?.title).toBe('The Hidden Load')
    expect(beats[0]?.imageUrl).toBe('https://blob.example/ch1.png')
    expect(beats[0]?.minutes).toBe(2.5)
    expect(beats[0]?.characters).toEqual(['Nadia', 'Marcus'])

    expect(beats[1]?.chapterNumber).toBe('02')
    expect(beats[1]?.title).toBe('Blood on the Lines')
    expect(beats[1]?.synopsis).toBe('Escalation beneath the city')
    expect(beats[1]?.imageUrl).toBe('https://blob.example/ch2.png')
    expect(beats[1]?.minutes).toBe(3)
  })

  it('builds spoken chapter script and formats playback clocks accurately', () => {
    const [beat] = normalizeStoryboardPlayerBeats([
      {
        title: '1. The Hidden Load',
        eraOrAge: 'Midnight',
        synopsis: 'The substation hums.',
        impact: 'The blackout begins.',
      },
    ])
    expect(buildChapterSpokenScript(beat!)).toBe(
      'Chapter 1: The Hidden Load. Midnight. The substation hums. Impact: The blackout begins.'
    )

    expect(formatPlayerClock(0)).toBe('0:00')
    expect(formatPlayerClock(9)).toBe('0:09')
    expect(formatPlayerClock(84.7)).toBe('1:24')
    expect(formatPlayerClock(NaN)).toBe('0:00')
  })

  it('navigates chapter indices safely and collects published share audio languages', () => {
    expect(getNextChapterIndex(0, 15)).toBe(1)
    expect(getNextChapterIndex(14, 15)).toBeNull()
    expect(getPreviousChapterIndex(0, 15)).toBe(0)
    expect(getPreviousChapterIndex(5, 15)).toBe(4)

    expect(
      resolveAvailableAudioLanguages(
        {
          en: { core: { url: 'https://blob.example/en-core.mp3', textHash: 'h1' } },
          es: {},
        },
        {
          es: { '0': { url: 'https://blob.example/es-beat0.mp3', textHash: 'h2' } },
          fr: {},
        }
      )
    ).toEqual(['en', 'es'])
  })

  it('mounts BlueprintStoryboardPlayer on both Blueprint Studio and Shared Blueprint links with audio, music, navigation, and language controls', () => {
    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const studioCardSrc = readSource('src/components/blueprint/TreatmentCard.tsx')
    const shareViewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const shareSectionSrc = readSource('src/components/blueprint/BlueprintReviewSection.tsx')

    // Player capabilities: audio, background score, navigation controls, filmstrip, language controls, localized labels, strict share-mode guard
    expect(playerSrc).toContain('ChapterMusicPlayer')
    expect(playerSrc).toContain('uiCopy.scoreOn')
    expect(playerSrc).toContain('uiCopy.voiceOn')
    expect(playerSrc).toContain('SkipBack')
    expect(playerSrc).toContain('SkipForward')
    expect(playerSrc).toContain('GroupedLanguageSelector')
    expect(playerSrc).toContain('availableAudioLanguages')
    expect(playerSrc).toContain('data-chapter-thumb')
    expect(playerSrc).toContain("if (mode !== 'studio' || !allowTts) return null")

    // Wired prominently into Blueprint Studio top toolbar (visible immediately upon opening)
    const toolbarIdx = studioCardSrc.indexOf('/* Primary Storyboard Player CTA')
    const tabsIdx = studioCardSrc.indexOf('<TabsContent value="beats"')
    expect(toolbarIdx).toBeGreaterThan(-1)
    expect(tabsIdx).toBeGreaterThan(toolbarIdx)
    expect(studioCardSrc).toContain('<BlueprintStoryboardPlayer')
    expect(studioCardSrc).toContain('mode="studio"')
    expect(studioCardSrc).toContain('Play Storyboard')

    // Wired prominently into Shared Blueprint Link Hero (above the fold) + Chapters section (localized)
    const heroSrc = readSource('src/components/blueprint/BlueprintReviewHero.tsx')
    expect(heroSrc).toContain('onPlayStoryboard')
    expect(heroSrc).toContain('playerCopy.playStoryboard')
    expect(shareViewerSrc).toContain('onPlayStoryboard=')
    expect(shareViewerSrc).toContain('<BlueprintStoryboardPlayer')
    expect(shareViewerSrc).toContain('mode="share"')
    expect(shareSectionSrc).toContain('getStoryboardPlayerCopy(locale).playerTitle')
  })

  it('prominently showcases the Shared Blueprint & 15-Chapter Storyboard Player value proposition on the landing page', () => {
    const landingSrc = readSource('src/app/LandingPageClient.tsx')
    const spotlightSrc = readSource('src/components/landing/BlueprintStoryboardSpotlight.tsx')
    const gatewaySrc = readSource('src/components/landing/DualTrackGatewayStrip.tsx')
    const landingCopySrc = readSource('src/config/landing/worldClassLandingCopy.ts')

    // Mounted at the opening of Act 02 (How SceneFlow Works), ahead of StudioGuidedTourSection and DualTrackGatewayStrip (Act 03 Monetization)
    const howItWorksIdx = landingSrc.indexOf('id="how-it-works"')
    const spotlightIdx = landingSrc.indexOf('<BlueprintStoryboardSpotlight />')
    const tourIdx = landingSrc.indexOf('<StudioGuidedTourSection />')
    const gatewayIdx = landingSrc.indexOf('<DualTrackGatewayStrip')
    expect(howItWorksIdx).toBeGreaterThan(-1)
    expect(spotlightIdx).toBeGreaterThan(howItWorksIdx)
    expect(tourIdx).toBeGreaterThan(spotlightIdx)
    expect(gatewayIdx).toBeGreaterThan(tourIdx)

    // Clearly communicates < 30 min turnaround, 15-chapter storyboard vs Full 4K distinction, and automated self-service sharing
    expect(spotlightSrc).toContain('Under 30 Minutes')
    expect(spotlightSrc).toContain('15-Chapter Storyboard Player')
    expect(spotlightSrc).toContain('Full 4K Motion Production')
    expect(spotlightSrc).toContain('Automated Self-Service')
    expect(spotlightSrc).toContain('Self-Service Family &amp; Memoir')
    expect(spotlightSrc).toContain('White-Label Video Service Providers')
    expect(spotlightSrc).toContain('getPipelineDemoBlueprintHref')

    // Gateway and Blueprint Room copy aligned
    expect(gatewaySrc).toContain('15-chapter Narrated Storyboard Player')
    expect(gatewaySrc).toContain('Automated Client Blueprints & Photo Likeness:')
    expect(landingCopySrc).toContain('15-Chapter Storyboard Player')
    expect(landingCopySrc).toContain('Automated Self-Service Sharing & Client Signoff')
  })

  it('resolves beat audio cleanly across BCP-47 language codes and awaits chapter audio publishing in Studio', () => {
    const beatAudioByLang = {
      en: { '0': { url: 'https://blob.example/en-0.mp3', textHash: 'h0' } },
      zh: { '0': { url: 'https://blob.example/zh-0.mp3', textHash: 'h1' } },
    }

    const exact = resolveBeatAudioForLanguage(beatAudioByLang, 'en')
    expect(exact.matchedLanguage).toBe('en')
    expect(exact.beatAudioMap?.['0']?.url).toBe('https://blob.example/en-0.mp3')
    expect(exact.publishedBeatLanguages).toEqual(['en', 'zh'])

    const bcp47 = resolveBeatAudioForLanguage(beatAudioByLang, 'en-US')
    expect(bcp47.matchedLanguage).toBe('en')
    expect(bcp47.beatAudioMap?.['0']?.url).toBe('https://blob.example/en-0.mp3')

    const chinese = resolveBeatAudioForLanguage(beatAudioByLang, 'zh-CN')
    expect(chinese.matchedLanguage).toBe('zh')
    expect(chinese.beatAudioMap?.['0']?.url).toBe('https://blob.example/zh-0.mp3')

    const unpublished = resolveBeatAudioForLanguage(beatAudioByLang, 'es')
    expect(unpublished.matchedLanguage).toBeNull()
    expect(unpublished.beatAudioMap).toBeUndefined()
    expect(unpublished.publishedBeatLanguages).toEqual(['en', 'zh'])

    const createShareHelper = readSource('src/lib/blueprint/createBlueprintShare.ts')
    const createShareRoute = readSource('src/app/api/blueprint/share/create/route.ts')
    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const sidePanelSrc = readSource('src/components/blueprint/SidePanelTabs.tsx')

    // Phase 2 beat audio generation must be awaited (not detached fire-and-forget)
    expect(createShareHelper).not.toContain('void (async () => {')
    expect(createShareHelper).toContain("scope: 'beats'")
    expect(createShareHelper).toContain('beatsReady')
    expect(createShareRoute).toContain('hydrateCachedShareBeatAudio')

    // Studio panel displays Storyboard chapter readiness and live progress
    expect(sidePanelSrc).toContain('beatCountsByLang')
    expect(sidePanelSrc).toContain('Storyboard Player (')

    // Player handles autoplay block and unpublished audio clearly
    expect(playerSrc).toContain('autoplayBlocked')
    expect(playerSrc).toContain('uiCopy.switchToLang')
  })

  it('translates all Storyboard Player control labels, chapters, and mood tags across all 14 built-in locales plus dynamic fallback', () => {
    const en = STORYBOARD_PLAYER_COPY.en
    expect(en.playStoryboard).toBe('Play Storyboard')
    expect(en.voiceOn).toBe('Voice On')
    expect(en.scoreOn).toBe('Score On')

    const nonEnLocales = [
      'es',
      'pt',
      'hi',
      'zh-CN',
      'ar',
      'th',
      'ja',
      'ko',
      'de',
      'fr',
      'it',
      'nl',
      'ru',
    ] as const

    for (const loc of nonEnLocales) {
      const copy = getStoryboardPlayerCopy(loc)
      for (const key of STORYBOARD_PLAYER_COPY_KEYS) {
        expect(copy[key], `${loc}.${key} must be non-empty`).toBeTruthy()
      }
      expect(copy.play, `${loc}.play`).not.toBe(en.play)
      expect(copy.chapter, `${loc}.chapter`).not.toBe(en.chapter)
      expect(copy.voiceOn, `${loc}.voiceOn`).not.toBe(en.voiceOn)
      expect(copy.scoreOn, `${loc}.scoreOn`).not.toBe(en.scoreOn)
      expect(copy.captions, `${loc}.captions`).not.toBe(en.captions)
      expect(copy.close, `${loc}.close`).not.toBe(en.close)
    }

    expect(
      formatStoryboardCopy(getStoryboardPlayerCopy('es').chapterOf, { current: '03', total: '15' })
    ).toBe('Capítulo 03 de 15')
    expect(
      formatStoryboardCopy(getStoryboardPlayerCopy('th').chapterOf, { current: '02', total: '15' })
    ).toBe('บทที่ 02 จาก 15')
    expect(getLocalizedMusicMoodLabel(getStoryboardPlayerCopy('fr'), 'thriller_scifi')).toBe(
      'Musique thriller atmosphérique'
    )

    expect(hasBuiltInStoryboardPlayerLocale('es-MX')).toBe(true)
    expect(hasBuiltInStoryboardPlayerLocale('zh-TW')).toBe(true)
    expect(hasBuiltInStoryboardPlayerLocale('vi')).toBe(false)
    expect(hasBuiltInStoryboardPlayerLocale('tr')).toBe(false)

    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    expect(playerSrc).toContain('dynamicUiCopyCache')
    expect(playerSrc).toContain('translatedStudioContentByKey')
    expect(playerSrc).toContain('dir={textDirection}')
  })

  it('filters the shared link language selector strictly to languages with generated audio', () => {
    expect(normalizeAudioLanguageCodes(['en-US', 'en', 'zh-CN', 'ES', 'es-MX'])).toEqual([
      'en',
      'zh',
      'es',
    ])
    expect(normalizeAudioLanguageCodes([])).toEqual([])
    expect(matchPublishedAudioLanguage('zh', ['en', 'zh-CN'])).toBe('zh-CN')
    expect(matchPublishedAudioLanguage('es', ['en', 'es'])).toBe('es')

    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const shareViewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const shareLangControlsSrc = readSource('src/components/blueprint/BlueprintShareLanguageControls.tsx')

    // Shared Storyboard Player uses GroupedLanguageSelector filtered strictly to generated beat audio languages
    expect(playerSrc).toContain('filterCodes={shareAudioFilterCodes}')
    expect(shareViewerSrc).toContain('availableAudioLanguages={resolvedBeatAudio.publishedBeatLanguages}')

    // Shared Blueprint header language control supports and receives generated audio filterCodes
    expect(shareLangControlsSrc).toContain('filterCodes?: string[]')
    expect(shareLangControlsSrc).toContain('filterCodes={filterCodes && filterCodes.length > 0 ? filterCodes : undefined}')
    expect(shareViewerSrc).toContain('publishedFilterCodes.length > 0 ? publishedFilterCodes : undefined')
  })

  it('translates Shared Blueprint field labels, Audience Resonance, cast names, and initializes audio from generated languages', () => {
    const enFields = BLUEPRINT_SHARE_FIELD_COPY.en
    for (const loc of ['es', 'pt', 'hi', 'zh-CN', 'ar', 'th', 'ja', 'ko', 'de', 'fr', 'it', 'nl', 'ru'] as const) {
      const f = getBlueprintShareFieldCopy(loc)
      expect(f.audienceResonance, `${loc}.audienceResonance`).not.toBe(enFields.audienceResonance)
      expect(f.targetAudience, `${loc}.targetAudience`).not.toBe(enFields.targetAudience)
      expect(f.strengths, `${loc}.strengths`).not.toBe(enFields.strengths)
      expect(f.gaps, `${loc}.gaps`).not.toBe(enFields.gaps)
      expect(f.listen, `${loc}.listen`).not.toBe(enFields.listen)
    }

    const sampleVariant = {
      title: 'Phase Balance',
      genre: 'Sci-Fi Thriller',
      format_length: 'Short Film',
      character_descriptions: [
        { name: 'Nadia Chen', role: 'Grid Operator', description: 'Dissident engineer' },
      ],
      beats: [
        { title: 'The Hidden Load', synopsis: 'Power surges.', characters: ['Nadia Chen'] },
      ],
    }
    const sampleAR = {
      analysis: {
        overallScore: 88,
        isReadyForProduction: true,
        summary: 'Strong tension and emotional core.',
        categories: [{ name: 'Pacing & Structure', score: 90 }],
        strengths: ['Compelling protagonist'],
        improvements: ['Deepen Act II stakes'],
      },
    }

    const collected = collectShareTranslatableStrings(sampleVariant, sampleAR as any)
    expect(collected).toContain('Nadia Chen')
    expect(collected).toContain('Grid Operator')
    expect(collected).toContain('Short Film')
    expect(collected).toContain('Pacing & Structure')
    expect(collected).toContain('Compelling protagonist')
    expect(collected).toContain('Deepen Act II stakes')

    const mockTranslate = (s: string) => `[es] ${s}`
    const translatedVariant = applyShareTranslationsToVariant(sampleVariant, mockTranslate)!
    const translatedAR = applyShareTranslationsToAR(sampleAR as any, mockTranslate)!

    expect(translatedVariant.character_descriptions[0].name).toBe('[es] Nadia Chen')
    expect(translatedVariant.character_descriptions[0].role).toBe('[es] Grid Operator')
    expect(translatedVariant.beats[0].characters[0]).toBe('[es] Nadia Chen')
    expect(translatedAR.analysis?.categories[0]?.name).toBe('[es] Pacing & Structure')
    expect(translatedAR.analysis?.strengths[0]).toBe('[es] Compelling protagonist')
    expect(translatedAR.analysis?.improvements[0]).toBe('[es] Deepen Act II stakes')

    const shareViewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const coreSrc = readSource('src/components/blueprint/BlueprintCoreContent.tsx')
    const arPanelSrc = readSource('src/components/blueprint/BlueprintShareResonancePanel.tsx')

    // Never overwrite localStorage with 'en' before share payload loads generated audio languages
    expect(shareViewerSrc).toContain('languageInitializedRef.current')
    expect(shareViewerSrc).toContain('useShareBlueprintTranslation')
    expect(shareViewerSrc).toContain('snapshot={localizedArSnapshot}')
    expect(coreSrc).toContain('getBlueprintShareFieldCopy')
    expect(arPanelSrc).toContain('getBlueprintShareFieldCopy')
  })

  it('applies varied Ken Burns pan-and-zoom motion per chapter and expands the still frame edge-to-edge without captions in fullscreen', () => {
    expect(KEN_BURNS_PRESETS).toHaveLength(6)
    const ch0 = getKenBurnsMotionForChapter(0, 22)
    const ch1 = getKenBurnsMotionForChapter(1, 22)
    const ch6 = getKenBurnsMotionForChapter(6, 0)
    const chLong = getKenBurnsMotionForChapter(2, 120)

    expect(ch0.id).not.toBe(ch1.id)
    expect(ch0.keyframeName).toBe(ch6.keyframeName)
    expect(ch0.durationSec).toBe(22)
    expect(ch6.durationSec).toBe(16)
    expect(chLong.durationSec).toBe(45)

    for (const preset of KEN_BURNS_PRESETS) {
      expect(preset.fromTransform).toMatch(/translate3d\(/)
      expect(preset.toTransform).toMatch(/translate3d\(/)
      expect(preset.fromTransform).not.toBe(preset.toTransform)
    }

    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    expect(playerSrc).toContain('KEN_BURNS_KEYFRAMES_CSS')
    expect(playerSrc).toContain('getKenBurnsMotionForChapter(activeBeat.index, durationSec)')
    expect(playerSrc).toContain('data-ken-burns={kenBurns.id}')
    expect(playerSrc).toContain("animationPlayState: isPlaying ? 'running' : 'paused'")
    expect(playerSrc).toContain('prefers-reduced-motion: reduce')

    // Fullscreen expands the still frame to full screen and hides the caption panel
    expect(playerSrc).toContain("data-fullscreen-frame={isFullscreen ? 'true' : 'false'}")
    expect(playerSrc).toContain('{!isFullscreen && showCaptions ? (')
    expect(playerSrc).toContain('fsControlsVisible')
  })
})
