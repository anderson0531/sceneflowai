/**
 * Pure formatting helpers for Blueprint chapters / story beats.
 * Prevents redundant chapter numbers (e.g. "Ch. 1 · 1. The Hidden Load")
 * in both visual storyboard cards and spoken narration audio.
 */

const LEADING_CHAPTER_PREFIX_RE =
  /^\s*(?:(?:chapter|ch\.?|beat|scene|part|act)\s*\d+\s*(?:[:.\-–—|]+|\s+)|\d+\s*[:.\-–—|)\]]\s*)/i

/**
 * Strips redundant leading chapter/beat numbering from a beat title when a
 * dedicated chapter index badge is already displayed alongside it.
 *
 * Examples:
 * - "1. The Hidden Load" -> "The Hidden Load"
 * - "Chapter 2: Blood on the Lines" -> "Blood on the Lines"
 * - "Ch. 3 — The Utilitarian Mandate" -> "The Utilitarian Mandate"
 * - "The Hidden Load" -> "The Hidden Load"
 * - "Chapter 1" -> "Chapter 1" (never returns empty string when input is non-empty)
 */
export function stripLeadingChapterNumber(title: string | undefined | null): string {
  if (typeof title !== 'string') return ''
  const trimmed = title.trim()
  if (!trimmed) return ''

  let cleaned = trimmed
  // Strip up to two chained prefixes (e.g. "Chapter 1: 1. The Hidden Load")
  for (let pass = 0; pass < 2; pass++) {
    const next = cleaned.replace(LEADING_CHAPTER_PREFIX_RE, '').trim()
    if (!next || next === cleaned) break
    cleaned = next
  }

  return cleaned || trimmed
}

/**
 * Formats a 0-based beat index as a zero-padded chapter number ("01", "02", ...).
 */
export function formatChapterNumber(index: number): string {
  const safe = Number.isFinite(index) && index >= 0 ? Math.floor(index) + 1 : 1
  return String(safe).padStart(2, '0')
}
