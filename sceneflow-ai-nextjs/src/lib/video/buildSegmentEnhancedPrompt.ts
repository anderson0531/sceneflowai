/**
 * Assembles the full text prompt sent to Vertex/Omni for segment video generation.
 * Shared by generateSegmentVideoCore and preview-api-prompt.
 */

import { buildOmniVideoReferencePrompt } from '@/lib/gemini/buildOmniVideoReferencePrompt'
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
  neutralizeFtvGuidePrompt,
  normalizeVeoSuspiciousPunctuation,
} from '@/lib/vision/ftvPromptNormalize'
import type { VideoGenerationMethod } from '@/lib/vision/intelligentMethodSelection'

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

export function buildSegmentEnhancedPrompt(
  input: BuildSegmentEnhancedPromptInput
): BuildSegmentEnhancedPromptResult {
  const {
    prompt,
    guidePrompt,
    method,
    referenceImages,
    segmentIndex = 0,
    hasEndFrame = false,
    audioContext,
  } = input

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
    method === 'FTV' || method === 'I2V'
      ? compileFtvTransitionPrompt(prompt, { hasEndFrame: method === 'FTV' ? hasEndFrame : false })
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
    })
  } else if (effectiveGuidePrompt?.trim()) {
    const gpRaw = effectiveGuidePrompt.trim()
    const gp = method === 'FTV' ? neutralizeFtvGuidePrompt(gpRaw) : gpRaw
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
      atmosphericGuidance.push(`Emotional atmosphere: ${audioContext.emotionalTone}`)
    }
    if (audioContext?.suggestedAtmosphere) {
      atmosphericGuidance.push(`Visual mood: ${audioContext.suggestedAtmosphere}`)
    }
    if (audioContext?.hasNarration && audioContext.narrationText) {
      atmosphericGuidance.push(
        `Scene accompanies narration about: ${audioContext.narrationText.slice(0, 100)}...`
      )
    }
    if (audioContext?.dialogueBeat) {
      atmosphericGuidance.push(`Dialogue moment: ${audioContext.dialogueBeat}`)
    }

    // Collect measured 0-slot Acoustic Voice DNA cues from audioContext and/or character refs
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
    if (voiceCues.length > 0) {
      atmosphericGuidance.push(`Character vocal delivery: ${voiceCues.join(' | ')}`)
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
      /\b(?:speaks naturally|speaks with natural lip sync|speaks,\s*"|The only spoken line is:|Deliver with natural lip sync)\b/i.test(
        enhancedPrompt
      ))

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
