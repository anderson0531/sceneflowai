/**
 * Assembles the full text prompt sent to Vertex/Omni for segment video generation.
 * Shared by generateSegmentVideoCore and preview-api-prompt.
 */

import { buildOmniVideoReferencePrompt } from '@/lib/gemini/buildOmniVideoReferencePrompt'
import { buildWideShotVideoStabilityClause } from '@/lib/imagen/proportionalScaleLock'
import {
  bindingsFromReferenceRecords,
  rewriteVisualNamesToTokens,
} from '@/lib/vision/referenceImageBinding'
import { neutralizeReferenceConflictPrompt } from '@/lib/gemini/neutralizeReferenceConflictPrompt'
import {
  cleanOmniRefScenePrompt,
  sanitizeOmniRefGuide,
} from '@/lib/gemini/cleanOmniRefPrompt'
import { veoRefsToPrioritized } from '@/lib/video/normalizeReferenceImages'
import { appendFtvTransitionStabilityTokens } from '@/lib/vision/ftvTransitionStability'
import {
  FTV_MINIMAL_NATIVE_AUDIO_HINT,
  compileFtvTransitionPrompt,
  compileMinimalPresenterI2VPrompt,
  neutralizeFtvGuidePrompt,
  normalizeVeoSuspiciousPunctuation,
  stripI2VUnseenObjectClutter,
  type I2VPromptMode,
} from '@/lib/vision/ftvPromptNormalize'
import type { VideoGenerationMethod } from '@/lib/vision/intelligentMethodSelection'

export type { I2VPromptMode }

export type SegmentReferenceImage = {
  url: string
  type: 'style' | 'character'
  name?: string
  role?: string
  refRole?: string
  characterName?: string
  propName?: string
  locationName?: string
  promptToken?: string
  subjectOrdinal?: number
  wardrobeDescription?: string
  identityTraits?: string
  /** Optional measured vocal matching cue from client/character Acoustic Voice DNA */
  veoVoiceCue?: string
}

export interface BuildSegmentEnhancedPromptInput {
  prompt: string
  guidePrompt?: string
  method: VideoGenerationMethod
  referenceImages?: SegmentReferenceImage[]
  segmentIndex?: number
  /** True when both startFrame and a distinct endFrame are supplied for FTV interpolation */
  hasEndFrame?: boolean
  /**
   * True when an approved Stage 1 Start Still is attached as the opening frame (0s)
   * alongside `REF` character identity portraits (Option A two-stage wide-shot lock).
   */
  hasOpeningFrame?: boolean
  /**
   * Controls Start-Frame-Only `I2V` prompt verbosity:
   * - `'presenter_lock'`: Minimal Presenter Lock (strips unseen objects/props/mood/narration nouns,
   *   locks static camera & Start Frame objects, keeps exact dialogue + Acoustic Voice DNA).
   * - `'directed'` (default): Full Directed Action (keeps directed blocking & dialogue beats while
   *   neutralizing leaked `[Scene Direction]`/prop blocks and preserving Acoustic Voice DNA).
   */
  i2vPromptMode?: I2VPromptMode
  /**
   * Enables Podcast Host Cloning prompt rules calibrated from the Flow Avatar benchmark:
   * - Upgrades flat/monotone emotional tones (`calm`, `serious`, `neutral`) to natural conversational inflection (T3/T4/T5)
   * - Explicitly binds attached Studio Location and Wardrobe references in prompt copy (T8/T12)
   * - Enforces clean dry close-mic vocal audio without score or room echo (T1-T13)
   */
  hostPodcastMode?: boolean
  /** Adds centered framing guidance so 16:9 masters smart-crop cleanly to 9:16 vertical Shorts (T4). */
  shortsSafeZone?: boolean
  audioContext?: {
    hasNarration?: boolean
    narrationText?: string
    emotionalTone?: string
    dialogueBeat?: string
    suggestedAtmosphere?: string
    /** Measured vocal matching cues for on-camera speaking characters (0-slot Veo voice match) */
    speakerVoiceCues?: Array<{ characterName: string; cue: string }>
  }
}

export interface BuildSegmentEnhancedPromptResult {
  enhancedPrompt: string
  /** Plain T2V prompt without reference preamble — used when REF is downgraded after policy blocks */
  referenceFallbackPrompt?: string
}

const FLAT_MONOTONE_TONE_UPGRADES: Record<string, string> = {
  calm: 'warm, calm conversational cadence with natural vocal inflection and micro-pauses',
  serious: 'serious yet engaging conversational authority with natural vocal emphasis',
  grounded: 'grounded, warm conversational authority with natural vocal rhythm',
  neutral: 'natural, engaging conversational podcast cadence with subtle vocal warmth',
  informative: 'clear, engaging conversational cadence with crisp emphasis on key points',
  flat: 'relaxed conversational cadence with natural vocal inflection',
  'matter-of-fact': 'crisp, engaging conversational delivery with natural inflection',
}

/**
 * Prevents flat single-word tone cues (`calm`, `serious`, `neutral`) from pushing
 * cloned host delivery into monotone (T3 vs. T4/T5 benchmark).
 */
export function upgradeFlatPresenterTone(tone: string): string {
  const trimmed = tone.trim()
  if (!trimmed) return trimmed
  const exact = FLAT_MONOTONE_TONE_UPGRADES[trimmed.toLowerCase()]
  if (exact) return exact
  return trimmed
}

/**
 * Expands lightweight creator acting tags (`[chuckle]`, `[pause]`, `[lean in]`, `[energetic]`)
 * into directable visual+vocal performance instructions (T4/T5 benchmark).
 */
export function expandInlineHostActingCues(text: string): string {
  if (!text) return text
  return text
    .replace(/\[(?:wry\s+)?chuckle\]/gi, 'with a brief, natural wry chuckle and slight head tilt')
    .replace(/\[(?:beat\s+)?pause\]/gi, 'pausing briefly for emphasis')
    .replace(/\[lean\s+in\]/gi, 'leaning slightly forward toward the lens')
    .replace(/\[energetic\]/gi, 'with upbeat, punchy creator energy')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

const GESTURE_DIALOGUE_SYNC_TRIGGER_RE =
  /\b(?:count(?:s|ing)?\s+(?:(?:one|two|three|four|five|\d+)\s+)?(?:points?|rules?|steps?|items?|reasons?)|count(?:s|ing)?\s+(?:two|three|four|five|\d+)|(?:naturally\s+)?on\s+(?:his|her|their\s+)?fingers|hold(?:s|ing)\s+up\s+(?:one|two|three|four|five|\d+)\s+fingers?|gestur(?:es?|ing)\s+(?:two|three|four|five|\d+)\s+points?|taps?\s+the\s+desk\s+on\s+each)\b/i

const ALREADY_HAS_GESTURE_SYNC_RE = /\bsync\b[^.]{0,60}\b(?:dialogue|spoken|words?)\b/i

/**
 * T13 Take 2 benchmark rule: when countable hand/finger gestures appear alongside spoken
 * dialogue, explicitly bind gesture timing to the dialogue so finger counts don't run ahead.
 */
export function injectGestureDialogueSyncDirective(
  promptText: string,
  hasSpokenDialogue: boolean
): string {
  if (!promptText || !hasSpokenDialogue) return promptText
  if (!GESTURE_DIALOGUE_SYNC_TRIGGER_RE.test(promptText)) return promptText
  if (ALREADY_HAS_GESTURE_SYNC_RE.test(promptText)) return promptText
  return `${promptText.trim()} (sync the hand gestures and finger counts directly with the spoken dialogue)`
}

/**
 * T8/T12 benchmark rule: explicitly bind attached Studio Location and Wardrobe references
 * inside the prompt text so the video model honors both alongside the host identity.
 */
export function buildHostTripleStackBindingClause(
  referenceImages?: SegmentReferenceImage[]
): string | null {
  if (!Array.isArray(referenceImages) || referenceImages.length === 0) return null
  const hasLocationRef = referenceImages.some((r) => {
    const combined = `${r.role || ''} ${r.refRole || ''} ${r.name || ''} ${r.locationName || ''}`.toLowerCase()
    return Boolean(r.locationName?.trim()) || /\b(?:location|studio|environment|setting|backdrop)\b/.test(combined)
  })
  const hasWardrobeRef = referenceImages.some((r) => {
    const combined = `${r.role || ''} ${r.refRole || ''} ${r.name || ''} ${r.wardrobeDescription || ''}`.toLowerCase()
    return Boolean(r.wardrobeDescription?.trim()) || /\b(?:wardrobe|outfit|clothing|attire)\b/.test(combined)
  })

  const parts: string[] = []
  if (hasLocationRef) {
    parts.push(
      'seated inside the exact studio environment from the location reference, matching room color temperature and warm practical rim lighting'
    )
  }
  if (hasWardrobeRef) {
    parts.push('wearing the exact outfit from the wardrobe reference')
  }
  return parts.length > 0 ? parts.join(', ') : null
}

function collectSpeakerVoiceCues(
  audioContext?: BuildSegmentEnhancedPromptInput['audioContext'],
  referenceImages?: SegmentReferenceImage[]
): string[] {
  const voiceCues: string[] = []
  const seenVoiceKeys = new Set<string>()
  for (const item of audioContext?.speakerVoiceCues || []) {
    const cue = item.cue?.trim()
    const name = item.characterName?.trim()
    if (cue && name && !seenVoiceKeys.has(name.toLowerCase())) {
      seenVoiceKeys.add(name.toLowerCase())
      voiceCues.push(`${name}: ${cue}`)
    }
  }
  for (const ref of referenceImages || []) {
    const cue = ref.veoVoiceCue?.trim()
    const name = (ref.characterName || ref.name || '').trim()
    if (cue && name && !seenVoiceKeys.has(name.toLowerCase())) {
      seenVoiceKeys.add(name.toLowerCase())
      voiceCues.push(`${name}: ${cue}`)
    }
  }
  return voiceCues
}

export function buildSegmentEnhancedPrompt(
  input: BuildSegmentEnhancedPromptInput
): BuildSegmentEnhancedPromptResult {
  const {
    prompt: rawPrompt,
    guidePrompt,
    method,
    referenceImages,
    segmentIndex = 0,
    hasEndFrame = false,
    hasOpeningFrame = false,
    i2vPromptMode = 'directed',
    hostPodcastMode = false,
    shortsSafeZone = false,
    audioContext,
  } = input

  const prompt = expandInlineHostActingCues(rawPrompt)

  // Fast path: Minimal Presenter Lock for Start-Frame-Only `I2V` (podcast hosts / dialogue close-ups).
  // Strips unseen objects, props, set blocking, Visual mood, and narration nouns while keeping
  // exact spoken dialogue + Acoustic Voice DNA (`speakerVoiceCues` / `veoVoiceCue`) intact.
  if (method === 'I2V' && i2vPromptMode === 'presenter_lock') {
    let presenterPrompt = compileMinimalPresenterI2VPrompt(prompt, { guidePrompt })
    const isSilentPresenter =
      /\b(?:no spoken dialogue|mouths remain closed|silent visual action)\b/i.test(presenterPrompt)
    presenterPrompt = injectGestureDialogueSyncDirective(presenterPrompt, !isSilentPresenter)
    if (shortsSafeZone) {
      presenterPrompt +=
        ' Keep head and shoulders cleanly centered with generous horizontal margins for crisp vertical 9:16 crop.'
    }
    if (!isSilentPresenter) {
      presenterPrompt += hostPodcastMode
        ? `\n\nClean dry close-mic studio vocal audio only, no room echo. ${FTV_MINIMAL_NATIVE_AUDIO_HINT} Do not generate music or score.`
        : `\n\n${FTV_MINIMAL_NATIVE_AUDIO_HINT} Do not generate music or score.`
    }

    const presenterAudioLines: string[] = []
    if (audioContext?.emotionalTone?.trim()) {
      const resolvedTone = hostPodcastMode
        ? upgradeFlatPresenterTone(audioContext.emotionalTone)
        : audioContext.emotionalTone.trim()
      presenterAudioLines.push(`Emotional atmosphere: ${resolvedTone}`)
    }
    const voiceCues = collectSpeakerVoiceCues(audioContext, referenceImages)
    if (voiceCues.length > 0) {
      presenterAudioLines.push(`Character vocal delivery: ${voiceCues.join(' | ')}`)
    }
    if (presenterAudioLines.length > 0) {
      presenterPrompt += `\n\n[Audio-Visual Sync Context]\n${presenterAudioLines.join('\n')}`
    }

    return {
      enhancedPrompt: normalizeVeoSuspiciousPunctuation(presenterPrompt),
    }
  }

  const promptAlreadyCarriesCompiledDialogue =
    /\b(?:speaks naturally|speaks with natural lip sync|Voiceover narration|The only spoken line is|No spoken dialogue|Mouths remain closed; no spoken dialogue)\b/i.test(
      prompt || ''
    )
  const effectiveGuidePrompt = promptAlreadyCarriesCompiledDialogue ? undefined : guidePrompt

  let referenceFallbackPrompt: string | undefined

  if (method === 'REF' && referenceImages && referenceImages.length > 0) {
    const neutralScenePrompt = neutralizeReferenceConflictPrompt(
      cleanOmniRefScenePrompt(prompt)
    )
    const refGuidePrompt = sanitizeOmniRefGuide(effectiveGuidePrompt)
    referenceFallbackPrompt = buildOmniVideoReferencePrompt({
      scenePrompt: neutralScenePrompt,
      refs: [],
      guidePrompt: refGuidePrompt,
    })
  }

  let enhancedPrompt =
    method === 'FTV'
      ? compileFtvTransitionPrompt(prompt, { hasEndFrame })
      : method === 'I2V'
        ? stripI2VUnseenObjectClutter(compileFtvTransitionPrompt(prompt, { hasEndFrame: false }))
        : prompt
  if (method === 'FTV' && !enhancedPrompt.trim()) {
    enhancedPrompt = 'Natural motion and expression between the two keyframes.'
  }

  if (method === 'REF' && referenceImages && referenceImages.length > 0) {
    const prioritized = veoRefsToPrioritized(referenceImages)
    const tokenizedPrompt = rewriteVisualNamesToTokens(
      prompt,
      bindingsFromReferenceRecords(prioritized)
    )
    const neutralScenePrompt = neutralizeReferenceConflictPrompt(
      cleanOmniRefScenePrompt(tokenizedPrompt)
    )
    const refGuidePrompt = sanitizeOmniRefGuide(effectiveGuidePrompt)
    enhancedPrompt = buildOmniVideoReferencePrompt({
      scenePrompt: neutralScenePrompt,
      refs: prioritized,
      guidePrompt: refGuidePrompt,
      hasOpeningFrame,
    })
    if (hasOpeningFrame && !/wide-shot stability:/i.test(enhancedPrompt)) {
      const stabilityClause = buildWideShotVideoStabilityClause({
        shotType: 'wide shot',
        actionText: prompt,
        hasCharacters: true,
      })
      if (stabilityClause) {
        enhancedPrompt = `${enhancedPrompt}\n\n${stabilityClause}`
      }
    }
  } else if (effectiveGuidePrompt?.trim()) {
    const gpRaw = effectiveGuidePrompt.trim()
    // Neutralize `[Scene Direction]`, `Location:`, `Props:`, and static identity copy for
    // both FTV and Start-Frame I2V so unseen objects in guidePrompt never hallucinate into frame.
    const gp = method === 'FTV' || method === 'I2V' ? neutralizeFtvGuidePrompt(gpRaw) : gpRaw
    if (gp) {
      enhancedPrompt = enhancedPrompt.trim() ? `${enhancedPrompt.trim()}\n\n${gp}` : gp
      if (method === 'FTV') {
        enhancedPrompt += `\n\n${FTV_MINIMAL_NATIVE_AUDIO_HINT}`
      } else {
        // Score is generated separately and mixed under the clip, so it is
        // excluded here: native music would restart at every beat cut and
        // could not be balanced against the dialogue laid over it.
        enhancedPrompt +=
          '\n\nInclude native synchronized audio (dialogue and ambience) matching the descriptions above unless the scene should be silent. Do not generate music or score.'
      }
    }
  }

  if (method !== 'FTV') {
    const atmosphericGuidance: string[] = []
    if (audioContext?.emotionalTone) {
      const resolvedTone = hostPodcastMode
        ? upgradeFlatPresenterTone(audioContext.emotionalTone)
        : audioContext.emotionalTone
      atmosphericGuidance.push(`Emotional atmosphere: ${resolvedTone}`)
    }
    // For Start-Frame I2V, the Start Frame already defines visual mood/environment and
    // raw narration prose often names concrete objects not present in Frame 0.
    if (method !== 'I2V') {
      if (audioContext?.suggestedAtmosphere) {
        atmosphericGuidance.push(`Visual mood: ${audioContext.suggestedAtmosphere}`)
      }
      if (audioContext?.hasNarration && audioContext.narrationText) {
        atmosphericGuidance.push(
          `Scene accompanies narration about: ${audioContext.narrationText.slice(0, 100)}...`
        )
      }
    }
    if (audioContext?.dialogueBeat) {
      atmosphericGuidance.push(`Dialogue moment: ${audioContext.dialogueBeat}`)
    }

    // Collect measured 0-slot Acoustic Voice DNA cues from audioContext and/or character refs
    const voiceCues = collectSpeakerVoiceCues(audioContext, referenceImages)
    if (voiceCues.length > 0) {
      atmosphericGuidance.push(`Character vocal delivery: ${voiceCues.join(' | ')}`)
    }

    if (hostPodcastMode) {
      const tripleStackClause = buildHostTripleStackBindingClause(referenceImages)
      if (tripleStackClause) {
        atmosphericGuidance.push(`Studio & wardrobe continuity: ${tripleStackClause}.`)
      }
      if (shortsSafeZone) {
        atmosphericGuidance.push(
          'Framing safe zone: Keep host centered with generous horizontal margins for vertical 9:16 crop.'
        )
      }
      atmosphericGuidance.push(
        'Studio audio mix: Clean dry close-mic broadcast vocal audio only, no background music, no room echo.'
      )
    }

    if (atmosphericGuidance.length > 0) {
      const atmosphericText = `[Audio-Visual Sync Context]\n${atmosphericGuidance.join('\n')}`
      enhancedPrompt = `${enhancedPrompt}\n\n${atmosphericText}`
    }
  }

  const promptDeclaresSilent =
    /\b(?:no spoken dialogue|mouths remain closed|silent visual action)\b/i.test(enhancedPrompt)
  const promptCarriesSpokenDialogue =
    !promptDeclaresSilent &&
    (Boolean(effectiveGuidePrompt?.trim()) ||
      /\b(?:speaks naturally|speaks with natural lip sync|speaks,\s*"|speaking into the lens|speaks in a|The only spoken line is:|Deliver with natural lip sync)\b/i.test(
        enhancedPrompt
      ) ||
      /"[^"]{4,}"/.test(prompt))

  enhancedPrompt = injectGestureDialogueSyncDirective(enhancedPrompt, promptCarriesSpokenDialogue)

  enhancedPrompt = appendFtvTransitionStabilityTokens(
    method === 'FTV' || method === 'I2V'
      ? normalizeVeoSuspiciousPunctuation(enhancedPrompt)
      : enhancedPrompt,
    method,
    segmentIndex,
    {
      hasEndFrame,
      hasDialogue: promptDeclaresSilent ? false : promptCarriesSpokenDialogue ? true : undefined,
    }
  )

  return { enhancedPrompt, referenceFallbackPrompt }
}
