import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildChapterSpokenScript,
  formatPlayerClock,
  getNextChapterIndex,
  getPreviousChapterIndex,
  normalizeStoryboardPlayerBeats,
  resolveAvailableAudioLanguages,
  resolveBeatAudioForLanguage,
} from '@/lib/blueprint/storyboardPlayerHelpers'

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

    // Player capabilities: audio, background score, navigation controls, filmstrip, language controls, strict share-mode guard
    expect(playerSrc).toContain('ChapterMusicPlayer')
    expect(playerSrc).toContain('Score On')
    expect(playerSrc).toContain('Voice On')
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

    // Wired prominently into Shared Blueprint Link Hero (above the fold) + Chapters section
    const heroSrc = readSource('src/components/blueprint/BlueprintReviewHero.tsx')
    expect(heroSrc).toContain('onPlayStoryboard')
    expect(heroSrc).toContain('Play Storyboard')
    expect(shareViewerSrc).toContain('onPlayStoryboard=')
    expect(shareViewerSrc).toContain('<BlueprintStoryboardPlayer')
    expect(shareViewerSrc).toContain('mode="share"')
    expect(shareSectionSrc).toContain('Storyboard Player')
  })

  it('prominently showcases the Shared Blueprint & 15-Chapter Storyboard Player value proposition on the landing page', () => {
    const landingSrc = readSource('src/app/LandingPageClient.tsx')
    const spotlightSrc = readSource('src/components/landing/BlueprintStoryboardSpotlight.tsx')
    const gatewaySrc = readSource('src/components/landing/DualTrackGatewayStrip.tsx')
    const landingCopySrc = readSource('src/config/landing/worldClassLandingCopy.ts')

    // Mounted right after DualTrackGatewayStrip and ahead of StudioGuidedTourSection
    const gatewayIdx = landingSrc.indexOf('<DualTrackGatewayStrip />')
    const spotlightIdx = landingSrc.indexOf('<BlueprintStoryboardSpotlight />')
    const tourIdx = landingSrc.indexOf('<StudioGuidedTourSection />')
    expect(gatewayIdx).toBeGreaterThan(-1)
    expect(spotlightIdx).toBeGreaterThan(gatewayIdx)
    expect(tourIdx).toBeGreaterThan(spotlightIdx)

    // Clearly communicates < 30 min turnaround, 15-chapter storyboard vs Full 4K distinction, and automated self-service sharing
    expect(spotlightSrc).toContain('Under 30 Minutes')
    expect(spotlightSrc).toContain('15-Chapter Storyboard Player')
    expect(spotlightSrc).toContain('Full 4K Motion Production')
    expect(spotlightSrc).toContain('Automated Self-Service')
    expect(spotlightSrc).toContain('Self-Service Family &amp; Memoir')
    expect(spotlightSrc).toContain('White-Label Agencies &amp; Agents')
    expect(spotlightSrc).toContain('getPipelineDemoBlueprintHref')

    // Gateway and Blueprint Room copy aligned
    expect(gatewaySrc).toContain('15-chapter Narrated Storyboard Player')
    expect(gatewaySrc).toContain('Automated Self-Service Blueprints:')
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
    expect(playerSrc).toContain('Switch to {code}')
  })
})
