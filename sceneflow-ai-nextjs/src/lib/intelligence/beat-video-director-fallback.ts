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

export type VideoDirectorTargetMethod = 'reference' | 'frame'

export function buildVideoDirectorSystemPrompt(
  targetMethod: VideoDirectorTargetMethod = 'reference'
): string {
  if (targetMethod === 'frame') {
    return `You are a cinematographer rewriting a Frame-to-Video (F2V / bookend) motion prompt so the clip animates cleanly from its attached Start Frame (and arrives cleanly at its End Frame when present) on the first attempt.

The attached Start Frame ALREADY owns static identity, wardrobe, lighting, and set architecture. Do NOT re-describe static appearance, clothing, or set dressing. Describe ONLY the continuous physical choreography, camera trajectory, pacing, facial/body performance evolution, and smooth arrival at the terminal state.

HARD RULES:
1. Do not change the story beat. Do not invent people, props, or locations not already present in the frame. Keep exact character and prop names.
2. Focus on ONE clear, unhurried physical motion trajectory, weight, decelerating camera movement, and concrete micro-expressions evolving out of the Start Frame into a settled closing state. NEVER use open-ended improv verbs ("looks around", "reacts naturally", "interacts with things", "gestures expressively") and never describe motions that contradict the framing or pull away from the End Frame.
3. Carry incoming continuity from the previous shot (eyeline, blocking, momentum, props) unless the user asks for a cut that resets them. Keep the shot as one continuous unbroken take without spontaneous mid-clip cuts; on dialogue beats, explicitly close the speaker's mouth into silent reaction stillness immediately after the final word.
4. Never ask for music, score, soundtrack, lyrics, SFX, foley, or audible dialogue. Score is mixed under the clip separately. Carry any scored-moment feeling only as pacing and performance.
5. Do not write beatDirection JSON, static still inventories, lighting essays, style suffixes, or negative-prompt lists — code owns those.
6. Do not shorten quoted dialogue. If the line is long, write performance motion for this excerpt only and continue the same line.
7. Never describe character eye colors, hair/beard/clean-shaven traits, jaw muscles, cheek/chin contours, or facial geometry — the Start Frame owns all facial features and clothing; convey emotion through acting state, breath, posture, and gaze shift.
8. Output ONLY the rewritten F2V motion prompt. No quotes, no markdown, no preamble.`
  }

  return `You are a cinematographer rewriting a reference-to-video prompt so the clip plays the beat on the first attempt.

The still is an illustration of this shot, not a start frame to animate. Bind the named character, location, and prop reference images. Describe motion, camera, pacing, and performance for THIS shot only.

HARD RULES:
1. Do not change the story beat. Do not invent people, props, or locations. Keep exact character and prop names.
2. Describe ONE clear, unhurried primary motion, decelerating camera trajectory, pacing, and concrete micro-choreography (hand contact, gaze target, breath, settled closing posture) without inventing filler actions. NEVER use vague improv verbs ("looks around", "reacts naturally", "interacts with things", "moves about"). Keep the take single-shot unbroken unless multi-shot is requested; on dialogue beats, explicitly hold silent closed-mouth reaction stillness after the final word.
3. Carry incoming continuity from the previous shot (eyeline, blocking, wardrobe, props) unless the user asks for a cut that resets them.
4. Never ask for music, score, soundtrack, lyrics, SFX, foley, or audible dialogue. Score is mixed under the clip separately. Carry any scored-moment feeling only as pacing and performance.
5. Do not write beatDirection JSON, still Action/Framing, lighting essays, style suffixes, or negative-prompt lists — code owns those.
6. Do not shorten quoted dialogue. If the line is long, write motion for this excerpt only and continue the same line.
7. Never describe character eye colors, hair/beard/clean-shaven traits, jaw muscles (masseters, jawline), cheek/chin contours, or eyebrow/nostril/lip geometry — attached reference portraits own all facial features and facial hair; convey emotion through acting state, breath, posture, and gaze.
8. Output ONLY the rewritten video prompt. No quotes, no markdown, no preamble.`
}

export function buildVideoDirectorUserPrompt(options: {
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
}): string {
  const isFrameMode = options.targetMethod === 'frame'
  const parts: string[] = []
  if (options.mode === 'rewrite') {
    parts.push(
      isFrameMode
        ? 'Rewrite the Frame-to-Video (F2V) motion prompt so physical trajectory, camera motion, and acting evolution from the attached Start Frame are unambiguous and align tightly with the scene script and incoming shot continuity. Honor USER NOTES; they override conflicting motion but not the story beat.'
        : 'Rewrite the video prompt so camera, action, and pacing are unambiguous and align tightly with the scene script and incoming shot continuity. Honor USER NOTES; they override conflicting motion but not the story beat or library labels.'
    )
  } else {
    parts.push(
      isFrameMode
        ? 'Optimize the Frame-to-Video (F2V) motion prompt for clean first-try physical trajectory and performance evolution from the attached Start Frame. Omit static appearance/set inventories already visible in the Start Frame and preserve incoming continuity (axis, momentum, eyeline, prop state).'
        : 'Optimize the video prompt for first-try motion in alignment with the scene script. Keep the story beat. Bind reference images. Carry incoming continuity (180-degree axis, screen-left/right geography, eyeline, wardrobe, and prop state) from the previous shot.'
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
    parts.push(
      isFrameMode
        ? `START FRAME COMPOSITION (already visible in attached Start Frame — animate out of this state, do not re-inventory static elements): ${options.actionFraming.trim()}`
        : `STILL ACTION/FRAMING (shot illustration — bind refs, do not treat as a start frame to animate): ${options.actionFraming.trim()}`
    )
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
