import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  analyzeBeatEmotion,
  analyzeNarrationTextEmotion,
  buildBlueprintNarrationPromptParts,
} from '@/lib/blueprint/blueprintEmotionalDirection'
import { getChapterMusicProfile } from '@/lib/blueprint/chapterBackgroundMusic'
import { computeDynamicMusicLevels } from '@/lib/blueprint/chapterMusicPlayer'
import { buildGeminiTtsPrompt, GEMINI_TTS_MAX_PROMPT_BYTES } from '@/lib/tts/geminiTtsPrompt'
import {
  BLUEPRINT_NARRATION_STYLE_VERSION,
  hashNarrationAudio,
} from '@/lib/blueprint/narrationAudioCache'

const root = process.cwd()
const readSource = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8')

describe('Blueprint scene-emotion analysis & dramatic narration direction', () => {
  const treatment = {
    title: 'The Faraday Protocol',
    genre: 'Sci-Fi Thriller',
    tone: 'High-stakes, urgent, cinematic',
  }

  it('classifies climax, action, suspense, heartbreak, triumph, and intimate beats accurately', () => {
    const climax = analyzeBeatEmotion(
      {
        title: 'Final Stand at Substation Nine',
        synopsis:
          'At zero hour, the reactor reaches critical mass as Nadia faces the ultimate showdown on the brink of total meltdown.',
        impact: 'Everything hangs on the line in an all-or-nothing detonation.',
      },
      12,
      15,
      treatment
    )
    expect(climax.emotion).toBe('climax')
    expect(climax.intensity).toBeGreaterThanOrEqual(0.95)
    expect(climax.sceneDirection).toMatch(/STORYTELLING EMPHASIS \(HIGH STAKES\)/i)
    expect(climax.deliveryCues).toContain('emphatic')

    const action = analyzeBeatEmotion(
      {
        title: 'Tunnel Pursuit',
        synopsis:
          'Sirens wail as Nadia sprints through collapsing floodgates, dodging gunfire in a frantic high-speed escape.',
        impact: 'A relentless chase through lethal arcs.',
      },
      4,
      15,
      treatment
    )
    expect(action.emotion).toBe('action')
    expect(action.intensity).toBeGreaterThanOrEqual(0.85)
    expect(action.sceneDirection).toMatch(/STORYTELLING EMPHASIS \(MOMENTUM\)/i)
    expect(action.deliveryCues).toContain('engaging')
    expect(action.deliveryCues).not.toContain('breathless')

    const suspense = analyzeBeatEmotion(
      {
        title: 'The Hidden Load',
        synopsis:
          'At midnight in the subterranean vault, an encrypted anomaly ticks down silently behind covert surveillance.',
        eraOrAge: 'T-Minus 40 Min',
      },
      1,
      15,
      treatment
    )
    expect(suspense.emotion).toBe('suspense')
    expect(suspense.sceneDirection).toMatch(/STORYTELLING EMPHASIS \(TENSION\)/i)

    const intimate = analyzeBeatEmotion(
      {
        title: 'A Quiet Promise',
        synopsis:
          'In the soft morning light at home, she whispers a tender childhood memory and holds her sister hand in hand.',
      },
      2,
      15,
      { genre: 'Family Drama', tone: 'Warm and heartfelt' }
    )
    expect(intimate.emotion).toBe('intimate')
    expect(intimate.intensity).toBeLessThan(0.45)

    const triumph = analyzeBeatEmotion(
      {
        title: 'Dawn Over the City',
        synopsis:
          'Against all odds, power is restored as sunrise breaks across the skyline and the reunited city lights up in victory.',
      },
      14,
      15,
      treatment
    )
    expect(triumph.emotion).toBe('triumph')
    expect(triumph.sceneDirection).toMatch(/STORYTELLING EMPHASIS \(RESOLUTION & LIFT\)/i)
  })

  it('elevates late Act III beats toward climax dynamics along the narrative arc', () => {
    const earlyBeat = analyzeBeatEmotion(
      { title: 'The Briefing', synopsis: 'The team reviews the grid schematics.' },
      0,
      12,
      treatment
    )
    const lateAct3Beat = analyzeBeatEmotion(
      { title: 'The Final Override', synopsis: 'Nadia reaches the core console as sirens rise.' },
      10,
      12,
      treatment
    )

    expect(lateAct3Beat.intensity).toBeGreaterThan(earlyBeat.intensity)
    expect(lateAct3Beat.musicDynamics.volumeMultiplier).toBeGreaterThan(
      earlyBeat.musicDynamics.volumeMultiplier
    )
  })

  it('produces professional storytelling emphasis Gemini-TTS narration prompts without cinematic theatrics', () => {
    const parts = buildBlueprintNarrationPromptParts({
      text: 'Sirens erupt as the vault doors slam shut and the high-speed escape begins!',
      beatContext: {
        title: 'Vault Breakout',
        synopsis: 'Sirens erupt as the vault doors slam shut and the high-speed escape begins!',
        index: 5,
        totalBeats: 10,
        genre: 'Action Thriller',
        tone: 'Focused, urgent, cinematic',
      },
    })

    const prompt = buildGeminiTtsPrompt({
      audioType: 'narration',
      voicePrompt: parts.directorNotes,
      sceneDirection: parts.sceneDirection,
      deliveryCues: parts.deliveryCues,
      promptLevel: 0,
    })

    expect(prompt).toContain('professional, engaging storytelling')
    expect(prompt).toContain('Storytelling emphasis direction')
    expect(prompt).toContain('STORYTELLING EMPHASIS (MOMENTUM)')
    expect(prompt).toContain('Storytelling delivery focus')
    expect(prompt).toContain('Speak only the words in the text field')
    // Ensure cinematic/theatrical movie-trailer cues are removed from narration voice direction
    expect(prompt).not.toMatch(/\b(cinematic|theatrical|booming|breathless|ominous)\b/i)
    expect(new TextEncoder().encode(prompt).length).toBeLessThanOrEqual(GEMINI_TTS_MAX_PROMPT_BYTES)
  })

  it('analyzes freeform synopsis/section narration text for emotional direction', () => {
    const profile = analyzeNarrationTextEmotion(
      'After a devastating betrayal, a lone courier races through gunfire to stop a catastrophic meltdown before dawn.',
      { genre: 'Action Thriller', section: 'story' }
    )
    expect(['climax', 'action']).toContain(profile.emotion)
    expect(profile.sceneDirection).toContain('Action Thriller')
  })
})

describe('Dynamic background music swells for climax and action scenes', () => {
  const thrillerProfile = getChapterMusicProfile('thriller_scifi')

  it('raises MP3 volume, synth gain, filter brightness, shimmer, and rhythmic pulse for climax and action vs intimate scenes', () => {
    const intimate = analyzeBeatEmotion(
      {
        title: 'Quiet Memory',
        synopsis: 'A gentle, quiet reflection at home in warm morning stillness.',
      },
      1,
      10,
      { genre: 'Family Memoir', tone: 'Tender' }
    )
    const action = analyzeBeatEmotion(
      {
        title: 'Rooftop Chase',
        synopsis: 'A frantic high-speed pursuit and firefight across collapsing steel beams.',
      },
      5,
      10,
      { genre: 'Action Thriller' }
    )
    const climax = analyzeBeatEmotion(
      {
        title: 'The Final Showdown',
        synopsis:
          'At the breaking point, the ultimate confrontation erupts in a catastrophic meltdown.',
      },
      8,
      10,
      { genre: 'Sci-Fi Thriller' }
    )

    const quietLevels = computeDynamicMusicLevels(thrillerProfile, intimate.musicDynamics, 0.5)
    const actionLevels = computeDynamicMusicLevels(thrillerProfile, action.musicDynamics, 0.5)
    const climaxLevels = computeDynamicMusicLevels(thrillerProfile, climax.musicDynamics, 0.8)

    // Music clearly rises for action and peaks highest for climax
    expect(actionLevels.mp3Volume).toBeGreaterThan(quietLevels.mp3Volume * 1.8)
    expect(climaxLevels.mp3Volume).toBeGreaterThan(actionLevels.mp3Volume)
    expect(climaxLevels.mp3Volume).toBeLessThanOrEqual(0.46) // stays intelligible under voice

    expect(actionLevels.synthGain).toBeGreaterThan(quietLevels.synthGain * 1.8)
    expect(climaxLevels.synthGain).toBeGreaterThanOrEqual(actionLevels.synthGain)

    // Filter opens dramatically for action/climax while staying soft/warm for intimate
    expect(actionLevels.filterCutoffHz).toBeGreaterThan(quietLevels.filterCutoffHz * 2)
    expect(climaxLevels.filterCutoffHz).toBeGreaterThan(actionLevels.filterCutoffHz)

    // Driving pulse & orchestral shimmer engage strongly on action/climax, silent on intimate
    expect(quietLevels.pulseGain).toBe(0)
    expect(actionLevels.pulseGain).toBeGreaterThan(0.2)
    expect(climaxLevels.pulseGain).toBeGreaterThan(actionLevels.pulseGain)
    expect(climaxLevels.shimmerGain).toBeGreaterThan(quietLevels.shimmerGain * 4)

    // Harmony moves faster during climax/action than intimate scenes
    expect(climaxLevels.chordStepMs).toBeLessThan(quietLevels.chordStepMs)
  })

  it('builds a smooth crescendo as a climax chapter progresses toward its emotional crest', () => {
    const climax = analyzeBeatEmotion(
      {
        title: 'Zero Hour Meltdown',
        synopsis: 'The final stand reaches critical mass as everything shatters.',
      },
      9,
      12,
      { genre: 'Sci-Fi Thriller' }
    )

    const startLevels = computeDynamicMusicLevels(thrillerProfile, climax.musicDynamics, 0)
    const peakLevels = computeDynamicMusicLevels(thrillerProfile, climax.musicDynamics, 0.8)

    expect(peakLevels.mp3Volume).toBeGreaterThan(startLevels.mp3Volume)
    expect(peakLevels.filterCutoffHz).toBeGreaterThan(startLevels.filterCutoffHz)
    expect(peakLevels.shimmerGain).toBeGreaterThan(startLevels.shimmerGain)
  })
})

describe('Narration cache busting & full Studio/Share wiring', () => {
  it('separates cached narration clips by sceneDirection and style version', () => {
    const base = {
      text: 'The city lights flicker and die.',
      voiceId: 'gemini-Algenib',
      languageCode: 'en-US',
      model: 'gemini-2.5-flash-tts',
    }
    const quietHash = hashNarrationAudio({ ...base, sceneDirection: 'INTIMATE SCENE' })
    const climaxHash = hashNarrationAudio({ ...base, sceneDirection: 'CLIMAX SCENE' })
    const legacyStyleHash = hashNarrationAudio({ ...base, styleVersion: 'v2-dramatic' })

    expect(BLUEPRINT_NARRATION_STYLE_VERSION).toBe('v3-storytelling')
    expect(quietHash).not.toBe(climaxHash)
    expect(hashNarrationAudio(base)).not.toBe(legacyStyleHash)
  })

  it('wires scene emotional direction and dynamic music across Storyboard Player, Share Viewer, TTS route, and Share generator', () => {
    const playerSrc = readSource('src/components/blueprint/BlueprintStoryboardPlayer.tsx')
    const reviewSrc = readSource('src/components/blueprint/BlueprintReviewSection.tsx')
    const ttsRouteSrc = readSource('src/app/api/tts/blueprint/route.ts')
    const shareGenSrc = readSource('src/lib/blueprint/generateShareSectionAudio.ts')

    expect(playerSrc).toContain('analyzeBeatEmotion')
    expect(playerSrc).toContain('buildBlueprintNarrationPromptParts')
    expect(playerSrc).toContain('setSceneDynamics')
    expect(playerSrc).toContain('setChapterProgress')

    expect(reviewSrc).toContain('analyzeBeatEmotion')
    expect(reviewSrc).toContain('setSceneDynamics')
    expect(reviewSrc).toContain('setChapterProgress')

    expect(ttsRouteSrc).toContain('buildBlueprintNarrationPromptParts')
    expect(ttsRouteSrc).toContain('sceneDirection: directionParts.sceneDirection')
    expect(ttsRouteSrc).toContain('deliveryCues: directionParts.deliveryCues')

    expect(shareGenSrc).toContain('buildBlueprintNarrationPromptParts')
    expect(shareGenSrc).toContain('sceneDirection: beatDirection.sceneDirection')
  })
})
