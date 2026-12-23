import { readFileSync } from 'fs'
import path from 'path'
import { describe, expect, it } from 'vitest'
import {
  applyFlowDirectorMixerRecommendationsToProductionData,
  computeNextMixerTrimWindow,
  extractFlowDirectorMixerSuggestions,
  formatMixerPatchSummaryEntries,
  inferConservativeMixerPatchFromText,
  markFlowDirectorMixerRecommendationOnScene,
  normalizeRecommendationMixerPatch,
  revertFlowDirectorMixerSnapshot,
  setSceneVideoReviewForStage,
  type SceneVideoRecommendation,
  type SceneVideoReviewResult,
} from '@/lib/intelligence/scene-video-reviewer-types'
import {
  buildSceneTextPrompt,
  buildShotContextLedger,
  normalizeReviewResult,
} from '@/lib/intelligence/scene-video-reviewer'
import type { SceneProductionData, SceneSegment } from '@/components/vision/scene-production/types'

const ROOT = path.resolve(__dirname, '../..')

function readSource(relPath: string): string {
  return readFileSync(path.join(ROOT, relPath), 'utf8')
}

function make15sSegment(overrides: Partial<SceneSegment> = {}): SceneSegment {
  return {
    segmentId: 'seg-2',
    beatId: 'bt-2',
    sequenceIndex: 1,
    startTime: 15,
    endTime: 30,
    actualVideoDuration: 15,
    status: 'COMPLETE',
    assetType: 'video',
    activeAssetUrl: 'https://example.com/clip-2.mp4',
    takes: [],
    references: { characterIds: [], sceneRefIds: [], objectRefIds: [] },
    ...overrides,
  }
}

describe('FlowDirector Economical Mixer Auto-Edits (0 cr · Non-destructive)', () => {
  it('normalizes structured mixerPatch values and rejects empty/no-op patches', () => {
    expect(normalizeRecommendationMixerPatch(null)).toBeUndefined()
    expect(normalizeRecommendationMixerPatch({ summary: 'Just text' })).toBeUndefined()
    expect(normalizeRecommendationMixerPatch({ videoPlaybackRate: 1.0 })).toBeUndefined()

    const normalized = normalizeRecommendationMixerPatch({
      summary: 'Trim last 3.0s to cut tail morphing',
      trimEndBySec: 3,
      trimStartBySec: 0.5,
      videoPlaybackRate: 1.15,
      includeClipAudio: false,
      audioLeadInSec: 0.3,
      musicVolume: 0.35,
    })
    expect(normalized).toEqual({
      summary: 'Trim last 3.0s to cut tail morphing',
      trimEndBySec: 3,
      trimStartBySec: 0.5,
      videoPlaybackRate: 1.15,
      includeClipAudio: false,
      audioLeadInSec: 0.3,
      musicVolume: 0.35,
    })
  })

  it('conservatively infers explicit quantitative trim/mute directives from text when needed', () => {
    const tail = inferConservativeMixerPatchFromText(
      'Trim the last 3s from Shot #2 to remove lingering tail drift.',
      15
    )
    expect(tail?.trimEndBySec).toBe(3)

    const headAndMute = inferConservativeMixerPatchFromText(
      'Cut first 1.5 seconds of opening jitter and mute clip audio.',
      15
    )
    expect(headAndMute?.trimStartBySec).toBe(1.5)
    expect(headAndMute?.includeClipAudio).toBe(false)

    // Never guesses on vague prose
    expect(
      inferConservativeMixerPatchFromText('Improve framing and emotional pacing slightly.', 15)
    ).toBeUndefined()
  })

  it('applies tail trim, speed, audio mute, J-cut, and score ducking non-destructively and reverts cleanly on Undo', () => {
    const seg1 = make15sSegment({ segmentId: 'seg-1', beatId: 'bt-1', sequenceIndex: 0, startTime: 0, endTime: 15 })
    const seg2 = make15sSegment()
    const productionData: SceneProductionData = {
      isSegmented: true,
      targetDuration: 30,
      segments: [seg1, seg2],
      lastUpdated: '2026-12-23T00:00:00.000Z',
    }

    const rec: SceneVideoRecommendation = {
      id: 'rec-trim-tail',
      title: 'Trim last 3s tail drift on Shot #2',
      description: 'Cut the final 3 seconds where the hand morphs after dialogue ends.',
      rationale: 'Keeps the strong 12s performance without spending credits to regenerate.',
      priority: 'high',
      estimatedArImpact: 7,
      target: 'audio_mixer',
      category: 'mixer_edit',
      shotNumber: 2,
      beatId: 'bt-2',
      segmentId: 'seg-2',
      directorInstruction: 'Trim last 3.0s of Shot #2 in the Mixer.',
      mixerPatch: {
        summary: 'Trim last 3.0s (0.0s → 12.0s)',
        trimEndBySec: 3,
        videoPlaybackRate: 1.1,
        includeClipAudio: false,
        audioLeadInSec: 0.25,
        musicVolume: 0.4,
      },
    }

    const entries = formatMixerPatchSummaryEntries(rec.mixerPatch, { segment: seg2 })
    expect(entries.find((e) => e.label === 'Trim')?.value).toContain('0.0s → 12.0s')
    expect(entries.find((e) => e.label === 'Trim')?.value).toContain('-3.0s tail')
    expect(entries.find((e) => e.label === 'Speed')?.value).toBe('1.1×')
    expect(entries.find((e) => e.label === 'Clip Audio')?.value).toBe('Muted')

    const applied = applyFlowDirectorMixerRecommendationsToProductionData({
      productionData,
      recommendations: [rec],
      language: 'en',
    })

    expect(applied.appliedIds).toEqual(['rec-trim-tail'])
    expect(applied.snapshots).toHaveLength(1)

    const updatedSeg2 = applied.productionData.segments.find((s) => s.segmentId === 'seg-2')!
    expect(updatedSeg2.videoTrimInSec).toBeNull()
    expect(updatedSeg2.videoTrimOutSec).toBe(12)

    const enSettings = applied.productionData.mixerSettingsByLanguage?.en
    expect(enSettings?.flowDirectorMixerAppliedAt).toBeTruthy()
    expect(enSettings?.segmentAudioConfigs?.['seg-2']?.videoPlaybackRate).toBe(1.1)
    expect(enSettings?.segmentAudioConfigs?.['seg-2']?.includeAudio).toBe(false)
    expect(enSettings?.segmentAudioConfigs?.['seg-2']?.audioLeadInSec).toBe(0.25)
    expect(enSettings?.musicShotConfigs?.['bt-2']?.volume).toBe(0.4)

    // Undo restores exact prior state
    const reverted = revertFlowDirectorMixerSnapshot({
      productionData: applied.productionData,
      snapshot: applied.snapshots[0],
    })
    const revertedSeg2 = reverted.segments.find((s) => s.segmentId === 'seg-2')!
    expect(revertedSeg2.videoTrimInSec).toBeNull()
    expect(revertedSeg2.videoTrimOutSec).toBeNull()
    expect(reverted.mixerSettingsByLanguage?.en?.segmentAudioConfigs?.['seg-2']).toBeUndefined()
    expect(reverted.mixerSettingsByLanguage?.en?.musicShotConfigs?.['bt-2']).toBeUndefined()
  })

  it('stores per-language tail trims in languageShotConfigs on non-English streams without altering English master trim', () => {
    const seg2 = make15sSegment()
    const productionData: SceneProductionData = {
      isSegmented: true,
      targetDuration: 15,
      segments: [seg2],
      lastUpdated: '2026-12-23T00:00:00.000Z',
    }
    const rec: SceneVideoRecommendation = {
      id: 'rec-es-trim',
      title: 'Trim Spanish tail handle by 2.5s',
      description: 'Remove 2.5s of dead air after Spanish dub ends.',
      rationale: 'Tightens Spanish pacing.',
      priority: 'medium',
      estimatedArImpact: 4,
      target: 'audio_mixer',
      category: 'mixer_edit',
      segmentId: 'seg-2',
      directorInstruction: 'Trim last 2.5s on Spanish stream.',
      mixerPatch: { trimEndBySec: 2.5, videoPlaybackRate: 1.05 },
    }

    const applied = applyFlowDirectorMixerRecommendationsToProductionData({
      productionData,
      recommendations: [rec],
      language: 'es',
    })

    // Master English segment trim remains untouched
    expect(applied.productionData.segments[0].videoTrimOutSec).toBeUndefined()
    // Spanish per-language override holds the 12.5s trim-out & speed
    expect(
      applied.productionData.mixerSettingsByLanguage?.es?.languageShotConfigs?.['seg-2']
        ?.videoTrimOutSec
    ).toBe(12.5)
    expect(
      applied.productionData.mixerSettingsByLanguage?.es?.languageShotConfigs?.['seg-2']
        ?.videoPlaybackRate
    ).toBe(1.05)
  })

  it('clamps extreme trims safely so at least MIN_TRIM_PLAYABLE_SEC remains', () => {
    const seg = make15sSegment({ actualVideoDuration: 4, startTime: 0, endTime: 4 })
    const win = computeNextMixerTrimWindow(seg, { trimStartBySec: 2, trimEndBySec: 5 })
    expect(win.afterOutSec - win.afterInSec).toBeGreaterThanOrEqual(0.5)
  })

  it('surfaces 15s clip timing in FlowDirector prompt, normalizes dual-path mixerPatch, and strips mixerPatch on Stills', () => {
    const scene = {
      heading: 'INT. SUBSTATION - NIGHT',
      beats: [
        {
          beatId: 'bt-1',
          sequenceIndex: 0,
          kind: 'action',
          actionDescription: 'Nadia checks the brass frequency gauge.',
        },
      ],
    }
    const ledger = buildShotContextLedger(scene, [
      {
        segmentId: 'seg-1',
        beatId: 'bt-1',
        startTime: 0,
        endTime: 15,
        actualVideoDuration: 15,
        status: 'COMPLETE',
        assetType: 'video',
        activeAssetUrl: 'https://example.com/clip-1.mp4',
      },
    ])
    expect(ledger[0].clipDurationSec).toBe(15)

    const prompt = buildSceneTextPrompt({
      sceneNumber: 1,
      scene,
      shots: ledger,
      reviewedSource: 'shot_clips',
    })
    expect(prompt).toContain('Clip Timing: sourceDuration=15.0s, activeTrim=untrimmed')
    expect(prompt).toContain('"mixerPatch"')
    expect(prompt).toContain('"trimEndBySec"')

    const rawGeminiPayload = {
      arScore: 79,
      executiveSummary: 'Strong opening 12s; minor tail morphing in final 3s.',
      recommendations: [
        {
          id: 'rec-dual',
          title: 'Fix final 3s hand morph on Shot #1',
          description: 'Hand morphs in the last 3 seconds after action finishes.',
          rationale: 'Cleanly trimming last 3s preserves the winning 12s take.',
          priority: 'high',
          estimatedArImpact: 6,
          target: 'shot_director',
          category: 'motion_retake',
          shotNumber: 1,
          beatId: 'bt-1',
          segmentId: 'seg-1',
          directorInstruction: 'Keep hand steady on gauge or trim last 3s in Mixer.',
          shotPatch: { clipAction: 'Nadia holds steady grip on the brass bezel.' },
          mixerPatch: {
            summary: 'Trim last 3.0s (0.0s → 12.0s)',
            trimEndBySec: 3,
          },
        },
      ],
    }

    const clipsReview = normalizeReviewResult(rawGeminiPayload, {
      sceneId: 'scene-1',
      sceneNumber: 1,
      reviewedSource: 'shot_clips',
      reviewedStage: 'clips',
      reviewedClipCount: 1,
      totalShotCount: 1,
      reviewedKeyframeCount: 1,
      referencePlateCount: 1,
      shots: ledger,
      modelId: 'gemini-3-flash',
    })
    expect(clipsReview.recommendations[0].target).toBe('shot_director')
    expect(clipsReview.recommendations[0].mixerPatch?.trimEndBySec).toBe(3)
    expect(clipsReview.recommendations[0].shotPatch?.clipAction).toContain('steady grip')

    // Static stills review must NOT carry video timeline mixerPatch
    const stillsReview = normalizeReviewResult(rawGeminiPayload, {
      sceneId: 'scene-1',
      sceneNumber: 1,
      reviewedSource: 'keyframes_only',
      reviewedStage: 'stills',
      reviewedClipCount: 0,
      totalShotCount: 1,
      reviewedKeyframeCount: 1,
      referencePlateCount: 1,
      shots: ledger,
      modelId: 'gemini-3-flash',
    })
    expect(stillsReview.recommendations[0].mixerPatch).toBeUndefined()
  })

  it('extracts FlowDirector Mixer suggestions for SceneProductionMixer and syncs appliedVia=mixer state', () => {
    const clipsReview: SceneVideoReviewResult = {
      sceneId: 'scene-1',
      sceneNumber: 1,
      reviewedLanguage: 'en',
      reviewedSource: 'shot_clips',
      reviewedStage: 'clips',
      reviewedClipCount: 1,
      totalShotCount: 1,
      reviewedKeyframeCount: 1,
      referencePlateCount: 1,
      modelId: 'gemini-3-flash',
      generatedAt: '2026-12-23T09:00:00.000Z',
      arScore: 81,
      directorScore: 81,
      overallScore: 81,
      executiveSummary: 'Trim last 3s on Shot #1.',
      audiencePerspective: {
        arScore: 81,
        summary: 'Good.',
        emotionalArcAssessment: 'Clear.',
        narrativeClarity: 'Clear.',
        pacingAndMomentum: 'Tighten tail.',
        dimensions: [],
      },
      shotBreakdown: [],
      anomalies: [],
      recommendations: [
        {
          id: 'rec-mix-1',
          title: 'Trim last 3s tail on Shot #1',
          description: 'Cut final 3s dead air.',
          rationale: 'Economical 0-credit polish.',
          priority: 'medium',
          estimatedArImpact: 5,
          target: 'audio_mixer',
          category: 'mixer_edit',
          shotNumber: 1,
          segmentId: 'seg-1',
          directorInstruction: 'Trim last 3s.',
          mixerPatch: { summary: 'Trim last 3.0s', trimEndBySec: 3 },
        },
      ],
    }

    const sceneWithReview = setSceneVideoReviewForStage(
      { id: 'scene-1' },
      'en',
      'clips',
      clipsReview
    )
    const suggestions = extractFlowDirectorMixerSuggestions(sceneWithReview, 'en')
    expect(suggestions).toHaveLength(1)
    expect(suggestions[0].recommendation.id).toBe('rec-mix-1')
    expect(suggestions[0].recommendation.applied).toBeFalsy()

    const markedScene = markFlowDirectorMixerRecommendationOnScene(
      sceneWithReview,
      ['rec-mix-1'],
      { applied: true, language: 'en' }
    )
    const afterMark = extractFlowDirectorMixerSuggestions(markedScene, 'en')
    expect(afterMark[0].recommendation.applied).toBe(true)
    expect(afterMark[0].recommendation.appliedVia).toBe('mixer')
  })

  it('wires user-choice Mixer auto-edits in both SceneVideoReviewerPanel and SceneProductionMixer', () => {
    const reviewerPanel = readSource(
      'src/components/vision/scene-production/SceneVideoReviewerPanel.tsx'
    )
    const mixer = readSource(
      'src/components/vision/scene-production/SceneProductionMixer.tsx'
    )

    expect(reviewerPanel).toContain('handleApplyMixerRecommendations')
    expect(reviewerPanel).toContain('handleUndoMixerRecommendation')
    expect(reviewerPanel).toContain('Apply in Mixer (0 cr)')
    expect(reviewerPanel).toContain('Undo Mixer Edit')
    expect(reviewerPanel).toContain('Select 0 cr Mixer edits')
    expect(reviewerPanel).toContain('Apply via Shot Director')

    expect(mixer).toContain('data-testid="mixer-flowdirector-auto-edits"')
    expect(mixer).toContain('extractFlowDirectorMixerSuggestions')
    expect(mixer).toContain('handleApplyFlowDirectorMixerEdits')
    expect(mixer).toContain('handleUndoFlowDirectorMixerEdit')
    expect(mixer).toContain('flowDirectorMixerAppliedAt')
  })
})
