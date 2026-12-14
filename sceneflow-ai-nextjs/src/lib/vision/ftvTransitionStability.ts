const FTV_FACIAL_DIALOGUE_TOKEN =
  'Smooth facial muscle transitions; prioritize natural lip movement.'

const FTV_FACIAL_SILENT_TOKEN =
  'Smooth, subtle facial expression transitions; mouths remain closed.'

const FTV_START_END_BRIDGE_TOKEN =
  'Transition smoothly from the start frame composition and pose to the end frame state while maintaining character identity, wardrobe, and environment consistency.'

const ALREADY_HAS_FRAME_BRIDGE_RE =
  /\b(?:transition smoothly and continuously|progress smoothly and continuously from the start frame|transition smoothly from the start frame composition)\b/i

const SILENT_PROMPT_RE =
  /\b(?:no spoken dialogue|mouths remain closed|silent visual action)\b/i

export interface FtvTransitionStabilityOptions {
  /** True when both startFrameUrl and a distinct endFrameUrl are provided for keyframe interpolation. */
  hasEndFrame?: boolean
  /** Explicit dialogue indicator. When false (or prompt declares silent), omits lip-movement token. */
  hasDialogue?: boolean
}

export function appendFtvTransitionStabilityTokens(
  prompt: string,
  method: string,
  segmentIndex?: number,
  options?: FtvTransitionStabilityOptions
): string {
  if (method !== 'FTV') return prompt
  const isSilent =
    options?.hasDialogue === false ||
    (options?.hasDialogue !== true && SILENT_PROMPT_RE.test(prompt))
  const facialToken = isSilent ? FTV_FACIAL_SILENT_TOKEN : FTV_FACIAL_DIALOGUE_TOKEN

  if (options?.hasEndFrame) {
    const tokens: string[] = []
    if (!ALREADY_HAS_FRAME_BRIDGE_RE.test(prompt)) {
      tokens.push(FTV_START_END_BRIDGE_TOKEN)
    }
    if (
      !prompt.includes(facialToken) &&
      !(isSilent && /\bmouths remain closed\b/i.test(prompt))
    ) {
      tokens.push(facialToken)
    }
    return tokens.length > 0 ? `${prompt}\n\n${tokens.join('\n')}` : prompt
  }
  if (typeof segmentIndex !== 'number' || segmentIndex <= 0) return prompt
  return `${prompt}\n\n${[
    'Maintain pixel-perfect consistency with the start frame.',
    'Ensure lighting and shadows remain static.',
    facialToken,
  ].join('\n')}`
}
