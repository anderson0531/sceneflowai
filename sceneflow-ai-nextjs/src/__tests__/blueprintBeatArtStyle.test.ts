import { describe, it, expect } from 'vitest'
import {
  isPhotorealisticBeatStyle,
  recommendArtStyleForStoryline,
} from '@/lib/blueprint/beatArtStyleRecommendation'
import { buildBeatStoryboardPrompt } from '@/app/api/blueprint/beats/illustrate/route'
import { getArtStyleNegativeTerms, getArtStylePromptSuffix } from '@/lib/vision/artStyle'

describe('recommendArtStyleForStoryline', () => {
  it('recommends Cinematic Live-Action (photorealistic) for drama, thriller, documentary, and memoir storylines', () => {
    const thriller = recommendArtStyleForStoryline({
      genre: 'Conspiracy Thriller',
      tone: 'High-stakes nocturnal tension',
      logline: 'A grid engineer uncovers a hidden subterranean current beneath Chicago.',
    })
    expect(thriller.styleId).toBe('photorealistic')
    expect(thriller.styleName).toBe('Cinematic Live-Action')

    const doc = recommendArtStyleForStoryline({
      genre: 'Historical Documentary',
      logline: 'Tracing the rise of artificial intelligence from 1956 to today.',
    })
    expect(doc.styleId).toBe('photorealistic')
  })

  it('recommends stylized presets when the storyline calls for them', () => {
    expect(
      recommendArtStyleForStoryline({
        genre: 'Stylized 3D Dieselpunk Animated Series',
      }).styleId
    ).toBe('cinematic-3d')

    expect(
      recommendArtStyleForStoryline({
        genre: 'Cyberpunk Anime',
      }).styleId
    ).toBe('anime-90s')

    expect(
      recommendArtStyleForStoryline({
        genre: 'Family Animated Comedy',
        visual_style: 'Pixar-style expressive 3D',
      }).styleId
    ).toBe('pixar')

    expect(
      recommendArtStyleForStoryline({
        genre: 'SaaS Product Demo Explainer',
        visual_style: 'Clean flat vector motion graphics',
      }).styleId
    ).toBe('flat-vector')
  })

  it('honors an explicitly locked artStyle preset on the Blueprint variant', () => {
    const locked = recommendArtStyleForStoryline({
      genre: 'Mystery Drama',
      artStyle: 'concept-art',
    })
    expect(locked.styleId).toBe('concept-art')
  })
})

describe('buildBeatStoryboardPrompt', () => {
  it('frames photorealistic beats as live-action cinema film stills and excludes cartoon/illustration terms', () => {
    const prompt = buildBeatStoryboardPrompt({
      beat: {
        title: '1. The Hidden Load',
        synopsis: 'Nadia spots an unauthorized power draw on the substation monitors.',
        eraOrAge: 'Storm Night',
        characters: ['Nadia Koury'],
      },
      beatIndex: 0,
      variant: {
        genre: 'Conspiracy Thriller',
        tone: 'Tense, atmospheric',
        setting: 'Chicago underground substation',
      },
      artStyleId: 'photorealistic',
      artStyleSuffix: getArtStylePromptSuffix('photorealistic'),
      negativeTerms: getArtStyleNegativeTerms('photorealistic'),
    })

    expect(isPhotorealisticBeatStyle('photorealistic')).toBe(true)
    expect(prompt).toContain('Photorealistic 16:9 live-action cinema film still for Chapter 1: "The Hidden Load".')
    expect(prompt).not.toContain('storyboard keyframe illustration')
    expect(prompt).not.toContain('"1. The Hidden Load"')
    expect(prompt).toContain('Strictly avoid: anime, cartoon, illustration')
  })

  it('frames stylized beats with production keyframe wording and stylized suffix', () => {
    const prompt = buildBeatStoryboardPrompt({
      beat: {
        title: '2. Harbor Infiltration',
        synopsis: 'Juniper scales the salt-crusted brass pier under neon fog.',
      },
      beatIndex: 1,
      variant: {
        genre: 'Stylized 3D Animated Series',
        tone: 'Noir dieselpunk',
      },
      artStyleId: 'cinematic-3d',
      artStyleSuffix: getArtStylePromptSuffix('cinematic-3d'),
      negativeTerms: getArtStyleNegativeTerms('cinematic-3d'),
    })

    expect(isPhotorealisticBeatStyle('cinematic-3d')).toBe(false)
    expect(prompt).toContain('16:9 widescreen production keyframe for Chapter 2: "Harbor Infiltration".')
    expect(prompt).toContain('cinematic 3D render')
  })
})
