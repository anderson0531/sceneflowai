import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/vertexai/gemini', () => ({
  generateWithVision: vi.fn(),
}))

import { generateWithVision } from '@/lib/vertexai/gemini'
import {
  buildHostAngleSlotId,
  buildHostEnrollmentPortalSlots,
  buildHostEnrollmentQrUrl,
  computeHostEnrollmentReadiness,
  getHostCalibrationScriptForLocale,
  HOST_AMBIENT_NOISE_MAX_DBFS,
  HOST_GROOMING_PREP_ITEMS,
  parseHostAngleSlotId,
  resolveHostPlateForCameraAngle,
  validateHostGroomingChecklist,
  type HostIdentityBundle,
} from '@/lib/continuity/hostEnrollmentService'
import { applyPromotedSubmissionToProjectMetadata } from '@/lib/continuity/continuityPortalService'
import {
  computeWordErrorRate,
  detectConsecutiveRepeatedPhrases,
  detectTruncatedEnding,
  evaluateDraftClipQaMetrics,
  extractExpectedDialogueFromPrompt,
  inspectDraftClipWithGemini,
  shouldAutoRetryDraftClip,
} from '@/lib/video/draftClipQaService'
import {
  getSeriesProductionProfile,
  isSeriesProductionFormat,
} from '@/config/series/productionFormats'
import {
  getSeriesFormatMapping,
  SOLO_PLUS_AI_COHOST_GRAMMAR_BLOCK,
} from '@/lib/series/episodeBatchPrompt'

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf8')
}

describe('Phase 1E — QR "Groom Once" Mobile Enrollment & HostIdentityBundle', () => {
  it('validates mandatory camera-ready grooming/lighting/quiet-room checklist and ambient noise ceiling', () => {
    expect(HOST_GROOMING_PREP_ITEMS).toHaveLength(3)

    const incomplete = validateHostGroomingChecklist({
      groomingConfirmed: true,
      lightingConfirmed: false,
      quietRoomConfirmed: true,
      ambientNoiseDbfs: -36,
    })
    expect(incomplete.valid).toBe(false)
    expect(incomplete.missingChecks).toEqual(['lightingConfirmed'])
    expect(incomplete.noiseWarning).toContain(`${HOST_AMBIENT_NOISE_MAX_DBFS} dBFS`)

    const clean = validateHostGroomingChecklist({
      groomingConfirmed: true,
      lightingConfirmed: true,
      quietRoomConfirmed: true,
      ambientNoiseDbfs: -50,
      acknowledgedAt: '2026-12-29T12:00:00.000Z',
    })
    expect(clean.valid).toBe(true)
    expect(clean.missingChecks).toHaveLength(0)
    expect(clean.noiseWarning).toBeNull()
  })

  it('builds 3-angle + voice QR enrollment slots, parses slot IDs, and builds mobile QR URLs', () => {
    const slots = buildHostEnrollmentPortalSlots({
      characterId: 'char_brian',
      characterName: 'Brian',
    })
    expect(slots).toHaveLength(4)
    expect(slots.map((s) => s.slotId)).toEqual([
      'host_angle:char_brian:front_0',
      'host_angle:char_brian:left_45',
      'host_angle:char_brian:right_45',
      'voice:char_brian',
    ])
    expect(parseHostAngleSlotId(buildHostAngleSlotId('char_brian', 'left_45'))).toEqual({
      characterId: 'char_brian',
      angle: 'left_45',
    })
    expect(parseHostAngleSlotId('wardrobe:char_brian:w1')).toBeNull()

    const qrUrl = buildHostEnrollmentQrUrl({
      origin: 'https://sceneflowai.studio/',
      token: 'tok_abc123',
      locale: 'en',
      characterId: 'char_brian',
    })
    expect(qrUrl).toBe(
      'https://sceneflowai.studio/share/continuity/tok_abc123?mode=host_enrollment&lang=en&host=char_brian'
    )
    expect(getHostCalibrationScriptForLocale('es-MX').languageCode).toBe('es-ES')
    expect(getHostCalibrationScriptForLocale('en').script).toContain('one, two, three')
  })

  it('promotes mobile QR 3-angle + voice submissions into character.hostIdentityBundle and resolves camera plates', () => {
    const checklist = {
      groomingConfirmed: true,
      lightingConfirmed: true,
      quietRoomConfirmed: true,
      ambientNoiseDbfs: -49,
      acknowledgedAt: '2026-12-29T12:10:00.000Z',
    }

    let metadata: Record<string, unknown> = {
      visionPhase: {
        characters: [{ id: 'char_brian', name: 'Brian', description: 'Podcast Host' }],
      },
    }

    // 1. Front 0° scan
    metadata = applyPromotedSubmissionToProjectMetadata(metadata, {
      slot_id: 'host_angle:char_brian:front_0',
      slot_type: 'host_angle',
      slot_name: 'Brian — Front (0° Eye-Level)',
      blob_url: 'https://blob.test/brian-front-0.jpg',
      metadata: {
        targetCharacterId: 'char_brian',
        hostEnrollmentAngle: 'front_0',
        hostGroomingChecklist: checklist,
      },
    })

    // 2. Left 45° scan (Cam C)
    metadata = applyPromotedSubmissionToProjectMetadata(metadata, {
      slot_id: 'host_angle:char_brian:left_45',
      slot_type: 'host_angle',
      slot_name: 'Brian — Left 45°',
      blob_url: 'https://blob.test/brian-left-45.jpg',
      metadata: {
        targetCharacterId: 'char_brian',
        hostEnrollmentAngle: 'left_45',
      },
    })

    // 3. Right 45° scan (Cam D)
    metadata = applyPromotedSubmissionToProjectMetadata(metadata, {
      slot_id: 'host_angle:char_brian:right_45',
      slot_type: 'host_angle',
      slot_name: 'Brian — Right 45°',
      blob_url: 'https://blob.test/brian-right-45.jpg',
      metadata: {
        targetCharacterId: 'char_brian',
        hostEnrollmentAngle: 'right_45',
      },
    })

    // 4. Voice Consent + Calibration WAV promotion
    metadata = applyPromotedSubmissionToProjectMetadata(metadata, {
      slot_id: 'voice:char_brian',
      slot_type: 'character_voice',
      slot_name: 'Brian',
      blob_url: 'https://blob.test/brian-voice-raw.mp4',
      metadata: {
        targetCharacterId: 'char_brian',
        languageCode: 'en-US',
        consentAudioBlobUrl: 'https://blob.test/brian-consent.wav',
        referenceSliceWavUrl: 'https://blob.test/brian-ref-15s.wav',
        googleVoiceCloningKey: 'chirp3_key_brian',
      },
    })

    const visionPhase = metadata.visionPhase as {
      characters: Array<{ referenceImage?: string; hostIdentityBundle?: HostIdentityBundle }>
    }
    const char = visionPhase.characters[0]
    const bundle = char.hostIdentityBundle as HostIdentityBundle
    expect(char.referenceImage).toBe('https://blob.test/brian-front-0.jpg')
    expect(bundle.plates.front0DegUrl).toBe('https://blob.test/brian-front-0.jpg')
    expect(bundle.plates.left45DegUrl).toBe('https://blob.test/brian-left-45.jpg')
    expect(bundle.plates.right45DegUrl).toBe('https://blob.test/brian-right-45.jpg')
    expect(bundle.voice.googleVoiceCloningKey).toBe('chirp3_key_brian')
    expect(bundle.voice.consentAudioBlobUrl).toBe('https://blob.test/brian-consent.wav')
    expect(bundle.enrollmentGroomingAckAt).toBe('2026-12-29T12:10:00.000Z')

    const readiness = computeHostEnrollmentReadiness(bundle)
    expect(readiness.scorePct).toBe(100)
    expect(readiness.isReadyForMultiCam).toBe(true)
    expect(readiness.isReadyForVoiceClone).toBe(true)
    expect(readiness.isReadyForNativeAvatar).toBe(true)
    expect(readiness.missingItems).toHaveLength(0)

    // Angle plate resolution matches Cam C -> left45, Cam D -> right45, Cam A/B -> front0
    expect(resolveHostPlateForCameraAngle(bundle, 'side_45_left')).toBe(
      'https://blob.test/brian-left-45.jpg'
    )
    expect(resolveHostPlateForCameraAngle(bundle, 'side_45_right')).toBe(
      'https://blob.test/brian-right-45.jpg'
    )
    expect(resolveHostPlateForCameraAngle(bundle, 'tight_closeup')).toBe(
      'https://blob.test/brian-front-0.jpg'
    )
  })
})

describe('Phase 2A — Automated 720p Draft ASR + VLM Continuity QA Gate', () => {
  it('computes accurate WER with spoken token normalization and catches T7 Take 1 repeated words', () => {
    expect(
      computeWordErrorRate(
        'We benchmarked Omni 1.3 Flash in 4K via the Vertex API.',
        'We benchmarked Omni one point three Flash in four K via the Vertex A P I.'
      )
    ).toBeLessThanOrEqual(0.08)

    // T7 Take 1 repeated phrase stutter
    const stutters = detectConsecutiveRepeatedPhrases(
      "Welcome back to the show. Today we're breaking down breaking down the workflow change.",
      "Welcome back to the show. Today we're breaking down the workflow change."
    )
    expect(stutters).toContain('breaking down')

    // Intentional script repetition is NOT falsely flagged
    const deliberate = detectConsecutiveRepeatedPhrases(
      'Wait, wait, listen to this right now.',
      'Wait, wait, listen to this right now.'
    )
    expect(deliberate).toHaveLength(0)

    // T6 clipped ending detection
    const clipped = detectTruncatedEnding(
      'Ten second clips force creators to chop every thought before pacing starts rushing.',
      'Ten second clips force creators to chop every thought before pacing'
    )
    expect(clipped).toEqual(['starts', 'rushing'])
  })

  it('flags T7 stutters for 1x 720p auto-retry and recommends 1080p/4K upscale on clean passes', () => {
    // Clean Take 2 -> PASS + Upscale Recommended
    const passRes = evaluateDraftClipQaMetrics({
      targetTranscript:
        "Welcome back to the show. Today we're breaking down the one workflow change that doubled our weekly episode output.",
      inspection: {
        observedTranscript:
          "Welcome back to the show. Today we're breaking down the one workflow change that doubled our weekly episode output.",
        hasBackgroundMusic: false,
        backgroundMatchesStudio: true,
        hasHighContrastBackdropSeam: false,
        hasMouthOrFaceOcclusion: false,
      },
      clipDurationSeconds: 10,
      resolution: '720p',
      attemptIndex: 0,
    })
    expect(passRes.passed).toBe(true)
    expect(passRes.shouldAutoRetry).toBe(false)
    expect(passRes.upscaleRecommended).toBe(true)
    expect(passRes.flags).toHaveLength(0)

    // T7 Take 1 repeated words -> FAIL + Auto-Retry on Attempt 0, stop retrying on Attempt 1
    const stutterAttempt0 = evaluateDraftClipQaMetrics({
      targetTranscript: 'Today we are breaking down the workflow change.',
      inspection: {
        observedTranscript: 'Today we are breaking down breaking down the workflow change.',
        hasBackgroundMusic: false,
        backgroundMatchesStudio: true,
        hasHighContrastBackdropSeam: false,
        hasMouthOrFaceOcclusion: false,
      },
      clipDurationSeconds: 10,
      resolution: '720p',
      attemptIndex: 0,
    })
    expect(stutterAttempt0.passed).toBe(false)
    expect(stutterAttempt0.flags).toContain('ASR_REPEATED_WORDS')
    expect(stutterAttempt0.shouldAutoRetry).toBe(true)
    expect(stutterAttempt0.upscaleRecommended).toBe(false)
    expect(shouldAutoRetryDraftClip(stutterAttempt0, 0, 1)).toBe(true)
    expect(shouldAutoRetryDraftClip(stutterAttempt0, 1, 1)).toBe(false)

    // T2 bright-wall warning alone is non-blocking (passes with advisory note)
    const brightWallOnly = evaluateDraftClipQaMetrics({
      targetTranscript: 'Keep the lighting honest and the camera locked.',
      inspection: {
        observedTranscript: 'Keep the lighting honest and the camera locked.',
        hasBackgroundMusic: false,
        backgroundMatchesStudio: true,
        hasHighContrastBackdropSeam: true,
        hasMouthOrFaceOcclusion: false,
      },
      clipDurationSeconds: 8,
      resolution: '720p',
    })
    expect(brightWallOnly.passed).toBe(true)
    expect(brightWallOnly.flags).toContain('VISUAL_HIGH_CONTRAST_SEAM')
    expect(brightWallOnly.summary).toContain('darker acoustic studio')

    // T4 studio backdrop drop + music bleed -> blocking auto-retry
    const drifted = evaluateDraftClipQaMetrics({
      targetTranscript: 'Wait before you buy another lens.',
      inspection: {
        observedTranscript: 'Wait before you buy another lens.',
        hasBackgroundMusic: true,
        backgroundMatchesStudio: false,
        hasHighContrastBackdropSeam: false,
        hasMouthOrFaceOcclusion: false,
      },
      clipDurationSeconds: 10,
      resolution: '720p',
      attemptIndex: 0,
    })
    expect(drifted.passed).toBe(false)
    expect(drifted.flags).toEqual(expect.arrayContaining(['AUDIO_MUSIC_BLEED', 'VISUAL_BG_DRIFT']))
    expect(drifted.shouldAutoRetry).toBe(true)
  })

  it('runs multimodal Gemini 3.8 Flash inspection cleanly and fails open safely on transport errors', async () => {
    const mockedVision = vi.mocked(generateWithVision)
    mockedVision.mockResolvedValueOnce({
      text: JSON.stringify({
        observedTranscript: 'Welcome back to the studio today.',
        hasBackgroundMusic: false,
        backgroundMatchesStudio: true,
        hasHighContrastBackdropSeam: false,
        hasMouthOrFaceOcclusion: false,
        visualNotes: 'Clean walnut studio framing and sharp lip-sync.',
      }),
      finishReason: 'STOP',
    })

    const okQa = await inspectDraftClipWithGemini({
      gcsVideoUri: 'gs://sceneflow-bucket/drafts/seg1.mp4',
      targetDialogue: 'Welcome back to the studio today.',
      resolution: '720p',
    })
    expect(okQa.passed).toBe(true)
    expect(okQa.upscaleRecommended).toBe(true)
    expect(okQa.visualNotes).toContain('walnut studio')

    // Transport error fails open safely without blocking creator
    mockedVision.mockRejectedValueOnce(new Error('Vertex timeout'))
    const failOpenQa = await inspectDraftClipWithGemini({
      gcsVideoUri: 'gs://sceneflow-bucket/drafts/seg2.mp4',
      targetDialogue: 'Welcome back to the studio today.',
      resolution: '720p',
    })
    expect(failOpenQa.passed).toBe(true)
    expect(failOpenQa.qaSkippedReason).toContain('Vertex timeout')

    expect(
      extractExpectedDialogueFromPrompt('Host speaks warmly: "Stop chasing ten-second gimmicks."')
    ).toBe('Stop chasing ten-second gimmicks.')
  })

  it('wires authenticated Phase 1E QR Enrollment & Phase 2A Draft QA API routes cleanly', () => {
    const qrRoute = readRepoFile('src/app/api/creator/host-enrollment/qr/route.ts')
    expect(qrRoute).toContain('getServerSession')
    expect(qrRoute).toContain('assertProjectAccess')
    expect(qrRoute).toContain('resolveRequestStoryLocale')
    expect(qrRoute).toContain("portalMode: 'host_enrollment'")

    const qaRoute = readRepoFile('src/app/api/segments/[segmentId]/draft-qa/route.ts')
    expect(qaRoute).toContain('getServerSession')
    expect(qaRoute).toContain('inspectDraftClipWithGemini')

    const genAssetRoute = readRepoFile('src/app/api/segments/[segmentId]/generate-asset/route.ts')
    expect(genAssetRoute).toContain('hostPodcastMode')
    expect(genAssetRoute).toContain('enableDraftQa')
    expect(genAssetRoute).toContain('draftQa')
  })
})

describe('Phase 2B — Solo+AI Co-Host Series Preset & Creator Studio UI Wiring', () => {
  it('registers solo_plus_ai_cohost under Podcast & Conversation and injects 4-shot banter grammar', () => {
    expect(isSeriesProductionFormat('solo_plus_ai_cohost')).toBe(true)
    const profile = getSeriesProductionProfile('solo_plus_ai_cohost')
    expect(profile?.category).toBe('podcast_conversation')
    expect(profile?.engine).toBe('podcast')
    expect(profile?.intent).toBe('conversational')

    const mapping = getSeriesFormatMapping('solo_plus_ai_cohost')
    expect(mapping.nonFiction).toBe(true)
    expect(mapping.mappingInstruction).toContain(SOLO_PLUS_AI_COHOST_GRAMMAR_BLOCK)
    expect(mapping.mappingInstruction).toContain('<= 17 spoken words')
    expect(mapping.mappingInstruction).toContain('<= 18 words total')
    expect(mapping.mappingInstruction).toContain('contrasting vocal register')
  })

  it('wires HostEnrollmentQrModal into StudioHostPresenterModal and DraftClipQaBadge into BeatVideoGallery', () => {
    const qrModalSrc = readRepoFile('src/components/vision/scene-production/HostEnrollmentQrModal.tsx')
    expect(qrModalSrc).toContain("fetch('/api/creator/host-enrollment/qr'")
    expect(qrModalSrc).toContain('QRCode.toDataURL')
    expect(qrModalSrc).toContain('Groom Once')

    const hostModalSrc = readRepoFile('src/components/vision/scene-production/StudioHostPresenterModal.tsx')
    expect(hostModalSrc).toContain('HostEnrollmentQrModal')
    expect(hostModalSrc).toContain('QR Host Scan')

    const qaBadgeSrc = readRepoFile('src/components/vision/scene-production/DraftClipQaBadge.tsx')
    expect(qaBadgeSrc).toContain('/draft-qa')
    expect(qaBadgeSrc).toContain('Check 720p QA')
    expect(qaBadgeSrc).toContain('QA Verified')
    expect(qaBadgeSrc).toContain('Retry 720p')

    const gallerySrc = readRepoFile('src/components/vision/scene-production/BeatVideoGallery.tsx')
    expect(gallerySrc).toContain('DraftClipQaBadge')
  })
})
