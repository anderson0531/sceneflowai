import type {
  AdvisorBriefingSection,
  ProductionAssistant,
} from '@/lib/tts/productionAssistants'

export interface AdvisorCategoryScore {
  name: string
  score: number
  weight?: number
}

export interface AdvisorRecommendationInput {
  text: string
  priority?: string
  category?: string
}

export interface AdvisorSceneInput {
  sceneNumber: number
  sceneHeading?: string
  score: number
  notes?: string
  recommendations?: Array<string | { text?: string; priority?: string; impact?: string }>
}

export interface AdvisorNarrationReviewInput {
  overallScore?: number
  categories?: AdvisorCategoryScore[]
  analysis?: string
  strengths?: Array<string | { text?: string; reason?: string; message?: string }>
  improvements?: Array<string | { text?: string; reason?: string; message?: string }>
  recommendations?: Array<string | AdvisorRecommendationInput>
  sceneAnalysis?: AdvisorSceneInput[]
  targetDemographic?: string
  emotionalImpact?: string
  showVsTellRatio?: number
  scriptTitle?: string
  directorName?: string
}

export interface AdvisorNarrationOptions {
  assistant?: ProductionAssistant
  directorName?: string
  scriptTitle?: string
  language?: string
}

const ALLOWED_GEMINI_PACING_TAGS = new Set([
  'short pause',
  'medium pause',
  'long pause',
])

function safeText(item: unknown): string {
  if (typeof item === 'string') return item.trim()
  if (item && typeof item === 'object') {
    const obj = item as Record<string, unknown>
    if (typeof obj.text === 'string') return obj.text.trim()
    if (typeof obj.reason === 'string') return obj.reason.trim()
    if (typeof obj.message === 'string') return obj.message.trim()
  }
  return ''
}

function ensureSentenceEnding(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  return /[.!?…]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

function lowerFirstIfNotProper(text: string): string {
  const trimmed = text.trim()
  if (!trimmed) return ''
  // Keep proper nouns / acronyms / "Scene N" / "I " capitalized.
  if (/^(?:I\b|Scene\s+\d|Act\s+[IVX\d]|[A-Z]{2,}\b)/.test(trimmed)) {
    return trimmed
  }
  // If first word is Title Case followed by lowercase, lowercase it only when it's a common starter word.
  if (
    /^(?:The|A|An|Your|This|That|These|Those|Strong|Clear|Great|Good|Solid|Effective|Well|Compelling|Opening|Pacing|Dialogue|Visual|Character|Emotional|Consider|Tighten|Trim|Cut|Add|Expand|Clarify|Sharpen|Reduce|Establish|Show|Ensure|Avoid|Missing|Weak|Over|Too|Some|Several|Many|In|On|At|During|Throughout|Between|After|Before|When|While|Where|Without|With|For|By|To|From)\b/.test(
      trimmed
    )
  ) {
    return trimmed.charAt(0).toLowerCase() + trimmed.slice(1)
  }
  return trimmed
}

/**
 * Convert a screenplay slugline such as `INT. COFFEE SHOP - NIGHT` into natural
 * spoken English (`inside the coffee shop at night`) so TTS never spells out
 * `I-N-T dot` or reads ALL CAPS robotically.
 */
export function humanizeSlugline(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''

  const match = trimmed.match(
    /^(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\/E\.?|INT\.?|EXT\.?)\s+(.+?)(?:\s*[-–—]\s*(DAY|NIGHT|DAWN|DUSK|MORNING|AFTERNOON|EVENING|LATER|CONTINUOUS|SAME\s+TIME|MOMENTS?\s+LATER|SUNSET|SUNRISE))?$/i
  )
  if (!match) {
    // Convert ALL CAPS short headings like "THE WAREHOUSE" to readable casing.
    if (trimmed.length >= 4 && trimmed === trimmed.toUpperCase() && /[A-Z]/.test(trimmed)) {
      return trimmed.toLowerCase()
    }
    return trimmed
  }

  const prefixRaw = match[1].toUpperCase().replace(/\s+/g, '')
  const placeRaw = match[2].trim().replace(/\s*[-–—]\s*$/, '')
  const timeRaw = match[3]?.trim().toLowerCase()

  const place =
    placeRaw === placeRaw.toUpperCase() ? placeRaw.toLowerCase() : placeRaw

  let locationPhrase: string
  if (prefixRaw.includes('/')) {
    locationPhrase = `around ${place}`
  } else if (prefixRaw.startsWith('INT')) {
    locationPhrase = /^(?:the|a|an|her|his|their|our|my)\b/i.test(place)
      ? `inside ${place}`
      : `inside the ${place}`
  } else {
    locationPhrase = /^(?:the|a|an|her|his|their|our|my)\b/i.test(place)
      ? `outside ${place}`
      : `outside at the ${place}`
  }

  if (!timeRaw) return locationPhrase
  if (timeRaw === 'night') return `${locationPhrase} at night`
  if (timeRaw === 'day') return `${locationPhrase} during the day`
  if (timeRaw === 'morning' || timeRaw === 'afternoon' || timeRaw === 'evening') {
    return `${locationPhrase} in the ${timeRaw}`
  }
  if (timeRaw === 'dawn' || timeRaw === 'dusk' || timeRaw === 'sunset' || timeRaw === 'sunrise') {
    return `${locationPhrase} at ${timeRaw}`
  }
  return locationPhrase
}

/**
 * Clean written analytical copy into effortless spoken phrasing without
 * altering meaning. Expands screenplay/report shorthand, removes markdown and
 * noisy metadata brackets, and turns raw symbols into natural words.
 */
export function normalizeForSpokenAdvice(rawText: string): string {
  if (!rawText || typeof rawText !== 'string') return ''

  let text = rawText
    // Strip markdown links [label](url) -> label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Strip markdown emphasis / code / headings
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/(^|\s)\*([^*\n]+)\*(?=\s|[.,!?;:]|$)/g, '$1$2')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    // Strip bullet markers at line starts
    .replace(/^\s*[-*•‣▪▸]\s+/gm, '')
    // Strip inline priority/tag noise like [high], [critical], (high priority), (weight: 25%)
    .replace(/\s*\((?:critical|high|medium|low|optional)\s*(?:priority|impact)?\)/gi, '')
    .replace(/\s*\(weight:\s*\d+%?\)/gi, '')
    .replace(/\[([^\]]+)\]/g, (full, inner: string) => {
      const norm = inner.replace(/\s+/g, ' ').trim().toLowerCase()
      return ALLOWED_GEMINI_PACING_TAGS.has(norm) ? `[${norm}]` : ''
    })

  // Replace parenthetical sluglines like `(INT. LAB - NIGHT)` with natural spoken clauses
  text = text.replace(
    /\(\s*((?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|INT\.?|EXT\.?)\s+[^)]{2,80})\s*\)/gi,
    (_m, slug: string) => `— ${humanizeSlugline(slug)} —`
  )

  // Replace inline sluglines like `INT. COFFEE SHOP - NIGHT`
  text = text.replace(
    /\b((?:INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|INT\.|EXT\.)\s+[A-Z0-9'’&/ ]{2,45}(?:\s*[-–—]\s*(?:DAY|NIGHT|DAWN|DUSK|MORNING|AFTERNOON|EVENING|CONTINUOUS|LATER))?)/g,
    (match) => humanizeSlugline(match)
  )

  // Expand screenplay & editorial abbreviations that sound robotic if spelled out
  text = text
    .replace(/\bV\.O\.(?!\w)/gi, 'voiceover')
    .replace(/\bO\.S\.(?!\w)/gi, 'off-screen')
    .replace(/\bO\.C\.(?!\w)/gi, 'off-camera')
    .replace(/\bP\.O\.V\.(?!\w)/gi, 'point of view')
    .replace(/\bPOV\b/g, 'point of view')
    .replace(/\bSFX\b/g, 'sound effects')
    .replace(/\bCTA\b/g, 'call to action')
    .replace(/\bMCU\b/g, 'medium close-up')
    .replace(/\bECU\b/g, 'extreme close-up')
    .replace(/\bOTS\b/g, 'over-the-shoulder')
    .replace(/\bB-?roll\b/gi, 'B-roll')
    .replace(/\bShow\s*\/\s*Tell\b/gi, 'show versus tell')
    .replace(/\band\s*\/\s*or\b/gi, 'or')
    .replace(/\bw\/\s*/gi, 'with ')
    .replace(/\be\.g\.,?\s*/gi, 'for example, ')
    .replace(/\bi\.e\.,?\s*/gi, 'that is, ')
    .replace(/\betc\.(?!\w)/gi, 'and so on')
    .replace(/\bvs\.(?!\w)/gi, 'versus')
    // Fractions like 84/100 or 8/10 -> "84 out of 100"
    .replace(/\b(\d{1,3}(?:\.\d+)?)\s*\/\s*(100|10)\b/g, '$1 out of $2')
    // Scene ranges like "Scenes 3-5" or "Scene 4–6" -> "Scenes 3 through 5"
    .replace(/\b(Scenes?)\s+(\d+)\s*[-–—]\s*(\d+)\b/gi, '$1 $2 through $3')
    // Slash pairs between words like "pacing/tension" -> "pacing and tension"
    .replace(/\b([A-Za-z]{3,})\s*\/\s*([A-Za-z]{3,})\b/g, '$1 and $2')
    // Clean double dashes / stray symbols
    .replace(/\s*&\s*/g, ' and ')
    .replace(/\s*—\s*—\s*/g, ' — ')
    .replace(/\s+([.,!?;:])/g, '$1')

  // Convert paragraph breaks into natural breathing pauses while collapsing stray whitespace
  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => p.replace(/\s*\n\s*/g, ' ').replace(/\s{2,}/g, ' ').trim())
    .filter(Boolean)

  return paragraphs
    .join(' [medium pause] ')
    .replace(/(?:\[(?:short|medium|long) pause\]\s*){2,}/gi, '[medium pause] ')
    .trim()
}

function scoreVerdictPhrase(score: number): string {
  if (score >= 90) {
    return `your script is in standout shape—it's scoring ${score} out of 100, which puts it right in production-ready territory`
  }
  if (score >= 82) {
    return `this script is in really strong shape, coming in at ${score} out of 100, with just a few targeted refinements to make it shine even brighter`
  }
  if (score >= 72) {
    return `you've got a solid foundation here at ${score} out of 100, and there are a few clear opportunities that can lift it to the next level`
  }
  if (score >= 60) {
    return `right now the script lands at ${score} out of 100—the core idea is there, and with some focused work on a few key beats, we can bring that score up significantly`
  }
  return `at the moment the script is sitting at ${score} out of 100, so it needs a focused rewrite pass on structure and impact before moving into full production`
}

function buildGreetingLead(
  directorName?: string,
  assistant?: ProductionAssistant
): string {
  const name = directorName?.trim()
  if (assistant?.id === 'zen-flow-assistant') {
    return name ? `${name}, ` : ''
  }
  if (assistant?.id === 'executive-producer') {
    return name ? `${name}, here's the bottom line: ` : "Here's the bottom line: "
  }
  if (assistant?.id === 'creative-story-partner') {
    return name ? `Hey ${name}—` : ''
  }
  return name ? `${name}, ` : ''
}

const STRENGTH_TRANSITIONS = [
  'First off,',
  'What also really stands out is',
  'On top of that,',
  'Another real plus—',
  'And',
]

const IMPROVEMENT_TRANSITIONS = [
  'First,',
  'Next up,',
  'Another place we can sharpen things:',
  'Also worth keeping an eye on—',
  'And finally,',
]

function weaveListConversationally(
  items: string[],
  transitions: string[]
): string {
  const cleaned = items
    .map((item) => normalizeForSpokenAdvice(item))
    .filter(Boolean)

  if (cleaned.length === 0) return ''
  if (cleaned.length === 1) return ensureSentenceEnding(cleaned[0]!)

  return cleaned
    .map((item, idx) => {
      const transition =
        idx === cleaned.length - 1 && cleaned.length >= 3
          ? transitions[transitions.length - 1]!
          : transitions[Math.min(idx, transitions.length - 2)]!
      const joinsDirectly =
        transition.endsWith('is') || transition.endsWith('—') || transition.endsWith(':')
      const body = joinsDirectly ? lowerFirstIfNotProper(item) : item
      const sentence = ensureSentenceEnding(`${transition} ${body}`)
      return idx === 0 ? sentence : `[short pause] ${sentence}`
    })
    .join(' ')
}

/**
 * Deterministic conversational advisor script builder.
 *
 * Used both as:
 * 1. The instant, zero-failure fallback if the fast LLM conversational polish
 *    pass is unavailable or times out.
 * 2. The base narration text for `buildScriptARNarrationText` (listen-only share links).
 */
export function buildAdvisorNarrationScript(
  review: AdvisorNarrationReviewInput,
  section: Exclude<AdvisorBriefingSection, 'preview'>,
  options?: AdvisorNarrationOptions
): string {
  const assistant = options?.assistant
  const directorName = options?.directorName ?? review.directorName
  const scriptTitle = options?.scriptTitle ?? review.scriptTitle
  const lead = buildGreetingLead(directorName, assistant)

  const strengths = (review.strengths || []).map(safeText).filter(Boolean)
  const improvements = (review.improvements || []).map(safeText).filter(Boolean)
  const categories = (review.categories || []).filter(
    (c) => c && typeof c.name === 'string' && typeof c.score === 'number'
  )
  const recommendations = (review.recommendations || [])
    .map((r) => (typeof r === 'string' ? { text: r.trim(), priority: 'medium' } : { text: safeText(r), priority: r?.priority || 'medium' }))
    .filter((r) => r.text)
  const scenes = (review.sceneAnalysis || []).filter(
    (s) => s && typeof s.sceneNumber === 'number'
  )

  switch (section) {
    case 'overview': {
      const parts: string[] = []
      const titlePhrase = scriptTitle?.trim() ? ` on "${scriptTitle.trim()}"` : ''
      if (typeof review.overallScore === 'number') {
        const verdict = scoreVerdictPhrase(Math.round(review.overallScore))
        parts.push(
          ensureSentenceEnding(
            `${lead}looking at the big picture${titlePhrase}, ${verdict}`
          )
        )
      } else {
        parts.push(
          ensureSentenceEnding(
            `${lead}here's my big-picture read${titlePhrase}`
          )
        )
      }

      if (categories.length > 0) {
        const sorted = [...categories].sort((a, b) => b.score - a.score)
        const strongest = sorted.slice(0, Math.min(2, sorted.length))
        const weakest = sorted[sorted.length - 1]!

        if (strongest.length === 1) {
          parts.push(
            `[short pause] Your standout area is ${strongest[0]!.name.toLowerCase()}, scoring ${Math.round(strongest[0]!.score)}.`
          )
        } else {
          parts.push(
            `[short pause] Where you're shining brightest is ${strongest[0]!.name.toLowerCase()} at ${Math.round(strongest[0]!.score)}, right alongside ${strongest[1]!.name.toLowerCase()} at ${Math.round(strongest[1]!.score)}.`
          )
        }

        if (sorted.length >= 3 && weakest.score < strongest[0]!.score - 4) {
          parts.push(
            `The biggest room to grow right now is ${weakest.name.toLowerCase()}, which came in at ${Math.round(weakest.score)}.`
          )
        }
      }

      if (review.targetDemographic?.trim()) {
        const audience = normalizeForSpokenAdvice(review.targetDemographic)
        parts.push(
          `[short pause] For your audience, this speaks most directly to ${lowerFirstIfNotProper(audience).replace(/\.$/, '')}.`
        )
      }

      if (review.emotionalImpact?.trim()) {
        const impact = normalizeForSpokenAdvice(review.emotionalImpact)
        parts.push(
          ensureSentenceEnding(
            `Emotionally, ${lowerFirstIfNotProper(impact)}`
          )
        )
      }

      return parts.join(' ').trim()
    }

    case 'briefing': {
      const overviewPart = buildAdvisorNarrationScript(review, 'overview', options)
      const parts = [overviewPart]

      if (strengths[0]) {
        parts.push(
          `[medium pause] The thing I'd make sure you protect as you revise is this: ${normalizeForSpokenAdvice(strengths[0]).replace(/\.$/, '')}.`
        )
      }

      if (improvements[0]) {
        parts.push(
          `[short pause] And if you only tackle one fix first, I'd start here—${lowerFirstIfNotProper(normalizeForSpokenAdvice(improvements[0]).replace(/\.$/, ''))}.`
        )
      } else if (recommendations[0]) {
        parts.push(
          `[short pause] Your best immediate next step is to ${lowerFirstIfNotProper(normalizeForSpokenAdvice(recommendations[0].text).replace(/\.$/, ''))}.`
        )
      }

      return parts.filter(Boolean).join(' ').trim()
    }

    case 'analysis': {
      const parts: string[] = []
      const cleanAnalysis = normalizeForSpokenAdvice(review.analysis || '')

      if (cleanAnalysis) {
        const intro = directorName?.trim()
          ? `Here's my overall read on the script, ${directorName.trim()}. [short pause]`
          : "Here's my overall read on how the script is playing. [short pause]"
        parts.push(`${intro} ${ensureSentenceEnding(cleanAnalysis)}`)
      }

      // When called for combined share-report analysis tab (which includes strengths + improvements),
      // callers pass strengths/improvements only when they want them included.
      if (strengths.length > 0) {
        parts.push(
          `[medium pause] What's really working in your favor: ${weaveListConversationally(strengths, STRENGTH_TRANSITIONS)}`
        )
      }
      if (improvements.length > 0) {
        parts.push(
          `[medium pause] Now, here's where I think we can sharpen things up. ${weaveListConversationally(improvements, IMPROVEMENT_TRANSITIONS)}`
        )
      }

      return parts.filter(Boolean).join(' ').trim()
    }

    case 'strengths': {
      if (strengths.length === 0) return ''
      const intro = directorName?.trim()
        ? `There's a lot to feel good about here, ${directorName.trim()}. [short pause]`
        : "There's a lot working really well in this draft. [short pause]"
      return `${intro} ${weaveListConversationally(strengths, STRENGTH_TRANSITIONS)}`.trim()
    }

    case 'improvements': {
      if (improvements.length === 0) return ''
      const intro = directorName?.trim()
        ? `${directorName.trim()}, looking at where we can make the biggest lift, a few things stand out. [short pause]`
        : "Now, looking at where we can tighten things up and get the biggest lift, a few things stand out. [short pause]"
      const body = weaveListConversationally(improvements, IMPROVEMENT_TRANSITIONS)
      return `${intro} ${body} [short pause] Tightening these up will make the whole piece land much harder.`.trim()
    }

    case 'recommendations': {
      const parts: string[] = []
      const intro = directorName?.trim()
        ? `Alright ${directorName.trim()}, here's how I'd prioritize your next revision pass. [short pause]`
        : "Here's how I'd prioritize your next revision pass. [short pause]"
      parts.push(intro)

      if (recommendations.length > 0) {
        const topRecs = recommendations.slice(0, 6).map((r) => r.text)
        parts.push(weaveListConversationally(topRecs, IMPROVEMENT_TRANSITIONS))
      }

      if (scenes.length > 0) {
        // Prioritize scenes that need the most love first, while capping length so playback stays crisp.
        const priorityScenes = [...scenes]
          .sort((a, b) => a.score - b.score)
          .slice(0, 8)
          .sort((a, b) => a.sceneNumber - b.sceneNumber)

        parts.push(
          recommendations.length > 0
            ? "[medium pause] Looking scene by scene, here are the spots I'd zoom in on."
            : "Looking scene by scene, here are the spots I'd zoom in on."
        )

        for (const scene of priorityScenes) {
          const setting = scene.sceneHeading
            ? `, ${humanizeSlugline(scene.sceneHeading)},`
            : ''
          const noteText = scene.notes ? normalizeForSpokenAdvice(scene.notes) : ''
          const topSceneRec = Array.isArray(scene.recommendations)
            ? safeText(scene.recommendations[0])
            : ''
          const detail = noteText || normalizeForSpokenAdvice(topSceneRec)
          const line = detail
            ? `In Scene ${scene.sceneNumber}${setting} sitting at ${Math.round(scene.score)}, ${lowerFirstIfNotProper(ensureSentenceEnding(detail))}`
            : `Scene ${scene.sceneNumber}${setting} came in at ${Math.round(scene.score)} out of 100.`
          parts.push(`[short pause] ${line}`)
        }
      }

      return parts.filter(Boolean).join(' ').trim()
    }
  }
}

/**
 * Build the fast LLM prompt that rewrites raw AR report text/data into a
 * deeply realistic, conversational spoken advisory briefing in the selected
 * assistant's exact voice and target language.
 */
export function buildAdvisorRewritePrompt(params: {
  section: Exclude<AdvisorBriefingSection, 'preview'>
  assistant: ProductionAssistant
  review: AdvisorNarrationReviewInput
  rawText?: string
  language?: string
  directorName?: string
  scriptTitle?: string
}): string {
  const { section, assistant, review, rawText, language = 'en', directorName, scriptTitle } = params
  const fallbackDraft = buildAdvisorNarrationScript(review, section, {
    assistant,
    directorName,
    scriptTitle,
    language,
  })

  const sectionGoal: Record<Exclude<AdvisorBriefingSection, 'preview'>, string> = {
    overview:
      'Give a warm, grounded opening overview of the overall score, strongest dimensions, biggest opportunity to improve, target audience fit, and emotional impact.',
    briefing:
      'Give a sharp, encouraging 30-to-45-second executive advisory briefing covering the verdict, standout strength, and #1 next move.',
    analysis:
      'Walk the filmmaker conversationally through the full narrative analysis like a trusted advisor sharing notes over coffee—never sounding like a written essay read aloud.',
    strengths:
      'Highlight what is genuinely working in the script with authentic, understated creative appreciation and natural transitions between points.',
    improvements:
      'Walk candidly and constructively through the areas to improve—frame each note as an actionable way to elevate the script, never harsh or robotic.',
    recommendations:
      'Coach the filmmaker through the highest-priority revisions and key scene notes with clear, practical momentum.',
  }

  const sourceBlock = rawText?.trim()
    ? `RAW SECTION NOTES:\n${rawText.trim()}`
    : `STRUCTURED ANALYSIS DATA:\n${fallbackDraft}`

  const langInstruction =
    language && language !== 'en'
      ? `Write the ENTIRE spoken briefing naturally in language code "${language}" (idiomatic spoken conversation in that language, NOT a literal word-for-word translation). Keep pacing tags literally in English brackets: [short pause] and [medium pause].`
      : 'Write in natural, idiomatic spoken English.'

  return `You are ${assistant.name}, ${assistant.title}, sitting one-on-one with ${directorName?.trim() || 'the filmmaker'} in a quiet writers' room giving candid, warm, human voice notes on ${scriptTitle?.trim() ? `their script "${scriptTitle.trim()}"` : 'their script'}.

YOUR VOICE & PERSONALITY:
${assistant.vocalPersona.advisoryStyleHint}

YOUR GOAL FOR THIS CLIP (${section.toUpperCase()}):
${sectionGoal[section]}

CRITICAL RULES FOR REALISTIC SPOKEN AUDIO (TTS):
1. Write strictly for the EAR, not the eye. Use natural spoken phrasing, contractions ("you've", "it's", "here's", "that's", "let's"), and varied sentence lengths so it sounds like a real person talking, NOT a report being read aloud.
2. Address the filmmaker directly ("you", "your script", "we"). If a first name is given, use it at most once naturally near the start.
3. NEVER invent scenes, characters, scores, or feedback not present in the source notes below. Preserve all real scores, scene numbers, and core insights accurately.
4. NEVER use markdown (**bold**, *italics*, # headings), bullet symbols, numbered lists ("1.", "2."), colons introducing labels ("Overall score:"), or raw screenplay abbreviations ("INT.", "EXT.", "V.O.", "O.S.", "CTA"). Speak sluglines naturally (e.g., "inside the coffee shop at night") and scores naturally (e.g., "82 out of 100").
5. Use Gemini-TTS pacing tags SPARINGLY and NATURALLY so the voice breathes like a real person: use [short pause] between related thoughts and [medium pause] when shifting topics (at most 1–2 tags per paragraph, never back-to-back). Use NO other bracketed tags.
6. Jump straight into your advice—no robotic meta-intros ("As your assistant, I will now read the strengths section...") and no sign-off clichés.
7. Keep the length tight and engaging—roughly the same depth as the source notes, never bloated.
8. ${langInstruction}

${sourceBlock}

Return ONLY the final spoken script text—no quotes, no JSON, no preamble.`
}

/**
 * Clean LLM-rewritten spoken advice before sending to Gemini-TTS so no stray
 * markdown, quotes, or unsupported bracket tags ever slip into synthesized speech.
 */
export function sanitizeAdvisorSpokenOutput(rawOutput: string): string {
  if (!rawOutput || typeof rawOutput !== 'string') return ''

  let text = rawOutput.trim()
  // Unwrap accidental outer quotes or fenced blocks
  const fenced = text.match(/^```(?:\w+)?\s*\n?([\s\S]*?)\n?```$/)
  if (fenced) text = fenced[1].trim()
  if (
    (text.startsWith('"') && text.endsWith('"')) ||
    (text.startsWith('“') && text.endsWith('”'))
  ) {
    text = text.slice(1, -1).trim()
  }

  return normalizeForSpokenAdvice(text)
}
