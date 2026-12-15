import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  applyShotDirectorRecommendationsToScenes,
  computeFlowDirectorStageMediaHash,
  evaluateFlowDirectorReviewCurrency,
  evaluateScoreForTolerance,
  extractLowScoreCauseClauses,
  getBestSceneFlowDirectorBadge,
  getSceneVideoReviewForLanguage,
  getSceneVideoReviewForStage,
  getSceneVideoReviewsByStageForLanguage,
  getSceneVideoReviewsMap,
  markFlowDirectorShotFixAppliedOnScene,
  mergeShotDirectorPatches,
  normalizeRecommendationShotPatch,
  resolveBeatForRecommendation,
  resolveDisplayVisualDimensions,
  resolveFlowDirectorShotFix,
  resolveFlowDirectorShotFixForBeat,
  resolveToleranceAdjustedScore,
  resolveToleranceAdjustedShotStatus,
  setSceneVideoReviewForLanguage,
  setSceneVideoReviewForStage,
  synthesizeFlowDirectorShotFixInstruction,
  type SceneVideoRecommendation,
  type SceneVideoReviewResult,
} from '@/lib/intelligence/scene-video-reviewer-types'
import {
  buildSceneTextPrompt,
  buildShotContextLedger,
  calibrateSceneReviewScores,
  normalizeReviewResult,
  resolveMediaInclusionForSourceMode,
  selectRenderedStreamForReview,
  toVertexGcsUri,
} from '@/lib/intelligence/scene-video-reviewer'
import { mergeScenePreservingMedia } from '@/lib/storyboard/mergeSceneMedia'
import { getSceneBeats } from '@/lib/script/beatMigration'

function readSource(relativePath: string): string {
  return readFileSync(join(process.cwd(), relativePath), 'utf8')
}

describe('Multimodal Scene Video Reviewer — Media & GCS Resolution', () => {
  it('converts gs:// URIs and GCS HTTPS URLs to canonical gs:// fileUris for Vertex AI', () => {
    expect(toVertexGcsUri('gs://sceneflow-assets/projects/p1/renders/scene-1.mp4')).toBe(
      'gs://sceneflow-assets/projects/p1/renders/scene-1.mp4'
    )
    expect(
      toVertexGcsUri(
        'https://storage.googleapis.com/sceneflow-assets/projects/p1/renders/scenes/clip%201.mp4?X-Goog-Signature=abc'
      )
    ).toBe('gs://sceneflow-assets/projects/p1/renders/scenes/clip 1.mp4')
    expect(toVertexGcsUri('https://example.com/video.mp4')).toBeNull()
  })

  it('prefers completed video streams over animatic streams when selecting a rendered MP4', () => {
    const chosen = selectRenderedStreamForReview(
      [
        {
          id: 'stream-anim-en',
          language: 'en',
          streamType: 'animatic',
          status: 'complete',
          mp4Url: 'https://storage.googleapis.com/sceneflow-assets/animatic.mp4',
        },
        {
          id: 'stream-vid-en',
          language: 'en',
          streamType: 'video',
          status: 'complete',
          mp4Url: 'https://storage.googleapis.com/sceneflow-assets/video-en.mp4',
        },
      ],
      null
    )
    expect(chosen).not.toBeNull()
    expect(chosen?.streamId).toBe('stream-vid-en')
    expect(chosen?.url).toContain('video-en.mp4')
    expect(chosen?.streamLabel).toBe('Video (EN)')
  })

  it('separates Stills, Clips, and Scene analysis modes cleanly without conflating Stills and Clips', () => {
    const stillsOnly = resolveMediaInclusionForSourceMode({
      sourceMode: 'stills',
      hasRenderedStream: true,
      hasShotClips: true,
      hasKeyframes: true,
    })
    expect(stillsOnly).toEqual({
      effectiveMode: 'stills',
      includeRenderedMp4: false,
      includeShotClips: false,
      includeKeyframes: true,
    })

    const clipsOnly = resolveMediaInclusionForSourceMode({
      sourceMode: 'shot_clips',
      hasRenderedStream: true,
      hasShotClips: true,
      hasKeyframes: true,
    })
    expect(clipsOnly).toEqual({
      effectiveMode: 'shot_clips',
      includeRenderedMp4: false,
      includeShotClips: true,
      includeKeyframes: false,
    })

    const sceneOnly = resolveMediaInclusionForSourceMode({
      sourceMode: 'rendered_mp4',
      hasRenderedStream: true,
      hasShotClips: true,
      hasKeyframes: true,
    })
    expect(sceneOnly).toEqual({
      effectiveMode: 'rendered_mp4',
      includeRenderedMp4: true,
      includeShotClips: false,
      includeKeyframes: false,
    })
  })
})

describe('Multimodal Scene Video Reviewer — Shot Ledger & Result Normalization', () => {
  const sampleScene = {
    id: 'scene-1',
    sceneNumber: 1,
    heading: 'INT. OBSERVATORY - NIGHT',
    action: 'Elena inspects the brass astrolabe under moonlight.',
    beats: [
      {
        beatId: 'beat-1',
        sequenceIndex: 0,
        kind: 'action' as const,
        text: 'Elena steps up to the brass astrolabe.',
        actionDescription: 'Elena steps up to the brass astrolabe.',
        estimatedDuration: 4,
        storyboardImageUrl: 'https://storage.googleapis.com/sceneflow-assets/frame-1.jpg',
        beatDirection: {
          shotType: 'Medium Shot',
          cameraAngle: 'Eye-Level',
          cameraMovement: 'Static',
          castInFrame: ['Elena'],
          keyProps: ['Brass Astrolabe'],
        },
      },
      {
        beatId: 'beat-2',
        sequenceIndex: 1,
        kind: 'spoken' as const,
        speaker: 'ELENA',
        line: 'The coordinates are shifting.',
        text: 'ELENA: The coordinates are shifting.',
        actionDescription: 'Elena traces the engraved rings.',
        estimatedDuration: 5,
        beatDirection: {
          shotType: 'Close-Up',
          cameraAngle: 'High Angle',
        },
      },
    ],
    segments: [
      {
        segmentId: 'seg-1',
        beatId: 'beat-1',
        sequenceIndex: 0,
        startTime: 0,
        endTime: 4,
        status: 'COMPLETE',
        assetType: 'video' as const,
        activeAssetUrl: 'https://storage.googleapis.com/sceneflow-assets/clip-1.mp4',
        videoPrompt: 'Medium shot of Elena stepping up to the brass astrolabe.',
      },
      {
        segmentId: 'seg-2',
        beatId: 'beat-2',
        sequenceIndex: 1,
        startTime: 4,
        endTime: 9,
        status: 'COMPLETE',
        assetType: 'video' as const,
        activeAssetUrl: 'https://storage.googleapis.com/sceneflow-assets/clip-2.mp4',
        videoPrompt: 'Close-up of Elena tracing the engraved rings.',
      },
    ],
  }

  it('builds a shot-by-shot ledger pairing beats and segments with timecode ranges', () => {
    const ledger = buildShotContextLedger(sampleScene)
    expect(ledger).toHaveLength(2)
    expect(ledger[0]).toMatchObject({
      shotNumber: 1,
      beatId: 'beat-1',
      segmentId: 'seg-1',
      timecodeRange: '00:00 - 00:04',
      shotType: 'Medium Shot',
      videoClipUrl: 'https://storage.googleapis.com/sceneflow-assets/clip-1.mp4',
      startFrameUrl: 'https://storage.googleapis.com/sceneflow-assets/frame-1.jpg',
    })
    expect(ledger[1]).toMatchObject({
      shotNumber: 2,
      beatId: 'beat-2',
      segmentId: 'seg-2',
      timecodeRange: '00:04 - 00:09',
      kind: 'spoken',
      speaker: 'ELENA',
    })
  })

  it('normalizes raw Gemini JSON into a complete SceneVideoReviewResult with routed recommendations', () => {
    const shots = buildShotContextLedger(sampleScene)
    const rawJson = {
      arScore: 81,
      directorScore: 76,
      overallScore: 79,
      executiveSummary: 'Strong atmospheric opening, but Shot 2 loses prop continuity on the astrolabe.',
      audiencePerspective: {
        arScore: 81,
        summary: 'Compelling mystery tone with clear stakes.',
        emotionalArcAssessment: 'Tension builds effectively.',
        narrativeClarity: 'Clear focus on the astrolabe discovery.',
        pacingAndMomentum: 'Well-paced 9-second sequence.',
      },
      directorPerspective: {
        directorScore: 76,
        summary: 'Shot 1 matches script; Shot 2 exhibits minor hand morphing and missing prop detail.',
        scriptComplianceScore: 85,
        continuityScore: 70,
        technicalExecutionScore: 74,
      },
      anomalies: [
        {
          id: 'anom-1',
          shotNumber: 2,
          beatId: 'beat-2',
          category: 'prop_inconsistency',
          severity: 'major',
          origin: 'both',
          title: 'Brass Astrolabe Missing Engraved Rings',
          description: 'In Shot 2 close-up, the astrolabe morphs into a flat compass.',
          evidence: 'Visible between 00:05 and 00:08.',
        },
      ],
      recommendations: [
        {
          id: 'rec-shot-2',
          title: 'Lock Brass Astrolabe Prop & Stabilize Hand Interaction in Shot 2',
          description: 'Update Shot 2 direction with explicit prop interaction and macro framing.',
          rationale: 'Restores continuity with Shot 1 and prevents hand morphing.',
          priority: 'high',
          estimatedArImpact: 7,
          target: 'shot_director',
          category: 'continuity_fix',
          shotNumber: 2,
          beatId: 'beat-2',
          directorInstruction:
            'Frame a tight Medium Close-Up on Elena tracing the engraved brass rings of the Brass Astrolabe with steady hand placement.',
          shotPatch: {
            shotType: 'Medium Close-Up',
            cameraAngle: 'High Angle',
            cameraMovement: 'Slow Push-In',
            blocking: 'Elena holds her right index finger steadily against the outer brass ring',
            propInteraction: 'Elena traces the engraved rings of the Brass Astrolabe',
            keyProps: ['Brass Astrolabe'],
            castInFrame: ['Elena'],
          },
          negativePromptAdditions: 'morphing fingers, extra digits, flat compass',
          regenerateKeyframeRecommended: true,
        },
        {
          id: 'rec-scene-1',
          title: 'Sharpen Spoken Line Subtext',
          description: 'Refine Elena’s line to specify what the shifting coordinates point toward.',
          rationale: 'Increases narrative hook for the audience.',
          priority: 'medium',
          estimatedArImpact: 4,
          target: 'scene_director',
          category: 'dialogue_polish',
          directorInstruction:
            'Tighten Elena’s dialogue line to heighten urgency about the shifting celestial coordinates.',
          revisionDepth: 'light',
        },
      ],
    }

    const result = normalizeReviewResult(rawJson, {
      sceneId: 'scene-1',
      sceneNumber: 1,
      sceneHeading: 'INT. OBSERVATORY - NIGHT',
      reviewedSource: 'shot_clips',
      reviewedClipCount: 2,
      reviewedKeyframeCount: 1,
      referencePlateCount: 2,
      shots,
      modelId: 'gemini-3.8-flash',
      previousArScore: 74,
    })

    expect(result.arScore).toBe(81)
    expect(result.previousArScore).toBe(74)
    // Legacy Director perspective removed — directorScore and overallScore mirror unified arScore
    expect(result.directorScore).toBe(result.arScore)
    expect(result.overallScore).toBe(result.arScore)
    expect(result.reviewedStage).toBe('clips')
    expect(result.visualDimensions).toHaveLength(5)
    expect(result.visualDimensions!.every((d) => Boolean(d.description && d.feedback))).toBe(true)
    expect(result.shotBreakdown).toHaveLength(2)
    expect(result.shotBreakdown[0].status).toBe('pass')
    expect(result.shotBreakdown[1].status).toBe('warning')
    expect(result.shotBreakdown[1].anomalyIds).toContain('anom-1')
    expect(result.recommendations).toHaveLength(2)
    expect(result.recommendations[0].target).toBe('shot_director')
    expect(result.recommendations[0].beatId).toBe('beat-2')
    expect(result.recommendations[0].segmentId).toBe('seg-2')
    expect(result.recommendations[1].target).toBe('scene_director')
  })

  it('prevents a single minor anomaly on 1 of 4 shots from causing a 22-point cliff drop (88 -> 66)', () => {
    const fourShotScene = {
      id: 'scene-4shots',
      sceneNumber: 2,
      heading: 'INT. LAB - NIGHT',
      beats: [
        { beatId: 'b-1', sequenceIndex: 0, kind: 'action' as const, text: 'Shot 1' },
        { beatId: 'b-2', sequenceIndex: 1, kind: 'action' as const, text: 'Shot 2' },
        { beatId: 'b-3', sequenceIndex: 2, kind: 'action' as const, text: 'Shot 3' },
        { beatId: 'b-4', sequenceIndex: 3, kind: 'action' as const, text: 'Shot 4' },
      ],
    }
    const shots = buildShotContextLedger(fourShotScene)
    expect(shots).toHaveLength(4)

    // Simulate LLM over-penalizing the scene from 88 down to 66 for 1 minor anomaly on Shot 1 of 4
    const rawOverPenalized = {
      arScore: 66,
      directorScore: 62,
      overallScore: 64,
      anomalies: [
        {
          id: 'anom-shot-1',
          shotNumber: 1,
          beatId: 'b-1',
          category: 'prop_inconsistency',
          severity: 'minor',
          origin: 'frame',
          title: 'Slight clipboard angle shift in Shot 1',
          description: 'Clipboard is held slightly lower than reference.',
          evidence: 'Shot 1 start frame',
        },
      ],
      recommendations: [
        {
          id: 'rec-1',
          title: 'Adjust clipboard height in Shot 1',
          target: 'shot_director',
          category: 'continuity_fix',
          shotNumber: 1,
          beatId: 'b-1',
          directorInstruction: 'Raise clipboard to chest level in Shot 1.',
        },
      ],
    }

    const result = normalizeReviewResult(rawOverPenalized, {
      sceneId: 'scene-4shots',
      sceneNumber: 2,
      sceneHeading: 'INT. LAB - NIGHT',
      reviewedSource: 'shot_clips',
      reviewedClipCount: 4,
      reviewedKeyframeCount: 4,
      referencePlateCount: 2,
      shots,
      modelId: 'gemini-3.8-flash',
      previousArScore: 88,
      toleranceTier: 'cinema',
    })

    // 1 minor anomaly on 1 of 4 shots should only dip score by ~3 points (88 -> 85), never 66!
    expect(result.arScore).toBeGreaterThanOrEqual(84)
    expect(result.arScore).toBeLessThanOrEqual(87)
    // Unified single-perspective scoring keeps directorScore and overallScore equal to arScore
    expect(result.directorScore).toBe(result.arScore)
    expect(result.overallScore).toBe(result.arScore)
  })

  it('unifies visual score (removing legacy dual Director penalty) and applies audience tolerance floors', () => {
    const fourShotScene = {
      id: 'scene-4shots',
      sceneNumber: 2,
      heading: 'INT. LAB - NIGHT',
      beats: [
        { beatId: 'b-1', sequenceIndex: 0, kind: 'action' as const, text: 'Shot 1' },
        { beatId: 'b-2', sequenceIndex: 1, kind: 'action' as const, text: 'Shot 2' },
        { beatId: 'b-3', sequenceIndex: 2, kind: 'action' as const, text: 'Shot 3' },
        { beatId: 'b-4', sequenceIndex: 3, kind: 'action' as const, text: 'Shot 4' },
      ],
    }
    const shots = buildShotContextLedger(fourShotScene)

    const rawClean = {
      arScore: 88,
      directorScore: 91,
      overallScore: 90,
      anomalies: [],
      recommendations: [],
    }

    const result = normalizeReviewResult(rawClean, {
      sceneId: 'scene-4shots',
      sceneNumber: 2,
      sceneHeading: 'INT. LAB - NIGHT',
      reviewedSource: 'shot_clips',
      reviewedClipCount: 4,
      reviewedKeyframeCount: 4,
      referencePlateCount: 2,
      shots,
      modelId: 'gemini-3.8-flash',
      previousArScore: 85,
      toleranceTier: 'standard',
    })

    expect(result.arScore).toBe(88)
    expect(result.directorScore).toBe(88)
    expect(result.overallScore).toBe(88)
    expect(result.directorPerspective).toBeUndefined()

    // Verify tolerance-aware calibration applies lighter penalties for Social vs Cinema
    const majorAnomalies = [
      {
        id: 'a-major-1',
        shotNumber: 1,
        category: 'lighting_jump' as const,
        severity: 'major' as const,
        origin: 'frame' as const,
        title: 'Warmth shift on collar',
        description: 'Noticeably warmer highlight.',
        evidence: 'Shot 1',
      },
      {
        id: 'a-major-2',
        shotNumber: 2,
        category: 'prop_inconsistency' as const,
        severity: 'major' as const,
        origin: 'frame' as const,
        title: 'Prop shifted slightly',
        description: 'Prop shifted position between cuts.',
        evidence: 'Shot 2',
      },
    ]
    const socialCal = calibrateSceneReviewScores({
      rawArScore: 68,
      rawDirectorScore: 65,
      totalShots: 4,
      shotBreakdown: result.shotBreakdown,
      anomalies: majorAnomalies,
      recommendationsCount: 2,
      toleranceTier: 'social',
    })
    const cinemaCal = calibrateSceneReviewScores({
      rawArScore: 68,
      rawDirectorScore: 65,
      totalShots: 4,
      shotBreakdown: result.shotBreakdown,
      anomalies: majorAnomalies,
      recommendationsCount: 2,
      toleranceTier: 'cinema',
    })
    expect(socialCal.audienceAnomalyPenalty).toBeLessThan(cinemaCal.audienceAnomalyPenalty)
    expect(socialCal.arScore).toBeGreaterThan(cinemaCal.arScore)
    expect(socialCal.directorScore).toBe(socialCal.arScore)
    expect(cinemaCal.directorScore).toBe(cinemaCal.arScore)
  })
})

describe('Multimodal Scene Video Reviewer — Applying Shot Director Recommendations Updates Prompts', () => {
  it('updates beatDirection, recomposes storyboardImagePrompt (framePrompt), updates segment videoPrompt, and merges negativePromptAdditions', () => {
    const initialScenes = [
      {
        id: 'scene-1',
        sceneNumber: 1,
        heading: 'INT. OBSERVATORY - NIGHT',
        beats: [
          {
            beatId: 'beat-1',
            sequenceIndex: 0,
            kind: 'action' as const,
            text: 'Elena steps up to the brass astrolabe.',
            actionDescription: 'Elena steps up to the brass astrolabe.',
            storyboardImagePrompt: 'Old frame prompt for beat 1',
            beatDirection: {
              shotType: 'Wide Shot',
              cameraAngle: 'Eye-Level',
              cameraMovement: 'Static',
              blocking: 'Elena stands near doorway',
            },
          },
        ],
        segments: [
          {
            segmentId: 'seg-1',
            beatId: 'beat-1',
            sequenceIndex: 0,
            videoPrompt: 'Old video prompt for seg 1',
            negativePrompt: 'blurry',
          },
        ],
      },
    ]

    const shotRec: SceneVideoRecommendation = {
      id: 'rec-1',
      title: 'Switch to Medium Close-Up with Slow Push-In and Prop Lock',
      description: 'Bring camera closer to Elena and lock Brass Astrolabe interaction.',
      rationale: 'Improves emotional connection and prop continuity.',
      priority: 'high',
      estimatedArImpact: 6,
      target: 'shot_director',
      category: 'camera_blocking',
      shotNumber: 1,
      beatId: 'beat-1',
      segmentId: 'seg-1',
      directorInstruction:
        'Use a Medium Close-Up at Low Angle with a Slow Push-In as Elena examines the Brass Astrolabe under warm amber rim light.',
      shotPatch: {
        shotType: 'Medium Close-Up',
        cameraAngle: 'Low Angle',
        cameraMovement: 'Slow Push-In',
        blocking: 'Elena leans over the pedestal examining the Brass Astrolabe',
        lightingAccent: 'Warm amber rim light on brass rings',
        castInFrame: ['Elena'],
        keyProps: ['Brass Astrolabe'],
      },
      negativePromptAdditions: 'morphing hands, extra fingers',
    }

    const res = applyShotDirectorRecommendationsToScenes({
      scenes: initialScenes,
      sceneIdx: 0,
      recommendations: [{ recommendation: shotRec }],
      characters: [{ id: 'char-elena', name: 'Elena', referenceImage: 'https://example.com/elena.png' }],
      locationReferences: [{ id: 'loc-obs' }],
      objectReferences: [{ id: 'obj-astro', name: 'Brass Astrolabe' }],
    })

    expect(res.appliedIds).toEqual(['rec-1'])
    expect(res.updatedBeatIds).toEqual(['beat-1'])

    const updatedScene = res.scenes[0]
    const updatedBeat = getSceneBeats(updatedScene)[0]

    // 1. Verify Shot Direction was updated
    expect(updatedBeat.beatDirection?.shotType).toBe('Medium Close-Up')
    expect(updatedBeat.beatDirection?.cameraAngle).toBe('Low Angle')
    expect(updatedBeat.beatDirection?.cameraMovement).toBe('Slow Push-In')
    expect(updatedBeat.beatDirection?.lightingAccent).toBe('Warm amber rim light on brass rings')
    expect(updatedBeat.beatDirection?.generatedBy).toBe('director')

    // 2. Verify Still Prompt (storyboardImagePrompt / framePrompt) was automatically recomposed
    expect(updatedBeat.storyboardImagePrompt).not.toBe('Old frame prompt for beat 1')
    expect(updatedBeat.storyboardImagePrompt).toContain('Medium Close-Up')
    expect(updatedBeat.storyboardImagePrompt).toContain(
      'Elena leans over the pedestal examining the Brass Astrolabe'
    )

    // 3. Verify Segment Video Prompt and Negative Prompt were updated
    const updatedSegment = updatedScene.segments[0]
    expect(updatedSegment.videoPrompt).not.toBe('Old video prompt for seg 1')
    expect(updatedSegment.videoPrompt).toContain('Slow Push-In')
    expect(updatedSegment.negativePrompt).toBe('blurry, morphing hands, extra fingers')
    expect(res.segmentPromptUpdates).toHaveLength(1)
    expect(res.segmentPromptUpdates[0].negativePrompt).toBe('blurry, morphing hands, extra fingers')
  })

  it('merges AI-refined StillDirectorPatch over baseline recommendation shotPatch cleanly', () => {
    const base = normalizeRecommendationShotPatch({
      shotType: 'Medium Shot',
      blocking: 'Baseline blocking',
    })
    const refined = normalizeRecommendationShotPatch({
      shotType: 'Close-Up',
      lightingAccent: 'Cold moonlight key',
    })
    const merged = mergeShotDirectorPatches(base, refined)
    expect(merged).toEqual({
      shotType: 'Close-Up',
      blocking: 'Baseline blocking',
      lightingAccent: 'Cold moonlight key',
    })
  })

  it('resolves target beat by beatId, segmentId, or 1-based shotNumber', () => {
    const scene = {
      beats: [
        { beatId: 'b-1', sequenceIndex: 0, kind: 'action', text: 'One' },
        { beatId: 'b-2', sequenceIndex: 1, kind: 'action', text: 'Two' },
      ],
    }
    expect(resolveBeatForRecommendation(scene, { beatId: 'b-2' })?.beat.beatId).toBe('b-2')
    expect(
      resolveBeatForRecommendation(
        scene,
        { segmentId: 'seg-2' },
        [{ segmentId: 'seg-2', beatId: 'b-2' }]
      )?.beat.beatId
    ).toBe('b-2')
    expect(resolveBeatForRecommendation(scene, { shotNumber: 1 })?.beat.beatId).toBe('b-1')
  })
})

describe('Multimodal Scene Video Reviewer — Source & UI Wiring', () => {
  it('supports fileData and videoMetadata in Vertex AI VisionPart', () => {
    const geminiSource = readSource('src/lib/vertexai/gemini.ts')
    expect(geminiSource).toContain('fileData?: {')
    expect(geminiSource).toContain('fileUri: string')
    expect(geminiSource).toContain('videoMetadata?: {')
  })

  it('wires SceneVideoReviewerPanel (FlowDirector) into ScriptPanel right after Clips and before Mixer', () => {
    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')
    expect(scriptPanel).toContain('SceneVideoReviewerPanel')
    expect(scriptPanel).toContain('value="review"')
    expect(scriptPanel).toContain("'video',\n      'review',\n      'mixer',\n      'streams'")
    expect(scriptPanel).toContain('FlowDirector')
    expect(scriptPanel).toContain('onOpenDirectShotWithRecommendation')

    const videoTriggerIdx = scriptPanel.indexOf('<TabsTrigger value="video"')
    const reviewTriggerIdx = scriptPanel.indexOf('<TabsTrigger value="review"')
    const mixerTriggerIdx = scriptPanel.indexOf('<TabsTrigger value="mixer"')
    expect(videoTriggerIdx).toBeGreaterThan(0)
    expect(reviewTriggerIdx).toBeGreaterThan(videoTriggerIdx)
    expect(mixerTriggerIdx).toBeGreaterThan(reviewTriggerIdx)

    const reviewerPanel = readSource(
      'src/components/vision/scene-production/SceneVideoReviewerPanel.tsx'
    )
    expect(reviewerPanel).toContain('FlowDirector · Scene')
    expect(reviewerPanel).toContain('Run FlowDirector')
    expect(reviewerPanel).toContain("from '@/components/ui/Button'")
    expect(reviewerPanel).not.toContain("from '@/components/ui/button'")
    expect(reviewerPanel).toContain('toast.loading(')
    expect(reviewerPanel).toContain('Applying Shot Director fix')
    expect(reviewerPanel).toContain('Updating Shot Direction &amp; Prompts...')
    expect(reviewerPanel).toContain("from '@/components/ui/tooltip'")
    expect(reviewerPanel).toContain('<TooltipProvider delayDuration={200}>')
    expect(reviewerPanel).toContain('title={shot.scriptComplianceNote}')
    expect(reviewerPanel).toContain("handleSelectSourceMode('stills')")
    expect(reviewerPanel).toContain("handleSelectSourceMode('shot_clips')")
    expect(reviewerPanel).toContain("handleSelectSourceMode('rendered_mp4')")
    expect(reviewerPanel).toContain("setMonitorMode('stills')")
    expect(reviewerPanel).toContain("setMonitorMode('clips')")
    expect(reviewerPanel).toContain("setMonitorMode('scene')")

    const reviewerLib = readSource('src/lib/intelligence/scene-video-reviewer.ts')
    expect(reviewerLib).toContain("from '@/lib/safeJson'")
    expect(reviewerLib).not.toContain("from '@/lib/utils/safeParseJson'")

    const beatDirectorDialog = readSource('src/components/vision/BeatDirectorDialog.tsx')
    expect(beatDirectorDialog).toContain('initialInstruction')
    expect(beatDirectorDialog).toContain('initialPatch')
  })
})

describe('Multimodal Scene Video Reviewer — Language-Distinctive Analysis & Saved Scores', () => {
  it('resolves localized clips, localized prompts, and translated dialogue lines per language in buildShotContextLedger', () => {
    const multilingualScene = {
      id: 'scene-multi-1',
      sceneNumber: 1,
      heading: 'INT. BUNKER - NIGHT',
      dialogue: [
        {
          character: 'GIDEON CROFT',
          line: '[fragile, weeping] She knew I would run... She knew I would invent a thousand mathematical excuses just to stay alive down in the dark.',
        },
      ],
      beats: [
        {
          beatId: 'beat-1',
          sequenceIndex: 0,
          kind: 'dialogue' as const,
          character: 'GIDEON CROFT',
          line: '[fragile, weeping] She knew I would run... She knew I would invent a thousand mathematical excuses just to stay alive down in the dark.',
          text: 'GIDEON CROFT: [fragile, weeping] She knew I would run...',
          estimatedDuration: 10,
        },
        {
          beatId: 'beat-2',
          sequenceIndex: 1,
          kind: 'action' as const,
          text: 'Gideon stares at the flickering monitor.',
          estimatedDuration: 4,
        },
      ],
      segments: [
        {
          segmentId: 'seg-1',
          beatId: 'beat-1',
          sequenceIndex: 0,
          startTime: 0,
          endTime: 10,
          status: 'COMPLETE',
          assetType: 'video' as const,
          activeAssetUrl: 'https://storage.googleapis.com/sceneflow-assets/clip-1-en.mp4',
          videoPrompt: 'English master prompt for shot 1',
          dialogueLines: [
            {
              character: 'GIDEON CROFT',
              line: '[fragile, weeping] She knew I would run... She knew I would invent a thousand mathematical excuses just to stay alive down in the dark.',
            },
          ],
          languageVersions: {
            es: {
              currentTakeId: 'take-es-1',
              takes: [
                {
                  id: 'take-es-1',
                  assetUrl: 'https://storage.googleapis.com/sceneflow-assets/clip-1-es.mp4',
                  prompt: 'Spanish localized prompt for shot 1 with Spanish dialogue',
                  createdAt: '2026-04-19T12:00:00.000Z',
                },
              ],
            },
          },
        },
        {
          segmentId: 'seg-2',
          beatId: 'beat-2',
          sequenceIndex: 1,
          startTime: 10,
          endTime: 14,
          status: 'COMPLETE',
          assetType: 'video' as const,
          activeAssetUrl: 'https://storage.googleapis.com/sceneflow-assets/clip-2-en.mp4',
          videoPrompt: 'English master prompt for shot 2',
        },
      ],
    }

    const enLedger = buildShotContextLedger(multilingualScene, undefined, { language: 'en' })
    expect(enLedger[0].videoClipUrl).toBe(
      'https://storage.googleapis.com/sceneflow-assets/clip-1-en.mp4'
    )
    expect(enLedger[0].usingMasterClipFallback).toBe(false)
    expect(enLedger[0].localizedScriptText).toBeUndefined()

    const esLedger = buildShotContextLedger(multilingualScene, undefined, {
      language: 'es',
      sceneTranslation: {
        dialogue: [
          '[fragile, weeping] Ella sabía que yo huiría... que inventaría mil cálculos solo para sobrevivir en la oscuridad.',
        ],
      },
    })
    // Shot 1 has a dedicated Spanish clip in segment.languageVersions.es
    expect(esLedger[0].videoClipUrl).toBe(
      'https://storage.googleapis.com/sceneflow-assets/clip-1-es.mp4'
    )
    expect(esLedger[0].usingMasterClipFallback).toBe(false)
    expect(esLedger[0].videoPrompt).toBe(
      'Spanish localized prompt for shot 1 with Spanish dialogue'
    )
    expect(esLedger[0].localizedScriptText).toContain(
      'Ella sabía que yo huiría... que inventaría mil cálculos solo para sobrevivir en la oscuridad.'
    )
    // Shot 2 has no dedicated Spanish clip, so it falls back to master clip and flags usingMasterClipFallback
    expect(esLedger[1].videoClipUrl).toBe(
      'https://storage.googleapis.com/sceneflow-assets/clip-2-en.mp4'
    )
    expect(esLedger[1].usingMasterClipFallback).toBe(true)

    // Verify prompt includes Spanish localization criteria and translated dialogue
    const esPrompt = buildSceneTextPrompt({
      scene: multilingualScene,
      sceneNumber: 1,
      sceneHeading: 'INT. BUNKER - NIGHT',
      reviewedSource: 'shot_clips',
      shots: esLedger,
      references: {},
      language: 'es',
      sceneTranslation: {
        dialogue: [
          '[fragile, weeping] Ella sabía que yo huiría... que inventaría mil cálculos solo para sobrevivir en la oscuridad.',
        ],
      },
    })
    expect(esPrompt).toContain('Target Review Language: Spanish (ES)')
    expect(esPrompt).toContain('TARGET LANGUAGE VERSION EVALUATION: SPANISH (ES)')
    expect(esPrompt).toContain(
      'Ella sabía que yo huiría... que inventaría mil cálculos solo para sobrevivir en la oscuridad.'
    )
    expect(esPrompt).toContain('clipLanguageSource="LOCALIZED_ES"')
    expect(esPrompt).toContain('clipLanguageSource="SHARED_MASTER_ACTION_CLIP"')
  })

  it('selects rendered streams matching the requested language and avoids cross-language stream fallback', () => {
    const streams = [
      {
        id: 'stream-en',
        language: 'en',
        streamType: 'video',
        status: 'complete',
        mp4Url: 'https://storage.googleapis.com/sceneflow-assets/scene-en.mp4',
      },
      {
        id: 'stream-es',
        language: 'es',
        streamType: 'video',
        status: 'complete',
        mp4Url: 'https://storage.googleapis.com/sceneflow-assets/scene-es.mp4',
      },
    ]

    const chosenEs = selectRenderedStreamForReview(
      streams,
      'https://storage.googleapis.com/sceneflow-assets/legacy-en.mp4',
      undefined,
      'es'
    )
    expect(chosenEs?.streamId).toBe('stream-es')
    expect(chosenEs?.url).toContain('scene-es.mp4')
    expect(chosenEs?.language).toBe('es')

    // Requesting French ('fr') when only EN and ES streams exist should return null, NOT the English stream
    const chosenFr = selectRenderedStreamForReview(
      streams,
      'https://storage.googleapis.com/sceneflow-assets/legacy-en.mp4',
      undefined,
      'fr'
    )
    expect(chosenFr).toBeNull()
  })

  it('persists and merges distinct FlowDirector reviews and scores per language without overwriting other languages', () => {
    const enReview = {
      sceneId: 'scene-1',
      sceneNumber: 1,
      generatedAt: '2026-04-19T10:00:00.000Z',
      modelId: 'gemini-2.5-flash',
      reviewedSource: 'shot_clips',
      reviewedLanguage: 'en',
      reviewedLanguageLabel: 'English',
      arScore: 91,
      directorScore: 87,
      overallScore: 89,
    } as SceneVideoReviewResult

    const esReview = {
      sceneId: 'scene-1',
      sceneNumber: 1,
      generatedAt: '2026-04-19T10:05:00.000Z',
      modelId: 'gemini-2.5-flash',
      reviewedSource: 'shot_clips',
      reviewedLanguage: 'es',
      reviewedLanguageLabel: 'Spanish',
      arScore: 83,
      directorScore: 78,
      overallScore: 81,
    } as SceneVideoReviewResult

    let scene: Record<string, unknown> = { id: 'scene-1', sceneNumber: 1 }
    scene = setSceneVideoReviewForLanguage(scene, 'en', enReview)
    scene = setSceneVideoReviewForLanguage(scene, 'es', esReview)

    expect(getSceneVideoReviewForLanguage(scene, 'en')?.arScore).toBe(91)
    expect(getSceneVideoReviewForLanguage(scene, 'es')?.arScore).toBe(83)
    expect(getSceneVideoReviewForLanguage(scene, 'fr')).toBeNull()

    const map = getSceneVideoReviewsMap(scene)
    expect(Object.keys(map).sort()).toEqual(['en', 'es'])

    // Verify mergeScenePreservingMedia preserves both language reviews across concurrent saves
    const merged = mergeScenePreservingMedia(
      {
        id: 'scene-1',
        videoReviewsByLanguage: { en: enReview },
      } as any,
      {
        id: 'scene-1',
        videoReviewsByLanguage: { es: esReview },
      } as any
    ) as unknown as Record<string, unknown>

    expect(getSceneVideoReviewForLanguage(merged, 'en')?.arScore).toBe(91)
    expect(getSceneVideoReviewForLanguage(merged, 'es')?.arScore).toBe(83)
  })
})

describe('FlowDirector Low-Score Shot Fix Auto-Population', () => {
  it('extracts concrete causes from mixed feedback while filtering purely positive traits', () => {
    const lowShot = {
      shotNumber: 2,
      beatId: 'beat-crt',
      score: 78,
      status: 'warning' as const,
      scriptComplianceScore: 80,
      scriptComplianceNote:
        'Telemetry text displays required metrics, but scanline drift introduces minor text degradation.',
      visualQualityNote: 'CRT curvature is accurate; text exhibits slight jitter.',
      continuityNote: 'Maintains green phosphor palette seen on console displays.',
      hasVideoClip: true,
      hasKeyframe: true,
      anomalyIds: [],
    }

    const causes = extractLowScoreCauseClauses(lowShot)
    expect(causes.map((c) => c.clause)).toEqual([
      'scanline drift introduces minor text degradation',
      'text exhibits slight jitter',
    ])

    const synthesized = synthesizeFlowDirectorShotFixInstruction({
      shot: lowShot,
      anomalies: [],
      recommendations: [],
    })
    expect(synthesized).not.toBeNull()
    expect(synthesized!.instruction).toContain('scanline drift introduces minor text degradation')
    expect(synthesized!.instruction).toContain('text exhibits slight jitter')
    expect(synthesized!.instruction).not.toContain('green phosphor palette')
  })

  it('auto-populates fixInstruction during normalizeReviewResult and resolves unapplied beat fixes cleanly', () => {
    const shots = [
      {
        shotNumber: 1,
        beatId: 'beat-clean',
        segmentId: 'seg-1',
        timecodeRange: '00:00 - 00:06',
        kind: 'action' as const,
        scriptText: 'Exterior console overview.',
      },
      {
        shotNumber: 2,
        beatId: 'beat-crt',
        segmentId: 'seg-2',
        timecodeRange: '00:06 - 00:12',
        kind: 'action' as const,
        scriptText: 'Close-up on CRT telemetry display.',
      },
    ]

    const normalized = normalizeReviewResult(
      {
        arScore: 84,
        directorScore: 79,
        shotBreakdown: [
          {
            shotNumber: 1,
            beatId: 'beat-clean',
            score: 92,
            status: 'pass',
            scriptComplianceScore: 94,
            scriptComplianceNote: 'Matches written action cleanly.',
            visualQualityNote: 'Lighting and framing are sharp and natural.',
            continuityNote: 'Consistent with scene palette.',
          },
          {
            shotNumber: 2,
            beatId: 'beat-crt',
            score: 76,
            status: 'warning',
            scriptComplianceScore: 78,
            scriptComplianceNote:
              'Telemetry text displays required metrics, but scanline drift introduces minor text degradation.',
            visualQualityNote: 'CRT curvature is accurate; text exhibits slight jitter.',
            continuityNote: 'Maintains green phosphor palette seen on console displays.',
          },
        ],
        anomalies: [],
        recommendations: [],
      },
      {
        sceneId: 'scene-crt',
        sceneNumber: 1,
        reviewedSource: 'shot_clips',
        reviewedClipCount: 2,
        reviewedKeyframeCount: 2,
        referencePlateCount: 1,
        shots,
        modelId: 'gemini-3.8-flash',
      }
    )

    // Clean shot stays unflagged
    expect(normalized.shotBreakdown[0].fixInstruction).toBeUndefined()
    expect(resolveFlowDirectorShotFix({ review: normalized, beatId: 'beat-clean' })).toBeNull()

    // Low-scoring shot automatically carries fixInstruction
    expect(normalized.shotBreakdown[1].fixInstruction).toContain('scanline drift')
    expect(normalized.shotBreakdown[1].fixInstruction).toContain('text exhibits slight jitter')

    let scene: Record<string, any> = {
      id: 'scene-crt',
      sceneNumber: 1,
      beats: shots.map((s, idx) => ({
        beatId: s.beatId,
        sequenceIndex: idx,
        kind: 'action',
        actionDescription: s.scriptText,
      })),
    }
    scene = setSceneVideoReviewForLanguage(scene, 'en', normalized)

    const beatFix = resolveFlowDirectorShotFixForBeat({
      scene,
      beatId: 'beat-crt',
      shotNumber: 2,
      language: 'en',
    })
    expect(beatFix).not.toBeNull()
    expect(beatFix!.score).toBe(76)
    expect(beatFix!.instruction).toContain('scanline drift')
    expect(beatFix!.instruction).toContain('slight jitter')

    // Once Shot Director saves/applies the fix, it clears for that beat
    const appliedScene = markFlowDirectorShotFixAppliedOnScene(scene, 'beat-crt', 'en')
    expect(
      resolveFlowDirectorShotFixForBeat({
        scene: appliedScene,
        beatId: 'beat-crt',
        shotNumber: 2,
        language: 'en',
      })
    ).toBeNull()
  })

  it('wires auto-populated shot fix instructions into SceneVideoReviewerPanel, BeatDirectionEditor, and BeatDirectorDialog', () => {
    const reviewerPanel = readSource(
      'src/components/vision/scene-production/SceneVideoReviewerPanel.tsx'
    )
    expect(reviewerPanel).toContain('resolveFlowDirectorShotFix')
    expect(reviewerPanel).toContain("instruction: selectedShotFix?.instruction || ''")
    expect(reviewerPanel).toContain('Auto-Populated Shot Fix Direction')

    const beatEditor = readSource('src/components/vision/BeatDirectionEditor.tsx')
    expect(beatEditor).toContain('resolveFlowDirectorShotFixForBeat')
    expect(beatEditor).toContain('markFlowDirectorShotFixAppliedOnScene')
    expect(beatEditor).toContain('flowDirectorFix={flowDirectorFix}')

    const beatDialog = readSource('src/components/vision/BeatDirectorDialog.tsx')
    expect(beatDialog).toContain('flowDirectorFix')
    expect(beatDialog).toContain('setRefineInstruction(nextInstruction)')
    expect(beatDialog).toContain('Pre-populated from FlowDirector')
  })
})

describe('FlowDirector Phase 1 — Tolerance Tiers, 5 Explained Dimensions & Per-Stage Currency', () => {
  it('evaluates verdicts and shot statuses cleanly across Social, Creator, and Cinema tolerance tiers', () => {
    // Score 74: Ready to Ship for Social (70+), Quick Polish for Creator (78+), Needs Pickup for Cinema (88+/75+)
    expect(evaluateScoreForTolerance(74, 'social').verdict).toBe('ready')
    expect(evaluateScoreForTolerance(74, 'standard').verdict).toBe('polish')
    expect(evaluateScoreForTolerance(74, 'cinema').verdict).toBe('needs_pickup')

    // Score 82: Ready for Social & Creator, Quick Polish for Cinema
    expect(evaluateScoreForTolerance(82, 'standard').verdict).toBe('ready')
    expect(evaluateScoreForTolerance(82, 'cinema').verdict).toBe('polish')

    // Relative score projection when user switches tolerance bar in UI
    expect(resolveToleranceAdjustedScore(74, 'cinema', 'social')).toBe(84)
    expect(resolveToleranceAdjustedScore(74, 'cinema', 'standard')).toBe(79)
    expect(resolveToleranceAdjustedScore(82, 'standard', 'standard')).toBe(82)

    // Single minor anomaly: passes on Social/Creator when adjusted score meets ship bar, warns on Cinema
    const shotWithMinor = { score: 80, status: 'warning' as const, anomalyIds: ['a-minor'] }
    const minorAnoms = [
      {
        id: 'a-minor',
        shotNumber: 1,
        category: 'lighting_jump' as const,
        severity: 'minor' as const,
        origin: 'frame' as const,
        title: 'Slight highlight warmth shift',
        description: 'Marginally warmer specular rim.',
        evidence: 'Shot 1',
      },
    ]
    expect(
      resolveToleranceAdjustedShotStatus({
        shot: shotWithMinor,
        anomalies: minorAnoms,
        reviewTier: 'standard',
        displayTier: 'standard',
      }).status
    ).toBe('pass')
    expect(
      resolveToleranceAdjustedShotStatus({
        shot: shotWithMinor,
        anomalies: minorAnoms,
        reviewTier: 'cinema',
        displayTier: 'cinema',
      }).status
    ).toBe('warning')
  })

  it('produces 5 stage-specific explained visual dimensions summing to 100% weight for Stills, Clips, and Scene', () => {
    const baseScene = {
      id: 'scene-dims',
      sceneNumber: 1,
      heading: 'INT. STUDY - NIGHT',
      beats: [{ beatId: 'b-1', sequenceIndex: 0, kind: 'action' as const, text: 'Marcus turns.' }],
    }
    const shots = buildShotContextLedger(baseScene)

    const stillsReview = normalizeReviewResult(
      { arScore: 84, visualDimensions: [{ id: 'script_fidelity', score: 86, feedback: 'Keyframes depict Marcus clearly.' }] },
      {
        sceneId: 'scene-dims',
        sceneNumber: 1,
        sceneHeading: 'INT. STUDY - NIGHT',
        reviewedSource: 'keyframes_only',
        reviewedClipCount: 0,
        reviewedKeyframeCount: 1,
        referencePlateCount: 2,
        shots,
        modelId: 'gemini-3.8-flash',
      }
    )
    const clipsReview = normalizeReviewResult(
      { arScore: 81 },
      {
        sceneId: 'scene-dims',
        sceneNumber: 1,
        sceneHeading: 'INT. STUDY - NIGHT',
        reviewedSource: 'shot_clips',
        reviewedClipCount: 1,
        reviewedKeyframeCount: 1,
        referencePlateCount: 2,
        shots,
        modelId: 'gemini-3.8-flash',
      }
    )
    const sceneReview = normalizeReviewResult(
      { arScore: 86 },
      {
        sceneId: 'scene-dims',
        sceneNumber: 1,
        sceneHeading: 'INT. STUDY - NIGHT',
        reviewedSource: 'rendered_mp4',
        reviewedClipCount: 1,
        reviewedKeyframeCount: 1,
        referencePlateCount: 2,
        shots,
        modelId: 'gemini-3.8-flash',
      }
    )

    for (const rev of [stillsReview, clipsReview, sceneReview]) {
      const dims = resolveDisplayVisualDimensions(rev)
      expect(dims).toHaveLength(5)
      const totalWeight = dims.reduce((sum, d) => sum + (d.weight || 0), 0)
      expect(totalWeight).toBe(100)
      for (const dim of dims) {
        expect(dim.description && dim.description.length > 15).toBe(true)
        expect(dim.feedback && dim.feedback.length > 10).toBe(true)
      }
    }

    // Distinct dimension names tailored to each stage
    expect(resolveDisplayVisualDimensions(stillsReview).map((d) => d.id)).toContain('script_fidelity')
    expect(resolveDisplayVisualDimensions(clipsReview).map((d) => d.id)).toContain('motion_realism')
    expect(resolveDisplayVisualDimensions(sceneReview).map((d) => d.id)).toContain('audiovisual_lipsync')
  })

  it('stores Stills, Clips, and Scene reviews independently per language, merges safely, and labels workflow badge explicitly', () => {
    const makeStageReview = (
      stage: 'stills' | 'clips' | 'scene',
      arScore: number,
      generatedAt: string
    ): SceneVideoReviewResult => ({
      sceneId: 'scene-stage',
      sceneNumber: 1,
      sceneHeading: 'INT. STUDY - NIGHT',
      reviewedLanguage: 'en',
      reviewedStage: stage,
      toleranceTier: 'standard',
      reviewedSource:
        stage === 'stills' ? 'keyframes_only' : stage === 'clips' ? 'shot_clips' : 'rendered_mp4',
      reviewedClipCount: stage === 'stills' ? 0 : 2,
      reviewedKeyframeCount: 2,
      referencePlateCount: 2,
      generatedAt,
      modelId: 'gemini-3.8-flash',
      arScore,
      directorScore: arScore,
      overallScore: arScore,
      executiveSummary: `${stage} summary`,
      audiencePerspective: {
        arScore,
        summary: `${stage} summary`,
        emotionalArcAssessment: 'Clear',
        narrativeClarity: 'Clear',
        pacingAndMomentum: 'Steady',
        dimensions: [],
      },
      directorPerspective: {
        directorScore: arScore,
        summary: `${stage} summary`,
        scriptComplianceScore: arScore,
        continuityScore: arScore,
        technicalExecutionScore: arScore,
        coverageAndBlockingNotes: 'Solid',
        dimensions: [],
      },
      shotBreakdown: [],
      anomalies: [],
      recommendations: [],
    })

    let scene: Record<string, any> = { id: 'scene-stage', sceneNumber: 1 }
    scene = setSceneVideoReviewForStage(
      scene,
      'en',
      'stills',
      makeStageReview('stills', 86, '2026-12-15T01:00:00.000Z')
    )
    expect(getBestSceneFlowDirectorBadge(scene, 'en')).toMatchObject({
      stage: 'stills',
      stageLabel: 'Stills',
      score: 86,
    })

    // Adding Clips review does NOT overwrite Stills review!
    scene = setSceneVideoReviewForStage(
      scene,
      'en',
      'clips',
      makeStageReview('clips', 78, '2026-12-15T02:00:00.000Z')
    )
    expect(getSceneVideoReviewForStage(scene, 'en', 'stills')?.arScore).toBe(86)
    expect(getSceneVideoReviewForStage(scene, 'en', 'clips')?.arScore).toBe(78)
    expect(getSceneVideoReviewForStage(scene, 'en', 'scene')).toBeNull()
    expect(getBestSceneFlowDirectorBadge(scene, 'en')).toMatchObject({
      stage: 'clips',
      stageLabel: 'Clips',
      score: 78,
    })

    // Adding Scene review promotes badge to Scene while preserving Stills & Clips
    scene = setSceneVideoReviewForStage(
      scene,
      'en',
      'scene',
      makeStageReview('scene', 84, '2026-12-15T03:00:00.000Z')
    )
    const allStages = getSceneVideoReviewsByStageForLanguage(scene, 'en')
    expect(allStages.stills?.arScore).toBe(86)
    expect(allStages.clips?.arScore).toBe(78)
    expect(allStages.scene?.arScore).toBe(84)
    expect(getBestSceneFlowDirectorBadge(scene, 'en')).toMatchObject({
      stage: 'scene',
      stageLabel: 'Scene',
      score: 84,
    })

    // Concurrent merge preserves independent per-stage slots across saves
    const siblingSave = setSceneVideoReviewForStage(
      { id: 'scene-stage', sceneNumber: 1 },
      'es',
      'clips',
      makeStageReview('clips', 82, '2026-12-15T04:00:00.000Z')
    )
    const merged = mergeScenePreservingMedia(scene, siblingSave)
    expect(getSceneVideoReviewForStage(merged, 'en', 'stills')?.arScore).toBe(86)
    expect(getSceneVideoReviewForStage(merged, 'en', 'scene')?.arScore).toBe(84)
    expect(getSceneVideoReviewForStage(merged, 'es', 'clips')?.arScore).toBe(82)
  })

  it('detects outdated FlowDirector reviews when stills, end frames, clips, or scene MP4 URLs change', () => {
    const initialShots = [
      {
        shotNumber: 1,
        startFrameUrl: 'https://blob.example/s1-start-v1.png',
        endFrameUrl: 'https://blob.example/s1-end-v1.png',
        videoClipUrl: 'https://blob.example/s1-clip-v1.mp4',
      },
      {
        shotNumber: 2,
        startFrameUrl: 'https://blob.example/s2-start-v1.png',
        endFrameUrl: null,
        videoClipUrl: 'https://blob.example/s2-clip-v1.mp4',
      },
    ]

    const stillsHash = computeFlowDirectorStageMediaHash({
      stage: 'stills',
      shots: initialShots,
    })
    const fakeStillsReview = {
      mediaHash: stillsHash.mediaHash,
      inspectedShotUrls: stillsHash.inspectedShotUrls,
    } as SceneVideoReviewResult

    expect(
      evaluateFlowDirectorReviewCurrency({
        review: fakeStillsReview,
        stage: 'stills',
        shots: initialShots,
      }).isOutdated
    ).toBe(false)

    // Updating Shot 1's END frame invalidates Stills currency
    const updatedEndFrameShots = [
      { ...initialShots[0], endFrameUrl: 'https://blob.example/s1-end-v2.png' },
      initialShots[1],
    ]
    const stillsStale = evaluateFlowDirectorReviewCurrency({
      review: fakeStillsReview,
      stage: 'stills',
      shots: updatedEndFrameShots,
    })
    expect(stillsStale.isOutdated).toBe(true)
    expect(stillsStale.changedCount).toBe(1)
    expect(stillsStale.summary).toContain('1 still updated')

    // Updating Shot 2's clip invalidates Clips currency, not Stills
    const clipsHash = computeFlowDirectorStageMediaHash({
      stage: 'clips',
      shots: initialShots,
    })
    const fakeClipsReview = {
      mediaHash: clipsHash.mediaHash,
      inspectedShotUrls: clipsHash.inspectedShotUrls,
    } as SceneVideoReviewResult
    const updatedClipShots = [
      initialShots[0],
      { ...initialShots[1], videoClipUrl: 'https://blob.example/s2-clip-v2.mp4' },
    ]
    const clipsStale = evaluateFlowDirectorReviewCurrency({
      review: fakeClipsReview,
      stage: 'clips',
      shots: updatedClipShots,
    })
    expect(clipsStale.isOutdated).toBe(true)
    expect(clipsStale.summary).toContain('1 clip updated')
  })
})

describe('FlowDirector Phase 2 & 3 — Fix Execution Completeness, Multimodal Accuracy & Route Security', () => {
  it('folds videoMotionGuidance into beatDirection.clipAction, marks segment isStale without freezing userEditedPrompt, and resolves Start & End keyframes in ledger', () => {
    const scenes = [
      {
        id: 'scene-p2',
        sceneNumber: 1,
        heading: 'INT. STUDY - NIGHT',
        beats: [
          {
            beatId: 'b-1',
            sequenceIndex: 0,
            kind: 'action' as const,
            text: 'Marcus stands motionless while Elara leans over the ledger.',
            storyboardStartImageUrl: 'https://blob.example/b1-start.png',
            storyboardEndImageUrl: 'https://blob.example/b1-end.png',
            beatDirection: {
              shotType: 'Medium Two-Shot',
              clipAction: 'Marcus stands screen-right watching Elara.',
            },
          },
        ],
        segments: [
          {
            segmentId: 'seg-1',
            beatId: 'b-1',
            sequenceIndex: 0,
            videoPrompt: 'Old prompt',
            isStale: false,
          },
        ],
      },
    ]

    // Phase 3: ledger resolves BOTH start and end frame URLs
    const ledger = buildShotContextLedger(scenes[0], scenes[0].segments)
    expect(ledger[0].startFrameUrl).toBe('https://blob.example/b1-start.png')
    expect(ledger[0].endFrameUrl).toBe('https://blob.example/b1-end.png')

    const rec: SceneVideoRecommendation = {
      id: 'rec-motion',
      title: 'Hold Steady Camera and Slow Hand Glide',
      description: 'Avoid sudden whip motion on Marcus.',
      rationale: 'Eliminates temporal hand morphing.',
      priority: 'high',
      estimatedArImpact: 6,
      target: 'shot_director',
      category: 'motion_retake',
      shotNumber: 1,
      beatId: 'b-1',
      segmentId: 'seg-1',
      directorInstruction: 'Keep camera locked and glide smoothly.',
      shotPatch: { cameraMovement: 'Slow Dolly-In' },
      videoMotionGuidance: 'Slow steady thumb press against the silver watch chain; no sudden head whip.',
      negativePromptAdditions: 'morphing fingers, jittery camera',
    }

    const res = applyShotDirectorRecommendationsToScenes({
      scenes,
      sceneIdx: 0,
      recommendations: [{ recommendation: rec }],
      characters: [{ id: 'c-marcus', name: 'Marcus' }, { id: 'c-elara', name: 'Elara' }],
      locationReferences: [],
      objectReferences: [],
    })

    const updatedBeat = getSceneBeats(res.scenes[0])[0] as any
    expect(updatedBeat.beatDirection?.clipAction).toContain('Slow steady thumb press')
    expect(typeof updatedBeat.beatDirection?.flowDirectorAppliedAt).toBe('string')
    const updatedSeg = res.scenes[0].segments[0]
    expect(updatedSeg.isStale).toBe(true)
    expect(updatedSeg.userEditedPrompt).toBeUndefined()
    expect(updatedSeg.negativePrompt).toBe('morphing fingers, jittery camera')
  })

  it('preserves audio_mixer target during review normalization', () => {
    const ledger = buildShotContextLedger({
      id: 'scene-audio',
      sceneNumber: 1,
      heading: 'INT. HALL - DAY',
      beats: [{ beatId: 'b-1', sequenceIndex: 0, kind: 'dialogue' as const, text: 'Hello.' }],
    })

    const result = normalizeReviewResult(
      {
        arScore: 77,
        recommendations: [
          {
            id: 'rec-audio-1',
            title: 'Shift Dialogue Track +180ms in Mixer',
            description: 'Lip movement leads spoken audio by ~180ms.',
            rationale: 'Restores clean lip-sync.',
            priority: 'high',
            estimatedArImpact: 5,
            target: 'audio_mixer',
            category: 'audio_sync',
            shotNumber: 1,
            directorInstruction: 'Offset Shot 1 dialogue cue by +180ms in the Mixer.',
          },
        ],
      },
      {
        sceneId: 'scene-audio',
        sceneNumber: 1,
        sceneHeading: 'INT. HALL - DAY',
        reviewedSource: 'rendered_mp4',
        reviewedClipCount: 1,
        reviewedKeyframeCount: 1,
        referencePlateCount: 0,
        shots: ledger,
        modelId: 'gemini-3.8-flash',
      }
    )

    expect(result.recommendations[0].target).toBe('audio_mixer')
  })

  it('wires Phase 1–3 contracts across UI, video queue, Vertex AI Gemini client, and review API route', () => {
    // 1. Negative prompts wired into segmentConfigBuilder and useVideoQueue
    const segConfigBuilder = readSource('src/lib/vision/segmentConfigBuilder.ts')
    expect(segConfigBuilder).toContain('segment.negativePrompt')
    const videoQueue = readSource('src/hooks/useVideoQueue.ts')
    expect(videoQueue).toContain('segment.negativePrompt')

    // 2. SceneVideoReviewerPanel UX overhaul: no Director card, has tolerance + Verdict Only + inline feedback + Start/End + Audio/Mixer + quick regen
    const panel = readSource('src/components/vision/scene-production/SceneVideoReviewerPanel.tsx')
    expect(panel).not.toContain('Director Execution &amp; Compliance')
    expect(panel).toContain('Audience quality tolerance')
    expect(panel).toContain('Verdict Only')
    expect(panel).toContain('{dim.feedback}')
    expect(panel).toContain('monitorStillRole')
    expect(panel).toContain('Regenerate Still')
    expect(panel).toContain('Retake Clip')
    expect(panel).toContain('Open Audio Tab')
    expect(panel).toContain('resolvedBeat.beatIndex + 1')
    expect(panel).not.toContain('resolvedBeat.shotNumber')

    // 3. ScriptPanel stage-explicit tab badge & audio/mixer/regen callbacks
    const scriptPanel = readSource('src/components/vision/ScriptPanel.tsx')
    expect(scriptPanel).toContain('getBestSceneFlowDirectorBadge')
    expect(scriptPanel).toContain('onOpenAudioTab')
    expect(scriptPanel).toContain('onOpenMixerTab')
    expect(scriptPanel).toContain('onRegenerateBeatStill')
    expect(scriptPanel).toContain('onRegenerateBeatClip')

    // 4. Vertex AI Gemini client supports fps, mediaResolution, and responseSchema
    const gemini = readSource('src/lib/vertexai/gemini.ts')
    expect(gemini).toContain('fps?: number')
    expect(gemini).toContain('mediaResolution?:')
    expect(gemini).toContain('responseSchema?:')

    // 5. Multimodal reviewer attaches End Keyframes, caps inline bytes, stages large blobs to GCS, sets 2 FPS on clips, and guards 0-media hallucination
    const reviewer = readSource('src/lib/intelligence/scene-video-reviewer.ts')
    expect(reviewer).toContain('END KEYFRAME STILL')
    expect(reviewer).toContain('MAX_TOTAL_INLINE_BYTES')
    expect(reviewer).toContain('uploadToGCS')
    expect(reviewer).toContain('flowdirector-stage-')
    expect(reviewer).toContain('fps: 2')
    expect(reviewer).toContain('mediaResolution')
    expect(reviewer).toContain('No rendered shot clips could be loaded for Clips inspection.')
    expect(reviewer).toContain('No shot stills/keyframes exist yet to inspect.')

    // 6. API route closes empty-projectId auth bypass, accepts toleranceTier, and stores per-stage
    const route = readSource('src/app/api/vision/review-scene-video/route.ts')
    expect(route).toContain('const demoMode = Boolean(projectId) && isDemoProjectId(projectId)')
    expect(route).toContain('if (!demoMode) {')
    expect(route).toContain("return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })")
    expect(route).toContain('getSceneVideoReviewForStage')
    expect(route).toContain('setSceneVideoReviewForStage')
    expect(route).toContain('normalizeToleranceTier')
  })
})
