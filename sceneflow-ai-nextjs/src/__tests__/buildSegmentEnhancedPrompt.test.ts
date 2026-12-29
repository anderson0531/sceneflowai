import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildSegmentEnhancedPrompt,
  expandInlineHostActingCues,
  injectGestureDialogueSyncDirective,
  upgradeFlatPresenterTone,
} from '@/lib/video/buildSegmentEnhancedPrompt'
import { buildConsolidatedTakeConfig } from '@/lib/vision/segmentConfigBuilder'
import type { SceneSegment } from '@/components/vision/scene-production/types'
import type { SceneBeat } from '@/lib/script/segmentTypes'

describe('buildSegmentEnhancedPrompt', () => {
  it('returns base prompt for simple T2V', () => {
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt: 'A character walks through a sunlit garden.',
      method: 'T2V',
    })
    expect(enhancedPrompt).toContain('sunlit garden')
  })

  it('appends guide prompt and audio hint for T2V with guide', () => {
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt: 'Slow dolly on Elara in an office.',
      guidePrompt: "ELARA says: 'Hello there.'",
      method: 'T2V',
    })
    expect(enhancedPrompt).toContain('Slow dolly on Elara')
    expect(enhancedPrompt).toContain("ELARA says: 'Hello there.'")
    expect(enhancedPrompt).toContain('native synchronized audio')
  })

  it('asks for dialogue and ambience but leaves the score to the mixer', () => {
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt: 'Slow dolly on Elara in an office.',
      guidePrompt: "ELARA says: 'Hello there.'",
      method: 'T2V',
    })
    expect(enhancedPrompt).toContain('dialogue and ambience')
    expect(enhancedPrompt).toContain('Do not generate music or score')
  })

  it('builds REF multimodal preamble and reference fallback', () => {
    const { enhancedPrompt, referenceFallbackPrompt } = buildSegmentEnhancedPrompt({
      prompt: 'Elara Vance leans forward during an interview.',
      guidePrompt: "ELARA says: 'It was not me.'",
      method: 'REF',
      referenceImages: [
        {
          url: 'https://example.com/id.png',
          type: 'character',
          name: 'Identity reference 1: Elara Vance',
          role: 'identity',
        },
      ],
    })
    expect(enhancedPrompt).toContain('Use the images above.')
    expect(enhancedPrompt).toContain(
      'person [1] (Elara Vance) is the person in the identity image of person [1].'
    )
    expect(enhancedPrompt).toContain('person [1] leans forward')
    expect(enhancedPrompt).toContain("ELARA says: 'It was not me.'")
    expect(enhancedPrompt).not.toContain('keep the subject, wardrobe, and location consistent')
    expect(referenceFallbackPrompt).toBeDefined()
    expect(referenceFallbackPrompt).not.toContain('Use the images above.')
  })

  it('adds audio-visual sync context when provided', () => {
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt: 'Interview scene.',
      method: 'I2V',
      audioContext: {
        emotionalTone: 'tense',
        dialogueBeat: 'accusation denied',
      },
    })
    expect(enhancedPrompt).toContain('[Audio-Visual Sync Context]')
    expect(enhancedPrompt).toContain('tense')
  })

  it('preserves camera/blocking motion alongside spoken dialogue in FTV mode and appends 2-keyframe interpolation tokens when hasEndFrame is true', () => {
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt:
        'Coverage: Close-Up. Elara turns from the window and sets the folder on the desk. Camera: Slow dolly in. Elara speaks, "Read the last page."',
      method: 'FTV',
      hasEndFrame: true,
    })
    expect(enhancedPrompt).not.toContain('Coverage:')
    expect(enhancedPrompt).toContain('Elara turns from the window and sets the folder on the desk.')
    expect(enhancedPrompt).toContain('Camera: Slow dolly in.')
    expect(enhancedPrompt).toContain('Elara speaks, "Read the last page."')
    expect(enhancedPrompt).toContain(
      'Transition smoothly from the start frame composition and pose to the end frame state'
    )
  })

  it('compiles Minimal Presenter Lock I2V by stripping unseen objects/props/mood/narration while preserving dialogue and Acoustic Voice DNA', () => {
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt:
        'Camera pans across the neon studio desk. Key props: glowing tablet, steaming coffee mug, leather notebook. Brian gestures toward the glowing tablet and taps the coffee mug. Brian speaks, "One crisp photo beats a full studio camera rig." Delivery: calm authority.',
      guidePrompt:
        '[Scene Direction]\nLocation: Neon tech loft with holographic monitors.\nProps: smartphone gimbal, ring light.',
      method: 'I2V',
      i2vPromptMode: 'presenter_lock',
      referenceImages: [
        {
          url: 'https://blob.test/brian.jpg',
          type: 'character',
          characterName: 'Brian',
          veoVoiceCue: 'Warm grounded mid-40s American baritone, steady podcast cadence.',
        },
      ],
      audioContext: {
        emotionalTone: 'confident',
        suggestedAtmosphere: 'neon cyberpunk glow with floating holograms',
        hasNarration: true,
        narrationText: 'Talking about cinema drones, tripod sliders, and espresso machines',
        dialogueBeat: 'host picks up a smartphone and points at a monitor',
      },
    })

    // Frame & camera lock active
    expect(enhancedPrompt).toContain('Static locked-off studio camera')
    expect(enhancedPrompt).toContain('do not introduce any new objects or props into the frame')
    // Spoken dialogue preserved verbatim
    expect(enhancedPrompt).toContain('Brian speaks, "One crisp photo beats a full studio camera rig."')
    expect(enhancedPrompt).toContain('Delivery: calm authority')
    // Acoustic Voice DNA 100% preserved
    expect(enhancedPrompt).toContain('[Audio-Visual Sync Context]')
    expect(enhancedPrompt).toContain(
      'Character vocal delivery: Brian: Warm grounded mid-40s American baritone, steady podcast cadence.'
    )
    expect(enhancedPrompt).toContain('Emotional atmosphere: confident')
    // Unseen objects, props, camera pan, Visual mood, narration nouns, and dialogueBeat prose stripped
    expect(enhancedPrompt).not.toContain('glowing tablet')
    expect(enhancedPrompt).not.toContain('coffee mug')
    expect(enhancedPrompt).not.toContain('leather notebook')
    expect(enhancedPrompt).not.toContain('Camera pans')
    expect(enhancedPrompt).not.toContain('holographic monitors')
    expect(enhancedPrompt).not.toContain('smartphone gimbal')
    expect(enhancedPrompt).not.toContain('Visual mood:')
    expect(enhancedPrompt).not.toContain('espresso machines')
    expect(enhancedPrompt).not.toContain('Dialogue moment:')
    expect(enhancedPrompt).toContain('Do not generate music or score')
  })

  it('extracts dialogue from guidePrompt in Minimal Presenter Lock I2V and keeps silent headshots closed-mouth when no dialogue exists', () => {
    const fromGuide = buildSegmentEnhancedPrompt({
      prompt: 'Host sits at desk with floating holographic chart behind him.',
      guidePrompt:
        'BRIAN speaks the following line (warm): "Welcome back to the studio."\n[Scene Direction]\nProps: brass trophy, coffee cup.',
      method: 'I2V',
      i2vPromptMode: 'presenter_lock',
      audioContext: {
        speakerVoiceCues: [
          { characterName: 'Brian', cue: 'Clear conversational American male baritone.' },
        ],
      },
    }).enhancedPrompt

    expect(fromGuide).toContain('BRIAN speaks, "Welcome back to the studio."')
    expect(fromGuide).toContain('Character vocal delivery: Brian: Clear conversational American male baritone.')
    expect(fromGuide).not.toContain('holographic chart')
    expect(fromGuide).not.toContain('brass trophy')

    const silentLock = buildSegmentEnhancedPrompt({
      prompt: 'Host listens quietly while a glowing laptop and silver microphone appear on desk.',
      method: 'I2V',
      i2vPromptMode: 'presenter_lock',
    }).enhancedPrompt

    expect(silentLock).toContain('mouths remain closed with no spoken dialogue')
    expect(silentLock).not.toContain('glowing laptop')
    expect(silentLock).not.toContain('silver microphone')
  })

  it('strips leaked [Scene Direction], Key props, Visual mood, and narration nouns in default Full Directed I2V while keeping directed action and Voice DNA', () => {
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt:
        'Key props: brass lantern, velvet curtain. Background objects: dusty bookshelf. Elena leans forward across the table. Elena speaks, "Look closer."',
      guidePrompt:
        '[Scene Direction]\nLocation: Dim attic filled with antique clocks.\nProps: magnifying glass.',
      method: 'I2V',
      i2vPromptMode: 'directed',
      audioContext: {
        emotionalTone: 'focused',
        suggestedAtmosphere: 'dusty amber attic haze with floating motes',
        hasNarration: true,
        narrationText: 'She remembers the antique pocket watch and copper compass.',
        dialogueBeat: 'quiet reveal',
        speakerVoiceCues: [
          { characterName: 'Elena', cue: 'Measured mezzo-soprano with crisp diction.' },
        ],
      },
    })

    // Directed action, dialogue, emotional tone, dialogue beat, and Voice DNA remain
    expect(enhancedPrompt).toContain('Elena leans forward across the table')
    expect(enhancedPrompt).toContain('Elena speaks, "Look closer."')
    expect(enhancedPrompt).toContain('Emotional atmosphere: focused')
    expect(enhancedPrompt).toContain('Dialogue moment: quiet reveal')
    expect(enhancedPrompt).toContain('Character vocal delivery: Elena: Measured mezzo-soprano with crisp diction.')
    // Unseen static prop inventories, [Scene Direction], Visual mood, and narration nouns stripped
    expect(enhancedPrompt).not.toContain('brass lantern')
    expect(enhancedPrompt).not.toContain('dusty bookshelf')
    expect(enhancedPrompt).not.toContain('antique clocks')
    expect(enhancedPrompt).not.toContain('magnifying glass')
    expect(enhancedPrompt).not.toContain('Visual mood:')
    expect(enhancedPrompt).not.toContain('pocket watch')
  })

  it('auto-defaults i2vPromptMode to presenter_lock for dialogue close-up I2V and respects explicit Creator overrides, with full stack wiring', () => {
    const dialogueBeat: SceneBeat = {
      beatId: 'bt_host_cu',
      sequenceIndex: 0,
      kind: 'dialogue',
      character: 'Brian',
      line: 'Here is why real 2K photography beats cartoon AI thumbnails every single time.',
      actionDescription: 'Brian speaks directly into the studio camera.',
      beatDirection: {
        generatedBy: 'director',
        shotType: 'Close-Up',
        cameraMovement: 'Static',
        castInFrame: ['Brian'],
        clipAction: 'Brian speaks calmly to camera.',
      },
    }
    const baseSegment: SceneSegment = {
      segmentId: 'seg_host_cu',
      beatId: dialogueBeat.beatId,
      sequenceIndex: 0,
      startTime: 0,
      endTime: 15,
      duration: 15,
      status: 'DRAFT',
      shotType: 'Close-Up',
      startFrameUrl: 'https://blob.test/host-2k.jpg',
      references: { startFrameUrl: 'https://blob.test/host-2k.jpg' },
    } as SceneSegment

    const autoCfg = buildConsolidatedTakeConfig({
      segment: baseSegment,
      allSegments: [baseSegment],
      guideContext: { fullScene: { sceneNumber: 1, beats: [dialogueBeat] } },
      generationMode: 'standard',
      sourceMethod: 'auto',
    })
    expect(autoCfg.mode).toBe('I2V')
    expect(autoCfg.i2vPromptMode).toBe('presenter_lock')

    // Explicit Creator toggle back to Full Directed Action is honored
    const overriddenCfg = buildConsolidatedTakeConfig({
      segment: baseSegment,
      allSegments: [baseSegment],
      guideContext: { fullScene: { sceneNumber: 1, beats: [dialogueBeat] } },
      savedConfig: { ...autoCfg, i2vPromptMode: 'directed', approvalStatus: 'user-approved' },
      generationMode: 'standard',
      sourceMethod: 'auto',
    })
    expect(overriddenCfg.i2vPromptMode).toBe('directed')

    // Verify UI toggle + server voice DNA preservation wiring
    const root = process.cwd()
    const dialogSrc = fs.readFileSync(
      path.join(root, 'src/components/vision/scene-production/DirectorDialog.tsx'),
      'utf8'
    )
    const genCoreSrc = fs.readFileSync(
      path.join(root, 'src/lib/video/generateSegmentVideo.ts'),
      'utf8'
    )
    expect(dialogSrc).toContain('i2v-mode-presenter-lock')
    expect(dialogSrc).toContain('i2v-mode-directed')
    expect(dialogSrc).toContain('Minimal Presenter Lock')
    expect(dialogSrc).toContain('Full Directed Action')
    expect(genCoreSrc).toContain('harvestedVoiceCues')
    expect(genCoreSrc).toContain('i2vPromptMode')
  })

  it('applies Podcast Host Cloning prompt rules: anti-monotone tone upgrade, inline acting cues, T13 gesture-dialogue sync, and Triple-Stack studio/wardrobe binding', () => {
    // T3/T4/T5: Flat single-word tones upgrade to engaging conversational cadence; dynamic tones stay intact
    expect(upgradeFlatPresenterTone('calm')).toContain('natural vocal inflection')
    expect(upgradeFlatPresenterTone('serious')).toContain('engaging conversational authority')
    expect(upgradeFlatPresenterTone('confident')).toBe('confident')

    // T5: Inline acting tags expand into directable performance beats
    const acted = expandInlineHostActingCues('Brian smiles [chuckle] and says [pause] hello [energetic].')
    expect(acted).toContain('wry chuckle')
    expect(acted).toContain('pausing briefly for emphasis')
    expect(acted).toContain('upbeat, punchy creator energy')

    // T13 Take 2: Gesture-dialogue sync injected only once when dialogue + countable gesture co-occur
    const synced = injectGestureDialogueSyncDirective(
      'Host counts three points naturally on fingers while speaking: "Keep it honest."',
      true
    )
    expect(synced).toContain('(sync the hand gestures and finger counts directly with the spoken dialogue)')
    // Does not double-inject if already synced
    expect(injectGestureDialogueSyncDirective(synced, true)).toBe(synced)
    // Does not inject on silent shots
    expect(
      injectGestureDialogueSyncDirective('Host counts three points on fingers silently.', false)
    ).not.toContain('sync the hand gestures')

    // Full hostPodcastMode REF integration: Triple-Stack Studio + Wardrobe binding, dry audio, safe zone & gesture sync
    const { enhancedPrompt } = buildSegmentEnhancedPrompt({
      prompt:
        'Brian [lean in] counting three points naturally on fingers while speaking into the lens: "Three rules: lighting, framing, and voice."',
      method: 'REF',
      hostPodcastMode: true,
      shortsSafeZone: true,
      referenceImages: [
        {
          url: 'https://blob.test/brian.jpg',
          type: 'character',
          name: 'Brian',
          role: 'identity',
        },
        {
          url: 'https://blob.test/studio.jpg',
          type: 'style',
          name: 'Dark Walnut Studio',
          locationName: 'Dark Walnut Studio',
          role: 'location',
        },
        {
          url: 'https://blob.test/wardrobe.jpg',
          type: 'style',
          name: 'Navy Blazer Wardrobe',
          wardrobeDescription: 'Navy blazer over black crew tee',
          role: 'wardrobe',
        },
      ],
      audioContext: {
        emotionalTone: 'calm',
      },
    })

    expect(enhancedPrompt).toContain('leaning slightly forward toward the lens')
    expect(enhancedPrompt).toContain('(sync the hand gestures and finger counts directly with the spoken dialogue)')
    expect(enhancedPrompt).toContain('natural vocal inflection')
    expect(enhancedPrompt).toContain('exact studio environment from the location reference')
    expect(enhancedPrompt).toContain('exact outfit from the wardrobe reference')
    expect(enhancedPrompt).toContain('vertical 9:16 crop')
    expect(enhancedPrompt).toContain('Clean dry close-mic broadcast vocal audio only')
  })
})
