import { describe, it, expect } from 'vitest'
import {
  isPhotorealisticBeatStyle,
  recommendArtStyleForStoryline,
  resolveEffectiveBeatArtStyle,
} from '@/lib/blueprint/beatArtStyleRecommendation'
import { buildBeatStoryboardPrompt } from '@/app/api/blueprint/beats/illustrate/route'
import { getArtStyleNegativeTerms, getArtStylePromptSuffix } from '@/lib/vision/artStyle'
import type { ArtStyleSpec } from '@/lib/artStyle/globalArtStyle'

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

  it('uses custom Blueprint ArtStyleSpec directives and medium on beat illustrations', () => {
    const customSpec: ArtStyleSpec = {
      title: 'Warm Gouache Storybook',
      medium: 'painterly',
      presetId: 'custom',
      stylePrompt: 'hand-painted warm gouache storybook illustration, visible dry-brush paper grain, golden autumn palette',
      characterRefDirective: 'gouache character portrait',
      locationRefDirective: 'gouache environment plate',
      propRefDirective: 'gouache prop plate',
      videoMotionDirective: 'painterly brush motion',
      negativeTerms: ['photorealistic DSLR', '3D plastic CGI'],
      confirmed: true,
    }

    const resolved = resolveEffectiveBeatArtStyle({
      genre: 'Thriller Drama',
      artStyle: 'Warm Gouache Storybook',
      artStyleSpec: customSpec,
    })

    expect(resolved.source).toBe('blueprint_spec')
    expect(resolved.isPhotorealistic).toBe(false)
    expect(resolved.promptSuffix).toContain('hand-painted warm gouache storybook illustration')
    expect(resolved.negativeTerms).toContain('photorealistic DSLR')

    const prompt = buildBeatStoryboardPrompt({
      beat: { title: '3. The Harbor Bench', synopsis: 'Ray sketches two trade-off curves on a whiteboard.' },
      beatIndex: 2,
      variant: { tone: 'Warm comedic coaching' },
      artStyleId: resolved.styleId,
      artStyleSuffix: resolved.promptSuffix,
      negativeTerms: resolved.negativeTerms,
      isPhotorealistic: resolved.isPhotorealistic,
    })

    expect(prompt).toContain('16:9 widescreen production keyframe for Chapter 3: "The Harbor Bench".')
    expect(prompt).toContain('hand-painted warm gouache storybook illustration')
    expect(prompt).toContain('Strictly avoid: photorealistic DSLR, 3D plastic CGI.')
  })
})

describe('resolveEffectiveBeatArtStyle', () => {
  it('honors Blueprint locked artStyle even when storyline keywords suggest another preset', () => {
    const resolved = resolveEffectiveBeatArtStyle({
      genre: 'Cyberpunk Anime Thriller',
      visual_style: 'Anime cel shading',
      artStyle: 'watercolor',
    })
    expect(resolved.source).toBe('blueprint_preset')
    expect(resolved.styleId).toBe('watercolor')
    expect(resolved.styleName).toBe('Watercolor')
    expect(resolved.isPhotorealistic).toBe(false)
  })

  it('falls back to storyline recommendation when Blueprint has no explicit artStyle', () => {
    const resolved = resolveEffectiveBeatArtStyle({
      genre: 'Cyberpunk Anime',
    })
    expect(resolved.source).toBe('storyline_recommendation')
    expect(resolved.styleId).toBe('anime-90s')
  })

  it('allows explicit request override to take precedence over Blueprint artStyle', () => {
    const resolved = resolveEffectiveBeatArtStyle(
      { genre: 'Drama', artStyle: 'photorealistic' },
      { requestedArtStyle: 'ghibli' }
    )
    expect(resolved.source).toBe('request_override')
    expect(resolved.styleId).toBe('ghibli')
    expect(resolved.isPhotorealistic).toBe(false)
  })
})
