import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildBlueprintChapterMusicPrompt,
  CHAPTER_MUSIC_MOOD_ORDER,
  CURATED_CINEMATIC_SCORE_URLS,
  resolveChapterMusicMood,
  resolveShareChapterMusicSource,
} from '@/lib/blueprint/chapterBackgroundMusic'

const root = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')

describe('Blueprint Share chapter background music', () => {
  it('matches genre and tone to appropriate cinematic underscore moods', () => {
    expect(
      resolveChapterMusicMood({
        title: 'The Faraday Protocol',
        genre: 'Sci-Fi Thriller',
        tone: 'Tense, atmospheric, subterranean suspense',
      })
    ).toBe('thriller_scifi')

    expect(
      resolveChapterMusicMood({
        title: 'Oceanfront Residence',
        contentIntent: 'real_estate',
        isRealEstateTour: true,
      })
    ).toBe('luxury_ambient')

    expect(
      resolveChapterMusicMood({
        title: 'Inside the Grid',
        genre: 'Investigative Documentary',
        tone: 'Grounded and thoughtful',
      })
    ).toBe('documentary')

    expect(
      resolveChapterMusicMood({
        title: 'Starlight Crossing',
        genre: 'Epic Fantasy Adventure',
      })
    ).toBe('epic_adventure')

    expect(
      resolveChapterMusicMood({
        title: 'Letters Home',
        genre: 'Family Memoir',
        tone: 'Warm and heartfelt',
      })
    ).toBe('intimate_warm')

    expect(
      resolveChapterMusicMood({
        title: 'Dockside Playbook',
        genre: 'Comedic Life Coaching',
        tone: 'Wry, witty, uplifting mentor comedy',
      })
    ).toBe('upbeat_modern')

    expect(resolveChapterMusicMood({ title: 'Untitled' })).toBe('prestige_drama')
  })

  it('builds strictly instrumental Lyria underscore prompts tailored to the Blueprint', () => {
    const { mood, prompt } = buildBlueprintChapterMusicPrompt({
      title: 'The Faraday Protocol',
      genre: 'Sci-Fi Thriller',
      tone: 'Cold, high-stakes tension',
      setting: 'Subterranean power vaults beneath Chicago',
    })

    expect(mood).toBe('thriller_scifi')
    expect(prompt.toLowerCase()).toContain('instrumental')
    expect(prompt.toLowerCase()).toContain('zero vocals')
    expect(prompt).toContain('Sci-Fi Thriller')
    expect(prompt).toContain('Subterranean power vaults')
  })

  it('prefers creator-generated chapterMusicUrl and resolves every mood to a distinct studio cinematic MP3 without oscillator humming', () => {
    const custom = resolveShareChapterMusicSource({
      chapterMusicUrl: 'https://blob.example/chapter-underscore.mp3',
      chapterMusicMood: 'thriller_scifi',
      treatment: { genre: 'Sci-Fi Thriller' },
    })
    expect(custom.mode).toBe('url')
    if (custom.mode === 'url') {
      expect(custom.url).toBe('https://blob.example/chapter-underscore.mp3')
    }

    const realEstate = resolveShareChapterMusicSource({
      treatment: { contentIntent: 'real_estate', isRealEstateTour: true },
    })
    expect(realEstate.mode).toBe('url')
    expect(realEstate.mood).toBe('luxury_ambient')
    if (realEstate.mode === 'url') {
      expect(realEstate.url).toBe(CURATED_CINEMATIC_SCORE_URLS.luxury_ambient)
    }

    const thrillerScore = resolveShareChapterMusicSource({
      treatment: { genre: 'Sci-Fi Thriller' },
    })
    expect(thrillerScore.mode).toBe('url')
    expect(thrillerScore.mood).toBe('thriller_scifi')
    expect(thrillerScore.profile.filterCutoffHz).toBeLessThan(800)

    // Every mood resolves to a distinct studio-mastered MP3 URL (zero synth drone fallback)
    const resolvedUrls = new Set<string>()
    for (const mood of CHAPTER_MUSIC_MOOD_ORDER) {
      const resolved = resolveShareChapterMusicSource({ chapterMusicMood: mood })
      expect(resolved.mode).toBe('url')
      if (resolved.mode === 'url') {
        expect(resolved.url).toMatch(/^https:\/\/.*\.mp3$/i)
        resolvedUrls.add(resolved.url)
      }
    }
    expect(resolvedUrls.size).toBe(CHAPTER_MUSIC_MOOD_ORDER.length)

    // Guardrail: ChapterMusicPlayer never uses Web Audio oscillator drones
    const playerSrc = readSource('src/lib/blueprint/chapterMusicPlayer.ts')
    expect(playerSrc).not.toContain('createOscillator')
  })

  it('wires chapter background music and Score toggle into IllustratedBeatsList and removes viewer generation from shared links', () => {
    const viewerSrc = readSource('src/components/blueprint/BlueprintShareViewer.tsx')
    const sectionSrc = readSource('src/components/blueprint/BlueprintReviewSection.tsx')
    const routeSrc = readSource('src/app/api/blueprint/share/[token]/audio/generate/route.ts')
    const sidePanelSrc = readSource('src/components/blueprint/SidePanelTabs.tsx')

    // Viewer cannot trigger audio generation on the shared link
    expect(viewerSrc).not.toContain('handleGenerateJitAudio')
    expect(viewerSrc).not.toContain('Generate audio')
    expect(viewerSrc).not.toContain('/audio/generate')
    expect(sectionSrc).not.toContain('Generate chapter audio')
    expect(routeSrc).toContain('Audio generation is restricted to the Blueprint creator in Studio.')

    // Background music wired into chapter narration playback with Score On/Off toggle
    expect(sectionSrc).toContain('ChapterMusicPlayer')
    expect(sectionSrc).toContain('resolveShareChapterMusicSource')
    expect(sectionSrc).toContain('Score On')
    expect(sectionSrc).toContain('Score Off')
    expect(viewerSrc).toContain('chapterMusicUrl')
    expect(viewerSrc).toContain('chapterMusicMood')

    // Creator panel displays published audio languages intentionally
    expect(sidePanelSrc).toContain('publishedAudioLanguages')
  })
})
