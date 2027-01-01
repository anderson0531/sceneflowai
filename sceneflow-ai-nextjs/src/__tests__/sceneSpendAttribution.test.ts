import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  extractSceneSpendAttribution,
  normalizeSpendCategory,
  normalizeSpendResolution,
  readSceneSpendMap,
  readSceneSubBudgets,
} from '@/lib/credits/sceneBudgetTypes'

describe('Scene-level spend attribution & sub-budget parsing', () => {
  it('normalizes asset categories across clips, stills, audio, render, and localization', () => {
    expect(normalizeSpendCategory('clips')).toBe('clips')
    expect(normalizeSpendCategory('veo_video_1080p')).toBe('clips')
    expect(normalizeSpendCategory('nano_banana_frame')).toBe('stills')
    expect(normalizeSpendCategory('elevenlabs_tts_voice')).toBe('audio')
    expect(normalizeSpendCategory('topaz_upscale_4k')).toBe('render')
    expect(normalizeSpendCategory('multilanguage_dub')).toBe('localization')
    expect(normalizeSpendCategory('unknown_op')).toBe('other')
  })

  it('normalizes resolution buckets consistently', () => {
    expect(normalizeSpendResolution('360p')).toBe('360p')
    expect(normalizeSpendResolution('720p')).toBe('720p')
    expect(normalizeSpendResolution('1080p')).toBe('1080p')
    expect(normalizeSpendResolution('4K')).toBe('4k')
    expect(normalizeSpendResolution('2160p')).toBe('4k')
    expect(normalizeSpendResolution('pro')).toBe('1080p')
    expect(normalizeSpendResolution('standard')).toBe('720p')
    expect(normalizeSpendResolution(null)).toBeNull()
  })

  it('extracts sceneId, category, resolution, and retake signal from CreditService meta', () => {
    const retakeAttr = extractSceneSpendAttribution('proj-1', {
      sceneId: 'scene-2',
      segmentId: 'seg-2a',
      beatId: 'beat-2a',
      assetCategory: 'clips',
      resolution: '1080p',
      takeNumber: 3,
    })
    expect(retakeAttr).toEqual({
      sceneId: 'scene-2',
      segmentId: 'seg-2a',
      beatId: 'beat-2a',
      category: 'clips',
      resolution: '1080p',
      isRetake: true,
    })

    const firstTakeAttr = extractSceneSpendAttribution('proj-1', {
      sceneIndex: 0,
      operation: 'image_still_2k',
      resolution: '720p',
      takeNumber: 1,
    })
    expect(firstTakeAttr).toEqual({
      sceneId: 'scene-1',
      category: 'stills',
      resolution: '720p',
      isRetake: false,
    })

    const regenAttr = extractSceneSpendAttribution('proj-1', {
      sceneId: 'scene-4',
      assetCategory: 'localization',
      isRegenerate: true,
    })
    expect(regenAttr?.category).toBe('localization')
    expect(regenAttr?.isRetake).toBe(true)
  })

  it('parses metadata.sceneSpendBySceneId safely and ignores malformed entries', () => {
    const parsed = readSceneSpendMap({
      sceneSpendBySceneId: {
        'scene-1': {
          totalCredits: 640,
          baseCredits: 400,
          retakeCredits: 240,
          retakeCount: 2,
          byCategory: {
            stills: 40,
            clips: 550,
            audio: 50,
            render: 0,
            localization: 0,
            other: 0,
          },
          byResolution: { '720p': 200, '1080p': 400 },
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        '': { totalCredits: 999 },
        broken: null,
      },
    })

    expect(Object.keys(parsed)).toEqual(['scene-1'])
    expect(parsed['scene-1']).toMatchObject({
      totalCredits: 640,
      baseCredits: 400,
      retakeCredits: 240,
      retakeCount: 2,
      byCategory: {
        stills: 40,
        clips: 550,
        audio: 50,
        render: 0,
        localization: 0,
        other: 0,
      },
      byResolution: { '720p': 200, '1080p': 400 },
    })
  })

  it('parses metadata.creditsBudgetParams.sceneSubBudgets and preserves softCapEnabled=false', () => {
    const parsed = readSceneSubBudgets({
      creditsBudgetParams: {
        sceneSubBudgets: {
          'scene-1': {
            subBudgetCredits: 850,
            videoQualityOverride: 'draft',
            softCapEnabled: false,
            note: 'Hero montage',
          },
          'scene-2': {
            deliveryModeOverride: 'still_ken_burns',
            videoQualityOverride: 'none',
            frameIterationsOverride: 1.5,
          },
        },
      },
    })

    expect(parsed['scene-1']).toEqual({
      subBudgetCredits: 850,
      videoQualityOverride: 'draft',
      softCapEnabled: false,
      note: 'Hero montage',
    })
    expect(parsed['scene-2']).toEqual({
      deliveryModeOverride: 'still_ken_burns',
      videoQualityOverride: 'none',
      frameIterationsOverride: 1.5,
    })
  })

  it('keeps atomic project + scene spend updates inside one PostgreSQL UPDATE statement', () => {
    const src = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/credits/projectBudget.ts'),
      'utf8'
    )
    const incrementFn = src.slice(
      src.indexOf('async function atomicIncrementCreditsUsed'),
      src.indexOf('export async function setProjectCreditsUsed')
    )
    expect(incrementFn).toContain('sceneSpendBySceneId')
    expect(incrementFn).toContain('UPDATE projects')
    expect(incrementFn).toContain("RETURNING (metadata->>'creditsUsed')::int AS credits_used")
    expect(incrementFn).not.toMatch(/Project\.findByPk/)
    expect(incrementFn).not.toMatch(/\.save\(/)
  })

  it('wires GET + PATCH endpoints on /api/projects/[id]/budget', () => {
    const routeSrc = fs.readFileSync(
      path.join(process.cwd(), 'src/app/api/projects/[id]/budget/route.ts'),
      'utf8'
    )
    expect(routeSrc).toMatch(/export\s+async\s+function\s+GET\s*\(/)
    expect(routeSrc).toMatch(/export\s+async\s+function\s+PATCH\s*\(/)
    expect(routeSrc).toContain('sceneSpendBySceneId')
    expect(routeSrc).toContain('sceneSubBudgets')
  })
})
