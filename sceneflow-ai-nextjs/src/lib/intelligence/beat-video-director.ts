/**
 * Video Director — Gemini rewrite of a beat's video prompt.
 */

import 'server-only'

import { generateText, type TextGenerationOptions } from '@/lib/vertexai/gemini'
import {
  buildVideoDirectorSystemPrompt,
  buildVideoDirectorUserPrompt,
  parseVideoDirectorPrompt,
  type VideoDirectorMode,
  type VideoDirectorTargetMethod,
} from '@/lib/intelligence/beat-video-director-fallback'
import type { GlobalFilmingStyle } from '@/lib/script/filmingStyle'
import type {
  StillDirectorBoundContinuity,
  StillDirectorPreviousBeatContinuity,
} from '@/lib/intelligence/beat-still-director-fallback'

export type {
  VideoDirectorMode,
  VideoDirectorTargetMethod,
} from '@/lib/intelligence/beat-video-director-fallback'

export {
  applyVideoDirectorPromptToProduction,
  applyVideoDirectorPromptToSegment,
  parseVideoDirectorPrompt,
  resolveCurrentVideoPrompt,
} from '@/lib/intelligence/beat-video-director-fallback'

export interface DirectBeatVideoRequest {
  mode: VideoDirectorMode
  targetMethod?: VideoDirectorTargetMethod
  currentPrompt: string
  userDirection?: string
  beatLabel?: string
  actionFraming?: string
  scoreSteer?: string
  sceneHeading?: string
  sceneAction?: string
  previousBeatContinuity?: StillDirectorPreviousBeatContinuity
  nextMoment?: string
  boundContinuity?: StillDirectorBoundContinuity
  filmingStyle?: GlobalFilmingStyle | null
}

export interface DirectBeatVideoResult {
  usedAI: boolean
  videoPrompt: string
  fallbackReason?: string
}

export async function directBeatVideo(
  request: DirectBeatVideoRequest
): Promise<DirectBeatVideoResult> {
  const options: TextGenerationOptions = {
    systemInstruction: buildVideoDirectorSystemPrompt(request.targetMethod ?? 'reference'),
    temperature: 0.4,
    maxOutputTokens: 2048,
    thinkingLevel: 'high',
    timeoutMs: 120_000,
  }

  const result = await generateText(buildVideoDirectorUserPrompt(request), options)
  const videoPrompt = parseVideoDirectorPrompt(result.text)
  if (!videoPrompt) {
    return {
      usedAI: true,
      videoPrompt: request.currentPrompt.trim(),
      fallbackReason: 'director response carried no prompt',
    }
  }
  return { usedAI: true, videoPrompt }
}
