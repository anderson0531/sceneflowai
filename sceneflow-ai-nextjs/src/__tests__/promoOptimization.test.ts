import { describe, expect, it } from 'vitest'
import { readFileSync } from 'fs'
import path from 'path'
import {
  buildRenderedNarrationCueTracks,
  createCustomPromoShot,
  isCustomPromoShot,
  placePromoShot,
  sanitizePromoTimeline,
} from '@/lib/publish/promoTimeline'
import { normalizePromoModelPlan } from '@/lib/publish/promoPlanModel'
import { collectPromoPlanFindings } from '@/lib/publish/promoPlanFindings'
import {
  PRESET_MUSIC_BRIEFS,
  buildPromoMusicPromptForCampaign,
  buildPromoSceneFromPlan,
  buildPromoSceneMusicCues,
  hydratePromoSceneWithSharedShots,
} from '@/lib/publish/buildPromoScene'
import {
  buildSceneNavigationTimeline,
  sceneNavigationDurationSeconds,
} from '@/lib/script/sceneNavigationTiming'
import type { PromoShotCatalogEntry } from '@/lib/publish/promoShotCatalog'
import type { PromoTrailerBeatPlan } from '@/types/publishingAssets'
import type { SceneProductionData } from '@/components/vision/scene-production/types'

function readSource(relative: string): string {
  return readFileSync(path.join(process.cwd(), relative), 'utf8')
}

const CATALOG_FIXTURE: PromoShotCatalogEntry[] = [
  {
    sceneIndex: 0,
    sceneId: 'scene-0',
    heading: 'INT. CONVERTER VAULT - NIGHT',
    beatIndex: 0,
    beatId: 'b-open',
    beatKind: 'action',
    beatRole: 'opening',
    label: 'Steam escapes a fractured copper valve.',
    durationSec: 5,
    frameUrl: 'https://cdn.example/s0-b0.png',
    videoUrl: 'https://cdn.example/s0-b0.mp4',
  },
  {
    sceneIndex: 1,
    sceneId: 'scene-1',
    heading: 'EXT. SUBSTATION YARD - STORM',
    beatIndex: 0,
    beatId: 'b-peak',
    beatKind: 'action',
    beatRole: 'climax',
    label: 'An arc flash erupts across the gantry.',
    durationSec: 6,
    frameUrl: 'https://cdn.example/s1-b0.png',
    videoUrl: 'https://cdn.example/s1-b0.mp4',
  },
  {
    sceneIndex: 2,
    sceneId: 'scene-2',
    heading: 'TITLE CARD',
    beatIndex: 0,
    beatId: 'b-title',
    beatKind: 'title',
    beatRole: 'title_reveal',
    label: 'Title Reveal: White City Current',
    overlayText: 'WHITE CITY CURRENT',
    durationSec: 4,
    frameUrl: 'https://cdn.example/title.png',
    videoUrl: 'https://cdn.example/title.mp4',
  },
]

describe('Promo original shots composition and timeline support', () => {
  it('creates original promo shots and preserves them in placePromoShot + sanitizePromoTimeline', () => {
    const custom = createCustomPromoShot({
      promoSceneId: 'promo-1',
      label: 'Anamorphic close-up offrost-covered gauges spiking into overload',
      durationSec: 4,
      trailerRole: 'hook',
      shotType: 'Extreme Close-Up',
      cameraMovement: 'Rapid Push-In',
      visualIntent: 'Create immediate cold-open dread before story shots begin',
    })

    expect(isCustomPromoShot(custom)).toBe(true)
    expect(custom.sceneIndex).toBe(-1)
    expect(custom.beatId).toContain('promo_custom_')
    expect(custom.shotType).toBe('Extreme Close-Up')
    expect(custom.cameraMovement).toBe('Rapid Push-In')

    const basePlan: PromoTrailerBeatPlan[] = [
      {
        sceneIndex: 0,
        sceneId: 'scene-0',
        beatId: 'b-open',
        beatKind: 'action',
        beatRole: 'opening',
        label: 'Steam escapes a fractured copper valve.',
        startSec: 0,
        endSec: 5,
        durationSec: 5,
        trailerRole: 'rise',
      },
    ]

    const combined = placePromoShot(basePlan, custom, 1)
    expect(combined).toHaveLength(2)
    expect(isCustomPromoShot(combined[0])).toBe(true)

    const sanitized = sanitizePromoTimeline(combined, CATALOG_FIXTURE)
    expect(sanitized).not.toBeNull()
    expect(sanitized).toHaveLength(2)
    expect(sanitized?.[0]?.isCustomPromoShot).toBe(true)
    expect(sanitized?.[0]?.sceneIndex).toBe(-1)
    expect(sanitized?.[0]?.shotType).toBe('Extreme Close-Up')

    // Hallucinated story shot without isCustomPromoShot must still be rejected
    const invalid = sanitizePromoTimeline(
      [{ sceneIndex: 99, beatId: 'nonexistent', durationSec: 4 }],
      CATALOG_FIXTURE
    )
    expect(invalid).toBeNull()
  })

  it('allows AI model plans to combine catalog shots with original promo shots within 30-120s bounds', () => {
    const customShots: Array<{
      sceneIndex: number
      beatId: string
      durationSec: number
      trailerRole: string
      isCustomPromoShot?: boolean
      label?: string
      shotType?: string
      cameraMovement?: string
      visualIntent?: string
    }> = [
      {
        sceneIndex: -1,
        beatId: 'custom-cold-open',
        durationSec: 6,
        trailerRole: 'hook',
        isCustomPromoShot: true,
        label: 'Overhead crane reveals darkened city grid flicking black block by block',
        shotType: 'Aerial Wide',
        cameraMovement: 'Descending Crane',
        visualIntent: 'Establish stakes visually beyond any existing script beat',
      },
      { sceneIndex: 0, beatId: 'b-open', durationSec: 8, trailerRole: 'rise' },
      {
        sceneIndex: -1,
        beatId: 'custom-montage-bridge',
        durationSec: 8,
        trailerRole: 'rise',
        isCustomPromoShot: true,
        label: 'Whip-pan flash of breakers tripping in sequence across the vault',
        shotType: 'Montage Insert',
        cameraMovement: 'Whip Pan',
      },
      { sceneIndex: 1, beatId: 'b-peak', durationSec: 8, trailerRole: 'peak' },
      { sceneIndex: 2, beatId: 'b-title', durationSec: 6, trailerRole: 'button' },
    ]

    const normalized = normalizePromoModelPlan({
      catalog: CATALOG_FIXTURE,
      picks: { shots: customShots },
      targetDurationSec: 45,
    })

    expect(normalized).not.toBeNull()
    expect(normalized?.beatPlan.some((b) => isCustomPromoShot(b))).toBe(true)
    expect(normalized?.beatPlan.some((b) => b.beatId === 'custom-cold-open')).toBe(true)
    expect(normalized?.totalDurationSec).toBeGreaterThanOrEqual(30)
  })

  it('keeps promo-owned beats separate from story-shared beats in buildPromoSceneFromPlan & findings', () => {
    const custom = createCustomPromoShot({
      promoSceneId: 'promo-main',
      label: 'Original Storm Teaser Reveal',
      durationSec: 5,
      trailerRole: 'hook',
      shotType: 'Wide Aerial',
      cameraMovement: 'Slow Push-In',
    })
    const storyBeat: PromoTrailerBeatPlan = {
      sceneIndex: 0,
      sceneId: 'scene-0',
      beatId: 'b-open',
      beatKind: 'action',
      beatRole: 'opening',
      label: 'Steam escapes a fractured copper valve.',
      startSec: 5,
      endSec: 11,
      durationSec: 6,
      trailerRole: 'rise',
    }

    const built = buildPromoSceneFromPlan({
      promoId: 'promo-main',
      projectTitle: 'White City Current',
      campaignPreset: 'theatrical_trailer',
      targetDurationSec: 45,
      beatPlan: [custom, storyBeat],
    })

    const beats = (built.scene.beats ?? []) as Array<Record<string, unknown>>
    expect(beats).toHaveLength(2)
    expect(beats[0]?.isCustomPromoShot).toBe(true)
    expect(beats[0]?.sourceSceneIndex).toBeUndefined()
    expect(beats[0]?.sourceBeatId).toBeUndefined()
    expect((beats[0]?.beatDirection as Record<string, unknown> | undefined)?.shotType).toBe(
      'Wide Aerial'
    )
    expect(beats[1]?.sourceSceneIndex).toBe(0)
    expect(beats[1]?.sourceBeatId).toBe('b-open')

    const findings = collectPromoPlanFindings({
      scenes: [
        {
          id: 'scene-0',
          beats: [{ beatId: 'b-open', actionDescription: 'Steam', beatKind: 'action' }],
        },
      ],
      beatPlan: [custom, storyBeat],
    })
    expect(findings.every((f) => !f.text.includes('missing from scene 0'))).toBe(true)

    const customSegmentProduction: Record<string, SceneProductionData> = {
      'promo-main': {
        isInitialized: true,
        segments: [
          {
            segmentId: 'seg-custom-1',
            sequenceIndex: 0,
            startTime: 0,
            endTime: 5,
            status: 'COMPLETE',
            activeAssetUrl: 'https://cdn.example/custom-promo-shot.mp4',
            assetType: 'video',
            beatId: custom.beatId,
            references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
            takes: [],
          },
        ],
      } as unknown as SceneProductionData,
    }

    const hydrated = hydratePromoSceneWithSharedShots(
      built.scene as unknown as Record<string, unknown>,
      [
        { id: 'scene-0', beats: [{ beatId: 'b-open', actionDescription: 'Steam' }] },
        built.scene,
      ],
      customSegmentProduction
    )
    expect(hydrated.productionData?.segments[0]?.activeAssetUrl).toBe(
      'https://cdn.example/custom-promo-shot.mp4'
    )
  })
})

describe('Promo scene navigation timing', () => {
  it('calculates actual cut durations for Promo scenes while keeping 10s/beat for story scenes', () => {
    const storyScene = {
      id: 'scene-0',
      beats: [{ beatId: 's0-1' }, { beatId: 's0-2' }],
    }
    const promoScene = {
      id: 'promo-1',
      isPromoScene: true,
      beats: [{ beatId: 'p1', durationSec: 3 }, { beatId: 'p2', durationSec: 4 }],
      promoBeatPlan: [
        { sceneIndex: -1, beatId: 'p1', durationSec: 3, startSec: 0, endSec: 3, included: true },
        { sceneIndex: 0, beatId: 'p2', durationSec: 4, startSec: 3, endSec: 7, included: true },
        { sceneIndex: 0, beatId: 'p3', durationSec: 6, startSec: 7, endSec: 13, included: false },
      ],
    }

    expect(sceneNavigationDurationSeconds(storyScene)).toBe(20)
    expect(sceneNavigationDurationSeconds(promoScene)).toBe(7)

    const timeline = buildSceneNavigationTimeline([storyScene, promoScene])
    expect(Boolean(timeline.marks[0]?.isPromo)).toBe(false)
    expect(timeline.marks[0]?.durationSeconds).toBe(20)
    expect(timeline.marks[1]?.isPromo).toBe(true)
    expect(timeline.marks[1]?.durationSeconds).toBe(7)
    expect(timeline.totalSeconds).toBe(27)
  })
})

describe('Campaign-specific Promo Music and Narration Overlay tracking', () => {
  it('builds distinct campaign-tailored music prompts and splits long cuts into two score movements', () => {
    expect(Object.keys(PRESET_MUSIC_BRIEFS).length).toBeGreaterThanOrEqual(5)
    const socialPrompt = buildPromoMusicPromptForCampaign({
      title: 'White City Current',
      campaignPreset: 'social_vertical_hook',
      campaignObjective: 'Hook Gen-Z viewers in 2 seconds',
    })
    const mysteryPrompt = buildPromoMusicPromptForCampaign({
      title: 'White City Current',
      campaignPreset: 'mystery_cliffhanger',
    })

    expect(socialPrompt).not.toBe(mysteryPrompt)
    expect(socialPrompt).toContain('Hook Gen-Z viewers in 2 seconds')

    const fourBeatCut = [0, 1, 2, 3].map((i) => ({
      sceneIndex: 0,
      beatId: `b-${i}`,
      beatKind: 'action',
      beatRole: 'action',
      label: `Beat ${i}`,
      startSec: i * 9,
      endSec: (i + 1) * 9,
      durationSec: 9,
    }))
    const cues = buildPromoSceneMusicCues({
      beatsCount: 4,
      durationSec: 36,
      musicPrompt: socialPrompt,
      campaignPreset: 'social_vertical_hook',
      beatPlan: fourBeatCut,
    })

    expect(cues).toHaveLength(2)
    expect(cues[0]?.beatStart).toBe(0)
    expect(cues[0]?.beatEnd).toBe(1)
    expect(cues[1]?.beatStart).toBe(2)
    expect(cues[1]?.beatEnd).toBe(3)
    expect(cues[0]?.description).not.toBe(cues[1]?.description)
  })

  it('converts multi-cue Narration tracks into exact render timestamps across included promo shots', () => {
    const plan: PromoTrailerBeatPlan[] = [
      {
        sceneIndex: -1,
        beatId: 'p-0',
        beatKind: 'action',
        beatRole: 'opening',
        label: 'Hook',
        startSec: 0,
        endSec: 4,
        durationSec: 4,
        isCustomPromoShot: true,
      },
      {
        sceneIndex: 0,
        beatId: 'p-1',
        beatKind: 'action',
        beatRole: 'escalation',
        label: 'Rise',
        startSec: 4,
        endSec: 10,
        durationSec: 6,
      },
      {
        sceneIndex: 2,
        beatId: 'p-2',
        beatKind: 'title',
        beatRole: 'title_reveal',
        label: 'Button',
        startSec: 10,
        endSec: 14,
        durationSec: 4,
      },
    ]

    const tracks = buildRenderedNarrationCueTracks(
      [
        {
          cueId: 'cue-open',
          beatStart: 0,
          volume: 1.1,
          byLanguage: {
            es: { audioUrl: 'https://cdn.example/es-0.mp3', durationSec: 3.5 },
            en: { audioUrl: 'https://cdn.example/en-0.mp3', durationSec: 3.2 },
          },
        },
        {
          cueId: 'cue-climax',
          beatStart: 2,
          byLanguage: {
            en: { audioUrl: 'https://cdn.example/en-2.mp3', durationSec: 3.0 },
          },
        },
      ],
      plan,
      'es'
    )

    expect(tracks).toEqual([
      {
        id: 'cue-open',
        url: 'https://cdn.example/es-0.mp3',
        startTime: 0,
        duration: 3.5,
        volume: 1.1,
      },
      {
        id: 'cue-climax',
        url: 'https://cdn.example/en-2.mp3',
        startTime: 10,
        duration: 3.0,
        volume: 1,
      },
    ])
  })

  it('wires Narration auto-plan, custom shot composition, Promo Music, and Promo nav in source files', () => {
    const tab = readSource('src/components/publishing/PublishingPromoTab.tsx')
    expect(tab).toContain('buildRenderedNarrationCueTracks')
    expect(tab).toContain('createCustomPromoShot')
    expect(tab).toContain('promo-run-agent-btn')
    expect(tab).toContain('promo-run-continuity-btn')
    expect(tab).toContain('promo-render-mp4-btn')
    expect(tab).toContain('toggle-custom-promo-shot-btn')
    expect(tab).toContain("onOpenPromoInStudio(activePromoTargetId, 'music')")
    expect(tab).toContain("onOpenPromoInStudio(activePromoTargetId, 'narration')")

    const route = readSource('src/app/api/publish/promo/scene/route.ts')
    expect(route).toContain('planShotAlignedNarrationCuesWithModel')
    expect(route).toContain('regenerateScript')
    expect(route).toContain('body.musicPrompt')

    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')
    expect(scriptPanel).toContain('Promo Campaigns (')
    expect(scriptPanel).toContain('exact cut timing')
    expect(scriptPanel).toContain('returnStorySceneIdx')
    expect(scriptPanel).toContain("scene.id || scene.sceneId || `scene-${sceneIdx}`")
  })
})
