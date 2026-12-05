/**
 * Structured prose formatter for Blueprint text fields (synopsis, setting,
 * character arcs, chapter beats, tone notes, Audience Resonance summaries).
 *
 * Turns raw LLM output — whether multi-paragraph markdown, bulleted lists,
 * labeled lines, or dense walls of text — into clean, readable blocks with
 * safe inline emphasis (no raw HTML injection).
 */

export type BlueprintProseBlock =
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'bullet-list'; items: string[] }
  | { type: 'ordered-list'; items: string[] }

export type BlueprintInlineRun = {
  type: 'text' | 'strong' | 'em'
  text: string
}

const ABBREVIATIONS = new Set([
  'dr.',
  'mr.',
  'mrs.',
  'ms.',
  'prof.',
  'sr.',
  'jr.',
  'st.',
  'vs.',
  'etc.',
  'e.g.',
  'i.e.',
  'u.s.',
  'u.k.',
  'a.m.',
  'p.m.',
  'no.',
  'vol.',
  'ch.',
  'fig.',
])

const BULLET_LINE_RE = /^(?:[-*•–—]\s+)(.+)$/
const ORDERED_LINE_RE = /^(?:\d{1,2}[.)]\s+)(.+)$/
const MARKDOWN_HEADING_RE = /^#{1,4}\s+(.+)$/
const STANDALONE_BOLD_HEADING_RE = /^\*\*([^*]{2,64})\*\*:?\s*$/

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3040-\u30ff]/

/**
 * Splits a single unbroken wall of prose into balanced 2–3 sentence paragraphs
 * while respecting common abbreviations and quoted sentence endings.
 */
export function splitDenseParagraph(text: string, minCharsToSplit = 280): string[] {
  const clean = text.trim()
  const isCjk = CJK_CHAR_RE.test(clean)
  const effectiveMinChars = isCjk ? Math.min(minCharsToSplit, 130) : minCharsToSplit
  if (clean.length < effectiveMinChars) return [clean]

  const sentences = splitIntoSentences(clean)
  if (sentences.length < 4) return [clean]

  const idealLen = isCjk ? 95 : 210
  const orphanMaxLen = isCjk ? 55 : 120
  const joiner = isCjk ? '' : ' '

  const paragraphs: string[] = []
  let current: string[] = []
  let currentLen = 0

  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i]!
    const remaining = sentences.length - i
    current.push(sentence)
    currentLen += sentence.length

    // Group 2–3 sentences, avoiding a tiny 1-sentence orphan at the end.
    const reachedIdealSize = current.length >= 3 || (current.length >= 2 && currentLen >= idealLen)
    const leavesOrphan = remaining - 1 === 1 && sentences[sentences.length - 1]!.length < orphanMaxLen
    if (reachedIdealSize && remaining > 1 && !leavesOrphan) {
      paragraphs.push(current.join(joiner))
      current = []
      currentLen = 0
    }
  }

  if (current.length > 0) {
    paragraphs.push(current.join(joiner))
  }

  return paragraphs.length > 0 ? paragraphs : [clean]
}

function splitIntoSentences(text: string): string[] {
  const results: string[] = []
  let start = 0
  let i = 0

  while (i < text.length) {
    const ch = text[i]!
    const isLatinEnd = ch === '.' || ch === '!' || ch === '?'
    const isCjkEnd = ch === '。' || ch === '！' || ch === '？'

    if (isCjkEnd) {
      let end = i + 1
      while (end < text.length && /[”"’'」』）)]/.test(text[end]!)) end++
      const slice = text.slice(start, end).trim()
      if (slice) results.push(slice)
      start = end
      i = end
      continue
    }

    if (isLatinEnd) {
      // Skip ellipsis like "..."
      if (ch === '.' && (text[i + 1] === '.' || text[i - 1] === '.')) {
        i++
        continue
      }

      let end = i + 1
      while (end < text.length && /[”"’')\]]/.test(text[end]!)) end++

      const nextWs = end < text.length && /\s/.test(text[end]!)
      if (nextWs) {
        let afterWs = end
        while (afterWs < text.length && /\s/.test(text[afterWs]!)) afterWs++

        // Check preceding token for abbreviations or single-letter initials (e.g., "J. R.").
        const prefix = text.slice(start, i + 1)
        const lastWordMatch = prefix.match(/([A-Za-z.]+)$/)
        const lastWord = lastWordMatch ? lastWordMatch[1]!.toLowerCase() : ''
        const isInitial = /^[a-z]\.$/.test(lastWord)
        const isAbbrev = ABBREVIATIONS.has(lastWord) || isInitial

        const nextChar = text[afterWs] || ''
        const looksLikeNewSentence = /[A-Z0-9“"‘'(\[\u4e00-\u9fff]/.test(nextChar)

        if (!isAbbrev && looksLikeNewSentence) {
          const slice = text.slice(start, end).trim()
          if (slice) results.push(slice)
          start = afterWs
          i = afterWs
          continue
        }
      }
    }

    i++
  }

  const tail = text.slice(start).trim()
  if (tail) results.push(tail)
  return results
}

/**
 * Parses blueprint text into structured headings, paragraphs, and lists.
 */
export function parseBlueprintProse(raw: string | undefined | null): BlueprintProseBlock[] {
  if (!raw || typeof raw !== 'string') return []
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  if (!normalized) return []

  const rawGroups = normalized.split(/\n\s*\n+/)
  const blocks: BlueprintProseBlock[] = []

  for (const group of rawGroups) {
    const lines = group
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)

    if (lines.length === 0) continue

    let idx = 0
    while (idx < lines.length) {
      const line = lines[idx]!

      const mdHeading = line.match(MARKDOWN_HEADING_RE)
      if (mdHeading) {
        blocks.push({ type: 'heading', text: stripOuterBold(mdHeading[1]!.trim()) })
        idx++
        continue
      }

      const boldHeading = line.match(STANDALONE_BOLD_HEADING_RE)
      if (boldHeading && lines.length > 1) {
        blocks.push({ type: 'heading', text: boldHeading[1]!.trim() })
        idx++
        continue
      }

      if (BULLET_LINE_RE.test(line)) {
        const items: string[] = []
        while (idx < lines.length && BULLET_LINE_RE.test(lines[idx]!)) {
          items.push(lines[idx]!.replace(BULLET_LINE_RE, '$1').trim())
          idx++
        }
        blocks.push({ type: 'bullet-list', items })
        continue
      }

      if (ORDERED_LINE_RE.test(line)) {
        const items: string[] = []
        while (idx < lines.length && ORDERED_LINE_RE.test(lines[idx]!)) {
          items.push(lines[idx]!.replace(ORDERED_LINE_RE, '$1').trim())
          idx++
        }
        blocks.push({ type: 'ordered-list', items })
        continue
      }

      // Check if this single line starts with an explicit label ("Act I: ..." / "**Tone:** ...")
      // when multiple single-newline lines exist; keep each labeled line as its own paragraph.
      if (lines.length > 1 && isLabeledLine(line)) {
        blocks.push({ type: 'paragraph', text: line })
        idx++
        continue
      }

      // Accumulate plain lines into a paragraph until a heading, list, or labeled line begins.
      const paraLines: string[] = [line]
      idx++
      while (
        idx < lines.length &&
        !MARKDOWN_HEADING_RE.test(lines[idx]!) &&
        !STANDALONE_BOLD_HEADING_RE.test(lines[idx]!) &&
        !BULLET_LINE_RE.test(lines[idx]!) &&
        !ORDERED_LINE_RE.test(lines[idx]!) &&
        !isLabeledLine(lines[idx]!)
      ) {
        paraLines.push(lines[idx]!)
        idx++
      }

      const joined = paraLines.join(' ').replace(/\s{2,}/g, ' ').trim()
      if (!joined) continue

      const chunks = splitDenseParagraph(joined)
      for (const chunk of chunks) {
        blocks.push({ type: 'paragraph', text: chunk })
      }
    }
  }

  return blocks
}

function stripOuterBold(text: string): string {
  return text.replace(/^\*\*(.+)\*\*$/, '$1').trim()
}

function isLabeledLine(line: string): boolean {
  if (/^\*\*[^*]{2,40}\*\*:\s+\S/.test(line)) return true
  const match = line.match(/^([A-Z][A-Za-z0-9 /&'-]{1,28}):\s+\S/)
  if (!match) return false
  const label = match[1]!.toLowerCase()
  return !label.startsWith('http')
}

/**
 * Parses safe inline formatting (`**bold**`, `*italic*`, and leading `Label:`)
 * into typed text runs for React rendering without HTML injection.
 */
export function parseInlineProseRuns(text: string): BlueprintInlineRun[] {
  if (!text) return []

  // First check if the paragraph has no markdown bold yet but starts with a clear "Label: " prefix
  let source = text
  const leadingLabelRuns: BlueprintInlineRun[] = []
  if (!source.startsWith('**')) {
    const leadMatch = source.match(/^([A-Z][A-Za-z0-9 /&'-]{1,28}:)(\s+[\s\S]+)$/)
    if (leadMatch && !leadMatch[1]!.toLowerCase().startsWith('http')) {
      leadingLabelRuns.push({ type: 'strong', text: leadMatch[1]! })
      source = leadMatch[2]!
    }
  }

  const runs: BlueprintInlineRun[] = [...leadingLabelRuns]
  const tokenRe = /(\*\*[^*]+\*\*|__[^_]+__|(?<!\*)\*[^*\n]+\*(?!\*))/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = tokenRe.exec(source)) !== null) {
    if (match.index > lastIndex) {
      runs.push({ type: 'text', text: source.slice(lastIndex, match.index) })
    }
    const token = match[0]!
    if (token.startsWith('**') && token.endsWith('**')) {
      runs.push({ type: 'strong', text: token.slice(2, -2) })
    } else if (token.startsWith('__') && token.endsWith('__')) {
      runs.push({ type: 'strong', text: token.slice(2, -2) })
    } else if (token.startsWith('*') && token.endsWith('*')) {
      runs.push({ type: 'em', text: token.slice(1, -1) })
    } else {
      runs.push({ type: 'text', text: token })
    }
    lastIndex = match.index + token.length
  }

  if (lastIndex < source.length) {
    runs.push({ type: 'text', text: source.slice(lastIndex) })
  }

  return runs
}
