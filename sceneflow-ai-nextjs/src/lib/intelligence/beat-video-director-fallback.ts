/**
 * Video Director — rewrite a clip's Veo/F2V prompt (client-safe).
 *
 * Frame Direction patches beat stills and then refreshes video prompts.
 * This path writes only the production video prompt so stills stay put.
 */

import {
  buildFilmingStyleStillDirectorBlock,
  type GlobalFilmingStyle,
} from '@/lib/script/filmingStyle'
import type {
  StillDirectorBoundContinuity,
  StillDirectorPreviousBeatContinuity,
} from '@/lib/intelligence/beat-still-director-fallback'

export type VideoDirectorMode = 'optimize' | 'rewrite'

export function resolveCurrentVideoPrompt(segment: {
  userEditedPrompt?: string | null
  generatedPrompt?: string
  videoPrompt?: string | null
}): string {
  return (
    segment.userEditedPrompt?.trim() ||
    segment.generatedPrompt?.trim() ||
    segment.videoPrompt?.trim() ||
    ''
  )
}

export function applyVideoDirectorPromptToSegment<
  T extends {
    userEditedPrompt?: string | null
    generatedPrompt?: string
    videoPrompt?: string | null
  },
>(segment: T, videoPrompt: string): T {
  const prompt = videoPrompt.trim()
  return {
    ...segment,
    userEditedPrompt: prompt,
    generatedPrompt: prompt,
    videoPrompt: prompt,
  }
}

export function applyVideoDirectorPromptToProduction<
  T extends {
    segmentId: string
    userEditedPrompt?: string | null
    generatedPrompt?: string
    videoPrompt?: string | null
  },
>(segments: T[], segmentId: string, videoPrompt: string): T[] {
  return segments.map((segment) =>
    segment.segmentId === segmentId
      ? applyVideoDirectorPromptToSegment(segment, videoPrompt)
      : segment
  )
}

export function parseVideoDirectorPrompt(text: string): string {
  return text
    .trim()
    .replace(/^```[\w]*\n?/gm, '')
    .replace(/\n?```$/gm, '')
    .replace(/^["']|["']$/g, '')
    .trim()
}

export function buildVideoDirectorSystemPrompt(): string {
  return `You are a cinematographer rewriting a reference-to-video prompt so the clip plays the beat on the first attempt.

The still is an illustration of this shot, not a start frame to animate. Bind the named character, location, and prop reference images. Describe motion, camera, pacing, and performance for THIS shot only.

HARD RULES:
1. Do not change the story beat. Do not invent people, props, or locations. Keep exact character and prop names.
2. Describe motion, camera, pacing, and performance. Do not freeze the scene into a still photograph.
3. Carry incoming continuity from the previous shot (eyeline, blocking, wardrobe, props) unless the user asks for a cut that resets them.
4. Never ask for music, score, soundtrack, lyrics, SFX, foley, or audible dialogue. Score is mixed under the clip separately. Carry any scored-moment feeling only as pacing and performance.
5. Do not write beatDirection JSON, still Action/Framing, lighting essays, style suffixes, or negative-prompt lists — code owns those.
6. Do not shorten quoted dialogue. If the line is long, write motion for this excerpt only and continue the same line.
7. Never describe character eye colors, hair/beard/clean-shaven traits, jaw muscles (masseters, jawline), cheek/chin contours, or eyebrow/nostril/lip geometry — attached reference portraits own all facial features and facial hair; convey emotion through acting state, breath, posture, and gaze.
8. Output ONLY the rewritten video prompt. No quotes, no markdown, no preamble.`
}

export function buildVideoDirectorUserPrompt(options: {
  mode: VideoDirectorMode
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
}): string {
  const parts: string[] = []
  if (options.mode === 'rewrite') {
    parts.push(
      'Rewrite the video prompt so camera, action, and pacing are unambiguous and align tightly with the scene script and incoming shot continuity. Honor USER NOTES; they override conflicting motion but not the story beat or library labels.'
    )
  } else {
    parts.push(
      'Optimize the video prompt for first-try motion in alignment with the scene script. Keep the story beat. Bind reference images. Carry incoming continuity (180-degree axis, screen-left/right geography, eyeline, wardrobe, and prop state) from the previous shot.'
    )
  }
  const filmingStyleBlock = buildFilmingStyleStillDirectorBlock(options.filmingStyle)
  if (filmingStyleBlock) {
    parts.push(filmingStyleBlock)
  }
  if (options.sceneHeading?.trim() || options.sceneAction?.trim()) {
    const sceneLines = [
      options.sceneHeading?.trim() && `Heading: ${options.sceneHeading.trim()}`,
      options.sceneAction?.trim() && `Scene script action: ${options.sceneAction.trim().slice(0, 1200)}`,
    ].filter(Boolean)
    if (sceneLines.length > 0) {
      parts.push(`SCENE SCRIPT CONTEXT:\n${sceneLines.join('\n')}`)
    }
  }
  if (options.boundContinuity) {
    const bc = options.boundContinuity
    const bcLines: string[] = []
    if (bc.castNames && bc.castNames.length > 0) {
      bcLines.push(`Bound cast: ${bc.castNames.join(', ')}`)
    }
    if (bc.wardrobes && bc.wardrobes.length > 0) {
      const wText = bc.wardrobes
        .map(
          (w) =>
            `${w.characterName} (${w.wardrobeName}${w.description ? `: ${w.description}` : ''})`
        )
        .join('; ')
      bcLines.push(`Bound wardrobe: ${wText}`)
    }
    if (bc.location) {
      const locLabel = [
        bc.location.name,
        bc.location.versionName && `Set version: ${bc.location.versionName}`,
        bc.location.description,
      ]
        .filter(Boolean)
        .join(' — ')
      bcLines.push(`Bound location: ${locLabel}`)
    }
    if (bc.propNames && bc.propNames.length > 0) {
      bcLines.push(`Bound props: ${bc.propNames.join(', ')}`)
    }
    if (bcLines.length > 0) {
      parts.push(`BOUND CONTINUITY REFERENCES:\n${bcLines.join('\n')}`)
    }
  }
  if (options.previousBeatContinuity) {
    const pc = options.previousBeatContinuity
    const pcBits = [
      pc.shotType && `Shot: ${pc.shotType}`,
      pc.cameraAngle && `Angle: ${pc.cameraAngle}`,
      pc.castInFrame && pc.castInFrame.length > 0 && `Cast: ${pc.castInFrame.join(', ')}`,
      pc.blocking && `Blocking: ${pc.blocking}`,
      pc.gaze && `Gaze: ${pc.gaze}`,
      pc.endFrame && `Ended on: ${pc.endFrame}`,
      pc.keyProps && pc.keyProps.length > 0 && `Props: ${pc.keyProps.join(', ')}`,
    ].filter(Boolean)
    if (pcBits.length > 0) {
      parts.push(
        `INCOMING CONTINUITY FROM PREVIOUS SHOT (Beat ${pc.beatIndex}): ${pcBits.join('; ')}`
      )
    }
  }
  if (options.beatLabel?.trim()) {
    parts.push(`BEAT: ${options.beatLabel.trim()}`)
  }
  if (options.actionFraming?.trim()) {
    parts.push(`STILL ACTION/FRAMING (shot illustration — bind refs, do not treat as a start frame to animate): ${options.actionFraming.trim()}`)
  }
  if (options.nextMoment?.trim()) {
    parts.push(`NEXT SHOT (set up clean cut handoff): ${options.nextMoment.trim()}`)
  }
  if (options.scoreSteer?.trim()) {
    parts.push(options.scoreSteer.trim())
  }
  if (options.userDirection?.trim()) {
    parts.push(`USER NOTES:\n${options.userDirection.trim()}`)
  }
  parts.push(`CURRENT VIDEO PROMPT:\n${options.currentPrompt.trim() || '(empty)'}`)
  parts.push('Output ONLY the rewritten video prompt.')
  return parts.join('\n\n')
}
