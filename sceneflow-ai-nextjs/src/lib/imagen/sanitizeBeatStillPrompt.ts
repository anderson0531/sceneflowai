/**
 * Last-line defense against panel-routing language in beat still prompts.
 *
 * Combined character refs used to be 16:9 diptychs, and persisted beat prompts
 * still carry LEFT/RIGHT / diptych / NEVER-derive copy. Those phrases teach
 * the still model to emit a split frame. Strip them from positive text.
 * Picture-in-picture / inset tokens are stripped from [TASK]/[STILL] for the
 * same reason. [EXCLUSIONS] is left intact — listing those terms as negatives
 * primes Gemini to ignore the face badge; assembly no longer puts them there.
 *
 * Client-safe: string only, no sharp / Gemini / GCS.
 */

const STRUCTURAL_SENTENCE_PATTERNS: RegExp[] = [
  /NEVER derive face[^.]*\.?/gi,
  /NEVER derive clothing[^.]*\.?/gi,
  /NEVER derive identity[^.]*\.?/gi,
  /NEVER derive outfit[^.]*\.?/gi,
  /copy outfit from the RIGHT[^.]*\.?/gi,
  /use LEFT panel[^.]*\.?/gi,
  /LEFT panel =[^.]*\.?/gi,
  /RIGHT panel =[^.]*\.?/gi,
  /LEFT half =[^.]*\.?/gi,
  /RIGHT half =[^.]*\.?/gi,
  /identity source of truth[^.]*\.?/gi,
  /wardrobe source of truth[^.]*\.?/gi,
]

const STRUCTURAL_TOKEN_PATTERNS: Array<{ pattern: RegExp; replacement: string }> = [
  { pattern: /\bLEFT\s+(?:half|panel)\b/gi, replacement: '' },
  { pattern: /\bRIGHT\s+(?:half|panel)\b/gi, replacement: '' },
  { pattern: /\bLEFT=identity(?:\s+face)?\b/gi, replacement: '' },
  { pattern: /\bRIGHT=wardrobe(?:\s+outfit)?\b/gi, replacement: '' },
  { pattern: /\bdiptych\b/gi, replacement: '' },
  { pattern: /\btwo-panel(?:\s+layout)?\b/gi, replacement: '' },
  { pattern: /\bsplit-screen(?:\s+output)?\b/gi, replacement: '' },
  { pattern: /\bside-by-side(?:\s+panels?)?\b/gi, replacement: '' },
  { pattern: /\breference sheet collage\b/gi, replacement: '' },
  { pattern: /\bmulti-panel(?:\s+layout)?\b/gi, replacement: '' },
  { pattern: /\bpicture-in-picture\b/gi, replacement: '' },
  { pattern: /\bphoto-in-photo\b/gi, replacement: '' },
  { pattern: /\binset frame\b/gi, replacement: '' },
  { pattern: /\binset window\b/gi, replacement: '' },
  { pattern: /\bfloating portrait\b/gi, replacement: '' },
  { pattern: /\bcircular frame\b/gi, replacement: '' },
  { pattern: /\bsub-frame\b/gi, replacement: '' },
  { pattern: /\bpip\b/gi, replacement: '' },
]

function tidyPrompt(text: string): string {
  return text
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+,/g, ',')
    .replace(/,[ \t]*,/g, ',')
    .replace(/,\s*\./g, '.')
    .replace(/\s+\./g, '.')
    .replace(/:\s*:/g, ':')
    .replace(/—\s*—/g, '—')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+$/gm, '')
    .trim()
}

export function sanitizeBeatStillPrompt(prompt: string): string {
  if (!prompt) return prompt
  const exclusionsAt = prompt.search(/\[EXCLUSIONS\]/i)
  const head = exclusionsAt === -1 ? prompt : prompt.slice(0, exclusionsAt)
  const tail = exclusionsAt === -1 ? '' : prompt.slice(exclusionsAt)
  let next = head
  for (const pattern of STRUCTURAL_SENTENCE_PATTERNS) {
    next = next.replace(pattern, ' ')
  }
  for (const { pattern, replacement } of STRUCTURAL_TOKEN_PATTERNS) {
    next = next.replace(pattern, replacement)
  }
  return tidyPrompt(`${next}${tail}`)
}

/**
 * CGI/animation nouns that prime non-photoreal aesthetics when placed inside
 * Gemini multimodal's positive text prompt (`generateContent` has no true
 * negative-prompt field). Stripped only when sending photorealistic prompts.
 */
const GEMINI_PHOTOREAL_PRIMED_TERMS_RE =
  /\b(?:mannequin geometry|plastic skin|cartoon style|cartoon|3d render aesthetics|3d render|canvas textures|cel shading|storyboard sketch|anime|illustration|painting|sketch)\b\s*,?\s*/gi

const GEMINI_NO_STYLE_CLAUSES_RE =
  /(?:,?\s*\bno\s+(?:illustration|cartoon|anime|3d render|cel shading|storyboard sketch|painting|sketch)\b)+/gi

const GEMINI_PHOTOREAL_STYLE_REINFORCEMENT =
  'Photographed on 35mm cinema stock with organic fine film grain, natural human skin pores and surface texture, authentic optical lens flare, and realistic lighting falloff.'

function cleanPhotorealNegativeList(body: string): string {
  return body
    .replace(GEMINI_PHOTOREAL_PRIMED_TERMS_RE, '')
    .replace(/Maintain 100% photographic realism when art style is photorealistic\.?/gi, '')
    .replace(/Strictly Avoid:\s*(?=\.|,|$)/gi, '')
    .replace(/\s+,/g, ',')
    .replace(/,\s*,+/g, ',')
    .replace(/:\s*,\s*/g, ': ')
    .replace(/,\s*\./g, '.')
    .replace(/\s+\./g, '.')
    .replace(/^\s*[,.]\s*/gm, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

/** Remove CGI/animation medium words from a comma-separated negative list on photoreal Gemini calls. */
export function sanitizePhotorealNegativeTermsForGemini(
  negativePrompt: string,
  options?: { isPhotorealistic?: boolean }
): string {
  if (!negativePrompt || options?.isPhotorealistic === false) return negativePrompt
  return cleanPhotorealNegativeList(negativePrompt)
    .replace(/^,\s*|,\s*$/g, '')
    .trim()
}

/**
 * Prepare a structured prompt right before Vertex Gemini multimodal dispatch.
 *
 * Keeps `[EXCLUSIONS]` focused on anatomy, physics, and typography guardrails by
 * stripping CGI/animation aesthetic buzzwords (`cartoon style`, `3D render`,
 * `plastic skin`, `anime`, `illustration`) from positive text, and ensures
 * photorealistic `[STYLE]` sections always anchor genuine optical film & skin
 * texture (even when a lookbook specifies `"digital realism"`).
 */
export function sanitizePromptForGeminiMultimodal(
  prompt: string,
  options?: { isPhotorealistic?: boolean }
): string {
  if (!prompt || options?.isPhotorealistic === false) return prompt

  let next = prompt.replace(GEMINI_NO_STYLE_CLAUSES_RE, '')

  // Clean `[EXCLUSIONS]` without touching story nouns elsewhere
  next = next.replace(/(\[EXCLUSIONS\]\s*)([\s\S]*)$/i, (_full, header: string, body: string) => {
    const cleaned = cleanPhotorealNegativeList(body)
    return cleaned ? `${header}${cleaned}` : ''
  })

  // Clean trailing AVOID/negative additions lines
  next = next.replace(
    /^(\s*(?:AVOID the following in the generated image:|[-*]\s*AVOID:)\s*)([^\n]+)$/gim,
    (_full, prefix: string, list: string) => {
      const cleaned = cleanPhotorealNegativeList(list)
      return cleaned ? `${prefix}${cleaned}` : ''
    }
  )
  next = next.replace(
    /^(\s*[-*]\s*Output must look like a live-action photograph or film frame[^\n]*)$/gim,
    'Output must look like a genuine live-action 35mm film frame with natural skin pores and optical camera texture.'
  )

  // Reinforce authentic optical/skin texture inside `[STYLE]` when absent
  const styleMatch = next.match(/(\[STYLE\]\s*\n?)([\s\S]*?)(?=\n+\[(?:EXCLUSIONS|STILL|TASK|REFERENCES)\]|$)/i)
  if (styleMatch) {
    const styleBody = styleMatch[2].trim()
    const hasSkinAndFilm =
      /natural skin texture and pores|natural human skin pores|organic fine film grain/i.test(styleBody)
    if (styleBody && !hasSkinAndFilm) {
      const updatedStyle = `${styleBody} ${GEMINI_PHOTOREAL_STYLE_REINFORCEMENT}`
      next = next.replace(styleMatch[0], `${styleMatch[1]}${updatedStyle}`)
    }
  }

  return tidyPrompt(next)
}
