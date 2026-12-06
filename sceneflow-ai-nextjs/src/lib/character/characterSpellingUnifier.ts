/**
 * Character Spelling Detection & One-Click Unification Engine
 *
 * Scans both the Cast Library (`visionPhase.characters`) and every script scene
 * (dialogue speakers, scene cast tags, beats, castInFrame, sceneDirection, audio)
 * to detect inconsistent character spellings (e.g. "Marcus Thorne" vs "MARCUS",
 * "MARCUS THORNE", "Markus Thorne") and unify them atomically in a single pass.
 */

import {
  extractSamePersonAgeStage,
  stripScreenplayDeliveryAnnotations,
} from './ageStageContinuity'
import { generateAliases, toCanonicalName } from './canonical'

export type CharacterSpellingMatchReason =
  | 'case_or_format'
  | 'short_name_or_alias'
  | 'close_spelling'
  | 'duplicate_card'

export interface CharacterSpellingVariant {
  /** Exact raw spelling observed (delivery tags like (V.O.) stripped). */
  rawName: string
  /** Canonical normalized version of `rawName`. */
  canonicalName: string
  /** Cast Library character IDs whose `name` matches this raw spelling. */
  characterIds: string[]
  /** Whether at least one Cast Library card uses this exact spelling. */
  isLibraryCard: boolean
  hasPortrait: boolean
  hasVoice: boolean
  /** Sorted 1-based scene numbers where this spelling appears. */
  sceneNumbers: number[]
  /** Number of dialogue lines attributed to this spelling. */
  dialogueCount: number
  /** Number of scene cast tags / beat references using this spelling. */
  sceneCastCount: number
  /** Total occurrences across dialogue + cast/beat refs + library cards. */
  totalOccurrences: number
}

export interface CharacterSpellingGroup {
  /** Stable key for UI state. */
  groupKey: string
  /** Recommended canonical name to standardize all variants to. */
  recommendedCanonicalName: string
  /** Recommended Cast Library character ID to keep (if one exists in the group). */
  recommendedPrimaryCharId?: string
  /** All distinct spelling variants belonging to this character cluster. */
  variants: CharacterSpellingVariant[]
  /** Extra Cast Library card IDs in this group that would be merged into primary. */
  duplicateLibraryCardIds: string[]
  /** Sorted unique 1-based scene numbers affected by non-canonical variants. */
  affectedSceneNumbers: number[]
  /** Total occurrences of non-canonical variants across scenes & cards. */
  variantOccurrenceCount: number
  /** Primary reason these spellings were grouped together. */
  matchReason: CharacterSpellingMatchReason
}

export interface CharacterSpellingAudit {
  /** Auto-detected groups with inconsistent spellings or duplicate Cast cards. */
  groups: CharacterSpellingGroup[]
  /** Every distinct character spelling observed across Cast Library and scenes. */
  allObservedNames: CharacterSpellingVariant[]
  /** Total count of non-canonical variants / duplicate cards needing cleanup. */
  issueCount: number
}

export interface CharacterSpellingUnification {
  /** Canonical name to standardize every selected variant to (e.g. "Marcus Thorne"). */
  targetName: string
  /** Optional Cast Library character ID to keep as the canonical record. */
  targetCharacterId?: string
  /** Raw variant spellings to rewrite to `targetName` (e.g. ["MARCUS", "MARCUS THORNE"]). */
  variantNames: string[]
  /** Optional duplicate Cast Library character IDs to merge into the target card and remove. */
  mergeCharacterIds?: string[]
  /**
   * When true, also standardize whole-word occurrences inside scene prose
   * (`action`, `visualDescription`, `narration`, beat descriptions).
   */
  replaceInActionText?: boolean
}

export interface CharacterSpellingUnificationSummary {
  groupsApplied: number
  charactersMerged: number
  scenesUpdated: number
  dialogueLinesUpdated: number
  sceneCastEntriesUpdated: number
  beatRefsUpdated: number
  audioEntriesUpdated: number
  proseReplacements: number
}

const SYSTEM_SPEAKER_CANONICAL_NAMES = new Set([
  'narrator',
  'v.o.',
  'vo',
  'o.s.',
  'os',
  'o.c.',
  'oc',
  'voiceover',
  'voice over',
  'voice-over',
  'announcer',
  'system',
])

const TITLE_PREFIX_SET = new Set([
  'dr',
  'dr.',
  'doctor',
  'prof',
  'prof.',
  'professor',
  'mr',
  'mr.',
  'mrs',
  'mrs.',
  'ms',
  'ms.',
  'miss',
  'sir',
  'rev',
  'rev.',
  'reverend',
  'capt',
  'capt.',
  'captain',
  'sgt',
  'sgt.',
  'sergeant',
  'lt',
  'lt.',
  'lieutenant',
  'col',
  'col.',
  'colonel',
  'gen',
  'gen.',
  'general',
  'det',
  'det.',
  'detective',
  'officer',
  'agent',
  'judge',
  'sen',
  'sen.',
  'senator',
])

/**
 * Split screenplay delivery suffixes like `(V.O.)`, `(O.S.)`, `(CONT'D)` off a speaker label
 * while preserving age/era qualifiers like `(Age 16)` in `base`.
 */
export function splitSpeakerDeliverySuffix(raw: string): {
  base: string
  suffix: string
} {
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (!trimmed) return { base: '', suffix: '' }

  const base = stripScreenplayDeliveryAnnotations(trimmed)
  if (!base || base === trimmed) {
    return { base: trimmed, suffix: '' }
  }

  // Extract trailing delivery annotations preserved from the original string
  const strippedTail = trimmed.slice(base.length).trim()
  const suffix = strippedTail ? ` ${strippedTail}` : ''
  return { base, suffix }
}

function isNarratorOrSystemName(rawName: string, charType?: string): boolean {
  if (charType === 'narrator' || charType === 'description') return true
  const canonical = toCanonicalName(rawName).toLowerCase()
  if (!canonical) return true
  return SYSTEM_SPEAKER_CANONICAL_NAMES.has(canonical)
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function isAllCapsWord(value: string): boolean {
  return /[A-Z]/.test(value) && value === value.toUpperCase() && value !== value.toLowerCase()
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0
  if (a.length === 0) return b.length
  if (b.length === 0) return a.length

  const prev = new Array<number>(b.length + 1)
  const curr = new Array<number>(b.length + 1)
  for (let j = 0; j <= b.length; j++) prev[j] = j

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j]
  }
  return prev[b.length]
}

function meaningfulTokens(canonicalName: string): string[] {
  return canonicalName
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, ''))
    .filter((t) => t.length > 0 && !TITLE_PREFIX_SET.has(t))
}

function hasIncompatibleAgeStages(nameA: string, nameB: string): boolean {
  const stageA = extractSamePersonAgeStage(nameA)
  const stageB = extractSamePersonAgeStage(nameB)
  if (!stageA.isAgeVariant && !stageB.isAgeVariant) return false
  if (stageA.isAgeVariant !== stageB.isAgeVariant) return true
  if (stageA.numericAge !== undefined && stageB.numericAge !== undefined) {
    return stageA.numericAge !== stageB.numericAge
  }
  return (stageA.ageStageLabel || '').toLowerCase() !== (stageB.ageStageLabel || '').toLowerCase()
}

function areCloseSpellings(canonA: string, canonB: string): boolean {
  if (hasIncompatibleAgeStages(canonA, canonB)) return false
  const a = canonA.toLowerCase()
  const b = canonB.toLowerCase()
  if (a === b) return false

  const tokensA = meaningfulTokens(canonA)
  const tokensB = meaningfulTokens(canonB)
  if (tokensA.length === 0 || tokensB.length === 0) return false

  // Single-word typo: require >= 5 chars and edit distance === 1 (e.g. "Markus" <-> "Marcus")
  if (tokensA.length === 1 && tokensB.length === 1) {
    const wa = tokensA[0]
    const wb = tokensB[0]
    if (Math.min(wa.length, wb.length) < 5) return false
    return levenshteinDistance(wa, wb) === 1
  }

  // Multi-word close spelling (e.g. "Marcus Thorn" <-> "Marcus Thorne", "Markus Thorne" <-> "Marcus Thorne")
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    const joinedA = tokensA.join(' ')
    const joinedB = tokensB.join(' ')
    const dist = levenshteinDistance(joinedA, joinedB)
    const maxLen = Math.max(joinedA.length, joinedB.length)
    if (dist <= 2 && maxLen >= 7) {
      const sharesFirstOrLast =
        tokensA[0] === tokensB[0] ||
        tokensA[tokensA.length - 1] === tokensB[tokensB.length - 1]
      if (sharesFirstOrLast || 1 - dist / maxLen >= 0.85) {
        return true
      }
    }
  }

  return false
}

function pickRecommendedVariant(variants: CharacterSpellingVariant[]): CharacterSpellingVariant {
  return [...variants].sort((a, b) => {
    // 1. Prefer Cast Library cards
    if (a.isLibraryCard !== b.isLibraryCard) return a.isLibraryCard ? -1 : 1
    // 2. Prefer cards with a portrait
    if (a.hasPortrait !== b.hasPortrait) return a.hasPortrait ? -1 : 1
    // 3. Prefer cards with voice assigned
    if (a.hasVoice !== b.hasVoice) return a.hasVoice ? -1 : 1
    // 4. Prefer proper case over ALL CAPS
    const aAllCaps = isAllCapsWord(a.rawName)
    const bAllCaps = isAllCapsWord(b.rawName)
    if (aAllCaps !== bAllCaps) return aAllCaps ? 1 : -1
    // 5. Prefer fuller names (more meaningful words, then longer)
    const aWords = meaningfulTokens(a.canonicalName).length
    const bWords = meaningfulTokens(b.canonicalName).length
    if (aWords !== bWords) return bWords - aWords
    if (a.canonicalName.length !== b.canonicalName.length) {
      return b.canonicalName.length - a.canonicalName.length
    }
    // 6. Prefer more occurrences
    if (a.totalOccurrences !== b.totalOccurrences) {
      return b.totalOccurrences - a.totalOccurrences
    }
    return a.rawName.localeCompare(b.rawName)
  })[0]!
}

/**
 * Scan Cast Library characters and all script scenes for character spelling
 * variants and duplicate Cast cards.
 */
export function detectCharacterSpellingIssues(
  characters: any[] = [],
  scenes: any[] = []
): CharacterSpellingAudit {
  const safeChars = Array.isArray(characters) ? characters : []
  const safeScenes = Array.isArray(scenes) ? scenes : []

  interface MutableVariant {
    rawName: string
    canonicalName: string
    characterIds: Set<string>
    isLibraryCard: boolean
    hasPortrait: boolean
    hasVoice: boolean
    sceneNumbers: Set<number>
    dialogueCount: number
    sceneCastCount: number
    explicitAliases: Set<string>
  }

  const byRawName = new Map<string, MutableVariant>()

  const getOrCreate = (rawInput: string): MutableVariant | null => {
    const { base } = splitSpeakerDeliverySuffix(rawInput)
    const cleaned = base.replace(/\s+/g, ' ').trim()
    if (!cleaned || isNarratorOrSystemName(cleaned)) return null

    let entry = byRawName.get(cleaned)
    if (!entry) {
      entry = {
        rawName: cleaned,
        canonicalName: toCanonicalName(cleaned),
        characterIds: new Set(),
        isLibraryCard: false,
        hasPortrait: false,
        hasVoice: false,
        sceneNumbers: new Set(),
        dialogueCount: 0,
        sceneCastCount: 0,
        explicitAliases: new Set(),
      }
      byRawName.set(cleaned, entry)
    }
    return entry
  }

  // 1. Collect Cast Library entries
  for (const char of safeChars) {
    if (!char || isNarratorOrSystemName(char.name || '', char.type)) continue
    const entry = getOrCreate(char.name)
    if (!entry) continue
    entry.isLibraryCard = true
    if (char.id) entry.characterIds.add(String(char.id))
    if (char.referenceImage || char.imageUrl) entry.hasPortrait = true
    if (char.voiceConfig?.voiceId || char.voiceConfig?.voiceName) entry.hasVoice = true
    if (Array.isArray(char.aliases)) {
      for (const alias of char.aliases) {
        if (typeof alias === 'string' && alias.trim()) {
          entry.explicitAliases.add(toCanonicalName(alias).toLowerCase())
        }
      }
    }
  }

  // 2. Collect scene dialogue speakers, scene.characters, beats, and sceneDirection
  safeScenes.forEach((scene, sceneIdx) => {
    if (!scene || typeof scene !== 'object') return
    const sceneNumber = sceneIdx + 1

    if (Array.isArray(scene.dialogue)) {
      for (const line of scene.dialogue) {
        if (!line || typeof line !== 'object') continue
        if (line.kind === 'narration') continue
        const raw = typeof line.character === 'string' ? line.character : ''
        const entry = getOrCreate(raw)
        if (entry) {
          entry.dialogueCount += 1
          entry.sceneNumbers.add(sceneNumber)
        }
      }
    }

    if (Array.isArray(scene.characters)) {
      for (const item of scene.characters) {
        const raw =
          typeof item === 'string'
            ? item
            : item && typeof item === 'object' && typeof item.name === 'string'
              ? item.name
              : ''
        const entry = getOrCreate(raw)
        if (entry) {
          entry.sceneCastCount += 1
          entry.sceneNumbers.add(sceneNumber)
        }
      }
    }

    if (Array.isArray(scene.beats)) {
      for (const beat of scene.beats) {
        if (!beat || typeof beat !== 'object') continue
        for (const field of [beat.character, beat.speaker]) {
          if (typeof field === 'string' && field.trim()) {
            const entry = getOrCreate(field)
            if (entry) {
              entry.sceneCastCount += 1
              entry.sceneNumbers.add(sceneNumber)
            }
          }
        }
        const castInFrame = beat.beatDirection?.castInFrame
        if (Array.isArray(castInFrame)) {
          for (const castName of castInFrame) {
            if (typeof castName === 'string' && castName.trim()) {
              const entry = getOrCreate(castName)
              if (entry) {
                entry.sceneCastCount += 1
                entry.sceneNumbers.add(sceneNumber)
              }
            }
          }
        }
      }
    }

    const talentChars = scene.sceneDirection?.talent?.characters
    if (Array.isArray(talentChars)) {
      for (const item of talentChars) {
        const raw =
          typeof item === 'string'
            ? item
            : item && typeof item === 'object' && typeof item.name === 'string'
              ? item.name
              : ''
        const entry = getOrCreate(raw)
        if (entry) {
          entry.sceneCastCount += 1
          entry.sceneNumbers.add(sceneNumber)
        }
      }
    }
  })

  const variants: CharacterSpellingVariant[] = Array.from(byRawName.values())
    .map((m) => ({
      rawName: m.rawName,
      canonicalName: m.canonicalName,
      characterIds: Array.from(m.characterIds),
      isLibraryCard: m.isLibraryCard,
      hasPortrait: m.hasPortrait,
      hasVoice: m.hasVoice,
      sceneNumbers: Array.from(m.sceneNumbers).sort((a, b) => a - b),
      dialogueCount: m.dialogueCount,
      sceneCastCount: m.sceneCastCount,
      totalOccurrences: m.dialogueCount + m.sceneCastCount + m.characterIds.size,
    }))
    .sort((a, b) => {
      if (a.isLibraryCard !== b.isLibraryCard) return a.isLibraryCard ? -1 : 1
      if (b.totalOccurrences !== a.totalOccurrences) return b.totalOccurrences - a.totalOccurrences
      return a.rawName.localeCompare(b.rawName)
    })

  // Step A: Group by exact canonical name first (case/punctuation/quotes differences)
  const canonicalBuckets = new Map<string, CharacterSpellingVariant[]>()
  for (const v of variants) {
    const key = v.canonicalName.toLowerCase()
    const bucket = canonicalBuckets.get(key)
    if (bucket) bucket.push(v)
    else canonicalBuckets.set(key, [v])
  }

  const bucketKeys = Array.from(canonicalBuckets.keys())
  const parent = new Map<string, string>()
  const reasonByEdge = new Map<string, CharacterSpellingMatchReason>()
  for (const k of bucketKeys) parent.set(k, k)

  const findRoot = (k: string): string => {
    let cur = k
    while (parent.get(cur) !== cur) {
      cur = parent.get(cur)!
    }
    let path = k
    while (parent.get(path) !== cur) {
      const next = parent.get(path)!
      parent.set(path, cur)
      path = next
    }
    return cur
  }

  const union = (a: string, b: string, reason: CharacterSpellingMatchReason) => {
    const ra = findRoot(a)
    const rb = findRoot(b)
    if (ra === rb) return
    parent.set(rb, ra)
    reasonByEdge.set(ra, reason)
  }

  // Representative canonical display name per bucket
  const canonicalDisplay = new Map<string, string>()
  for (const [key, list] of canonicalBuckets.entries()) {
    canonicalDisplay.set(key, list[0]!.canonicalName)
  }

  // Step B: Merge title-variant full names & close spellings (2+ tokens or 5+ char typos)
  // before handling single-token short names so short names never bridge two distinct people.
  for (let i = 0; i < bucketKeys.length; i++) {
    for (let j = i + 1; j < bucketKeys.length; j++) {
      const keyA = bucketKeys[i]!
      const keyB = bucketKeys[j]!
      const nameA = canonicalDisplay.get(keyA)!
      const nameB = canonicalDisplay.get(keyB)!

      if (hasIncompatibleAgeStages(nameA, nameB)) continue

      const tokensA = meaningfulTokens(nameA)
      const tokensB = meaningfulTokens(nameB)

      // Title difference only: e.g. "Dr. Marcus Thorne" vs "Marcus Thorne"
      if (
        tokensA.length >= 2 &&
        tokensA.length === tokensB.length &&
        tokensA.every((t, idx) => t === tokensB[idx])
      ) {
        union(keyA, keyB, 'short_name_or_alias')
        continue
      }

      // Close spelling / typo: e.g. "Markus Thorne" vs "Marcus Thorne", "Marcus Thorn" vs "Marcus Thorne"
      if (areCloseSpellings(nameA, nameB)) {
        union(keyA, keyB, 'close_spelling')
      }
    }
  }

  // Step C: Attach single-token short names (e.g. "MARCUS" / "Marcus" / "Thorne") to a
  // multi-token cluster ONLY when unambiguously matching exactly ONE multi-token cluster.
  const multiTokenClusters = new Map<string, { canonicalNames: Set<string>; aliases: Set<string> }>()
  for (const key of bucketKeys) {
    const name = canonicalDisplay.get(key)!
    if (meaningfulTokens(name).length < 2) continue
    if (extractSamePersonAgeStage(name).isAgeVariant) continue

    const root = findRoot(key)
    let info = multiTokenClusters.get(root)
    if (!info) {
      info = { canonicalNames: new Set(), aliases: new Set() }
      multiTokenClusters.set(root, info)
    }
    info.canonicalNames.add(name)
    for (const alias of generateAliases(name)) {
      info.aliases.add(toCanonicalName(alias).toLowerCase())
    }
    // Include stored aliases from Cast Library cards in this bucket
    for (const variant of canonicalBuckets.get(key) || []) {
      const mut = byRawName.get(variant.rawName)
      if (mut) {
        for (const alias of mut.explicitAliases) info.aliases.add(alias)
      }
    }
  }

  for (const key of bucketKeys) {
    const name = canonicalDisplay.get(key)!
    const tokens = meaningfulTokens(name)
    if (tokens.length !== 1) continue
    if (extractSamePersonAgeStage(name).isAgeVariant) continue

    const tokenLower = tokens[0]!
    const matchingRoots = new Set<string>()
    for (const [root, info] of multiTokenClusters.entries()) {
      if (info.aliases.has(key) || info.aliases.has(tokenLower)) {
        matchingRoots.add(root)
      }
    }

    // Only auto-group when exactly ONE full-name character matches this short name
    if (matchingRoots.size === 1) {
      const onlyRoot = Array.from(matchingRoots)[0]!
      union(onlyRoot, key, 'short_name_or_alias')
    }
  }

  // Step D: Assemble final CharacterSpellingGroup list
  const clusterVariants = new Map<string, CharacterSpellingVariant[]>()
  for (const key of bucketKeys) {
    const root = findRoot(key)
    const list = clusterVariants.get(root) ?? []
    list.push(...(canonicalBuckets.get(key) || []))
    clusterVariants.set(root, list)
  }

  const groups: CharacterSpellingGroup[] = []
  let issueCount = 0

  for (const [root, members] of clusterVariants.entries()) {
    const allCardIds = members.flatMap((m) => m.characterIds)
    const hasMultipleSpellings = members.length > 1
    const hasDuplicateCards = allCardIds.length > 1
    if (!hasMultipleSpellings && !hasDuplicateCards) continue

    const primary = pickRecommendedVariant(members)
    const recommendedCanonicalName = isAllCapsWord(primary.rawName)
      ? primary.canonicalName
      : primary.rawName
    const recommendedPrimaryCharId = primary.characterIds[0]

    const duplicateLibraryCardIds = allCardIds.filter((id) => id !== recommendedPrimaryCharId)
    const nonCanonicalVariants = members.filter(
      (m) => m.rawName !== recommendedCanonicalName
    )
    const affectedSceneSet = new Set<number>()
    let variantOccurrenceCount = 0
    for (const v of nonCanonicalVariants) {
      for (const s of v.sceneNumbers) affectedSceneSet.add(s)
      variantOccurrenceCount += v.dialogueCount + v.sceneCastCount
    }
    if (duplicateLibraryCardIds.length > 0 && affectedSceneSet.size === 0) {
      for (const m of members) {
        for (const s of m.sceneNumbers) affectedSceneSet.add(s)
      }
    }

    // Determine primary reason
    let matchReason: CharacterSpellingMatchReason = reasonByEdge.get(root) ?? 'case_or_format'
    if (!hasMultipleSpellings && hasDuplicateCards) {
      matchReason = 'duplicate_card'
    } else if (hasMultipleSpellings && !reasonByEdge.has(root)) {
      matchReason = 'case_or_format'
    }

    // Sort members with recommended primary first
    const orderedMembers = [...members].sort((a, b) => {
      if (a.rawName === primary.rawName) return -1
      if (b.rawName === primary.rawName) return 1
      return b.totalOccurrences - a.totalOccurrences || a.rawName.localeCompare(b.rawName)
    })

    groups.push({
      groupKey: root,
      recommendedCanonicalName,
      recommendedPrimaryCharId,
      variants: orderedMembers,
      duplicateLibraryCardIds,
      affectedSceneNumbers: Array.from(affectedSceneSet).sort((a, b) => a - b),
      variantOccurrenceCount,
      matchReason,
    })

    issueCount += Math.max(nonCanonicalVariants.length, duplicateLibraryCardIds.length)
  }

  groups.sort((a, b) => {
    // Duplicate cards first, then highest occurrence count
    if (a.duplicateLibraryCardIds.length !== b.duplicateLibraryCardIds.length) {
      return b.duplicateLibraryCardIds.length - a.duplicateLibraryCardIds.length
    }
    return b.variantOccurrenceCount - a.variantOccurrenceCount
  })

  return {
    groups,
    allObservedNames: variants,
    issueCount,
  }
}

/**
 * Safely replace variant spellings inside scene prose (`action`, `visualDescription`,
 * `narration`, beat descriptions) without double-replacing text that already
 * contains `targetName` (e.g., replacing "MARCUS" -> "Marcus Thorne" will never
 * turn "Marcus Thorne" into "Marcus Thorne Thorne").
 */
export function replaceCharacterSpellingsInProse(
  text: string,
  targetName: string,
  variantNames: string[]
): { text: string; replacements: number } {
  if (!text || !targetName.trim() || variantNames.length === 0) {
    return { text, replacements: 0 }
  }

  const cleanTarget = targetName.trim()
  const candidates = variantNames
    .map((v) => v.trim())
    .filter((v) => v.length >= 2 && v !== cleanTarget)
    .sort((a, b) => b.length - a.length)

  if (candidates.length === 0) {
    return { text, replacements: 0 }
  }

  // 1. Mask existing occurrences of `cleanTarget` (case-insensitive) so short variants
  //    inside an already-correct full name are never double-expanded.
  const placeholders: string[] = []
  const targetRegex = new RegExp(`\\b${escapeRegExp(cleanTarget)}\\b`, 'gi')
  let working = text.replace(targetRegex, (matched) => {
    const token = `__SF_CHAR_MASK_${placeholders.length}__`
    // Standardize casing of full-name matches like "MARCUS THORNE" -> "Marcus Thorne"
    if (matched !== cleanTarget && isAllCapsWord(matched)) {
      placeholders.push(cleanTarget)
    } else {
      placeholders.push(matched)
    }
    return token
  })

  let replacements = 0
  // Count any ALL-CAPS full-name normalizations we already captured in placeholders
  let idx = 0
  text.replace(targetRegex, (matched) => {
    if (placeholders[idx] !== matched) replacements += 1
    idx += 1
    return matched
  })

  // 2. Replace each variant spelling using word boundaries.
  //    For single-word ALL-CAPS variants (e.g. "MARCUS"), match case-sensitively so
  //    natural prose references ("Marcus nodded") stay clean unless explicitly listed
  //    in mixed case.
  for (const variant of candidates) {
    const isSingleWordAllCaps =
      isAllCapsWord(variant) && meaningfulTokens(toCanonicalName(variant)).length === 1
    const flags = isSingleWordAllCaps ? 'g' : 'gi'
    const re = new RegExp(`\\b${escapeRegExp(variant)}\\b`, flags)
    working = working.replace(re, (matched) => {
      if (matched === cleanTarget) return matched
      replacements += 1
      return cleanTarget
    })
  }

  // 3. Restore masked occurrences
  const restored = working.replace(
    /__SF_CHAR_MASK_(\d+)__/g,
    (_, num) => placeholders[Number(num)] ?? cleanTarget
  )

  return { text: restored, replacements }
}

/**
 * Atomically apply one or more character spelling unifications across Cast Library
 * characters and all script scenes (dialogue, scene.characters, beats, castInFrame,
 * referenceSelection, dialogueAudio, sceneDirection, and optional prose fields).
 */
export function applyCharacterSpellingUnifications<
  TChar extends Record<string, any> = Record<string, any>,
  TScene extends Record<string, any> = Record<string, any>,
>(
  characters: TChar[],
  scenes: TScene[],
  unifications: CharacterSpellingUnification[]
): {
  characters: TChar[]
  scenes: TScene[]
  summary: CharacterSpellingUnificationSummary
} {
  let nextCharacters: TChar[] = Array.isArray(characters) ? characters.map((c) => ({ ...c })) : []
  let nextScenes: TScene[] = Array.isArray(scenes) ? [...scenes] : []

  const summary: CharacterSpellingUnificationSummary = {
    groupsApplied: 0,
    charactersMerged: 0,
    scenesUpdated: 0,
    dialogueLinesUpdated: 0,
    sceneCastEntriesUpdated: 0,
    beatRefsUpdated: 0,
    audioEntriesUpdated: 0,
    proseReplacements: 0,
  }

  const touchedSceneIndices = new Set<number>()

  for (const unification of unifications) {
    const cleanTargetName = unification.targetName.trim()
    if (!cleanTargetName) continue

    const targetCanonicalLower = toCanonicalName(cleanTargetName).toLowerCase()
    const mergeIdSet = new Set<string>(
      (unification.mergeCharacterIds || [])
        .map((id) => String(id).trim())
        .filter((id) => id && id !== unification.targetCharacterId)
    )

    // Build exact & canonical match sets for variants
    const variantRawSet = new Set<string>()
    const variantRawLowerSet = new Set<string>()
    for (const v of unification.variantNames || []) {
      const { base } = splitSpeakerDeliverySuffix(v)
      const trimmed = base.replace(/\s+/g, ' ').trim()
      if (!trimmed) continue
      variantRawSet.add(trimmed)
      variantRawLowerSet.add(trimmed.toLowerCase())
    }

    // Include names of any merged duplicate library cards
    const mergedCards = nextCharacters.filter((c) => c?.id && mergeIdSet.has(String(c.id)))
    for (const dup of mergedCards) {
      if (typeof dup.name === 'string' && dup.name.trim()) {
        variantRawSet.add(dup.name.trim())
        variantRawLowerSet.add(dup.name.trim().toLowerCase())
      }
    }

    // Locate target Cast Library character (if present)
    let targetChar =
      (unification.targetCharacterId
        ? nextCharacters.find((c) => String(c.id) === String(unification.targetCharacterId))
        : undefined) ??
      nextCharacters.find(
        (c) =>
          !mergeIdSet.has(String(c.id)) &&
          typeof c.name === 'string' &&
          toCanonicalName(c.name).toLowerCase() === targetCanonicalLower
      )

    if (targetChar) {
      const previousName = typeof targetChar.name === 'string' ? targetChar.name.trim() : ''
      if (previousName && previousName !== cleanTargetName) {
        variantRawSet.add(previousName)
        variantRawLowerSet.add(previousName.toLowerCase())
      }

      // Merge useful fields from duplicate cards into primary card
      const existingAliases = new Set<string>(
        Array.isArray(targetChar.aliases)
          ? targetChar.aliases.filter((a: unknown): a is string => typeof a === 'string' && !!a.trim())
          : []
      )
      for (const variant of variantRawSet) {
        if (variant !== cleanTargetName) existingAliases.add(variant)
      }

      let mergedWardrobes = Array.isArray(targetChar.wardrobes) ? [...targetChar.wardrobes] : []
      let mergedRefImage = targetChar.referenceImage
      let mergedVoiceConfig = targetChar.voiceConfig
      let mergedEdgeVoice = targetChar.edgeVoiceConfig
      let mergedAppearance = targetChar.appearance
      let mergedDescription = targetChar.description
      let mergedCastingBrief = targetChar.castingBrief

      for (const dup of mergedCards) {
        if (!mergedRefImage && dup.referenceImage) mergedRefImage = dup.referenceImage
        if (!mergedVoiceConfig?.voiceId && dup.voiceConfig?.voiceId) {
          mergedVoiceConfig = dup.voiceConfig
        }
        if (!mergedEdgeVoice && dup.edgeVoiceConfig) mergedEdgeVoice = dup.edgeVoiceConfig
        if (!mergedAppearance && dup.appearance) mergedAppearance = dup.appearance
        if (!mergedDescription && dup.description) mergedDescription = dup.description
        if (!mergedCastingBrief && dup.castingBrief) mergedCastingBrief = dup.castingBrief
        if (Array.isArray(dup.aliases)) {
          for (const a of dup.aliases) {
            if (typeof a === 'string' && a.trim() && a.trim() !== cleanTargetName) {
              existingAliases.add(a.trim())
            }
          }
        }
        if (Array.isArray(dup.wardrobes)) {
          const seenWardrobeKeys = new Set(
            mergedWardrobes.map((w: any) => String(w?.id || w?.name || '').toLowerCase())
          )
          for (const w of dup.wardrobes) {
            const key = String(w?.id || w?.name || '').toLowerCase()
            if (key && !seenWardrobeKeys.has(key)) {
              seenWardrobeKeys.add(key)
              mergedWardrobes.push(w)
            }
          }
        }
      }

      const updatedPrimary = {
        ...targetChar,
        name: cleanTargetName,
        ...(existingAliases.size > 0 ? { aliases: Array.from(existingAliases) } : {}),
        ...(mergedRefImage !== undefined ? { referenceImage: mergedRefImage } : {}),
        ...(mergedVoiceConfig !== undefined ? { voiceConfig: mergedVoiceConfig } : {}),
        ...(mergedEdgeVoice !== undefined ? { edgeVoiceConfig: mergedEdgeVoice } : {}),
        ...(mergedAppearance !== undefined ? { appearance: mergedAppearance } : {}),
        ...(mergedDescription !== undefined ? { description: mergedDescription } : {}),
        ...(mergedCastingBrief !== undefined ? { castingBrief: mergedCastingBrief } : {}),
        ...(mergedWardrobes.length > 0 ? { wardrobes: mergedWardrobes } : {}),
      } as TChar

      const primaryId = targetChar.id
      nextCharacters = nextCharacters
        .filter((c) => !mergeIdSet.has(String(c.id)))
        .map((c) => (c.id === primaryId ? updatedPrimary : c))
      targetChar = updatedPrimary
      summary.charactersMerged += mergedCards.length
    }

    const targetCharId = targetChar?.id ? String(targetChar.id) : unification.targetCharacterId

    const matchesVariantName = (rawInput: unknown): { matched: boolean; suffix: string } => {
      if (typeof rawInput !== 'string' || !rawInput.trim()) {
        return { matched: false, suffix: '' }
      }
      const { base, suffix } = splitSpeakerDeliverySuffix(rawInput)
      const cleaned = base.replace(/\s+/g, ' ').trim()
      if (!cleaned) return { matched: false, suffix: '' }
      if (cleaned === cleanTargetName) {
        return { matched: false, suffix }
      }
      if (variantRawSet.has(cleaned) || variantRawLowerSet.has(cleaned.toLowerCase())) {
        return { matched: true, suffix }
      }
      return { matched: false, suffix }
    }

    const proseVariantList = Array.from(variantRawSet).filter((v) => v !== cleanTargetName)

    // Apply across all scenes
    nextScenes = nextScenes.map((scene, sceneIdx) => {
      if (!scene || typeof scene !== 'object') return scene
      let sceneChanged = false
      const updatedScene: Record<string, any> = { ...scene }

      // 1. scene.dialogue
      if (Array.isArray(scene.dialogue)) {
        let dialogueChanged = false
        const nextDialogue = scene.dialogue.map((line: any) => {
          if (!line || typeof line !== 'object') return line
          const idMatchesMerged = Boolean(line.characterId && mergeIdSet.has(String(line.characterId)))
          const nameCheck = matchesVariantName(line.character)
          const sameAsTargetNeedsIdBind =
            Boolean(targetCharId) &&
            typeof line.character === 'string' &&
            splitSpeakerDeliverySuffix(line.character).base.trim() === cleanTargetName &&
            line.characterId !== targetCharId

          if (!idMatchesMerged && !nameCheck.matched && !sameAsTargetNeedsIdBind) {
            return line
          }

          dialogueChanged = true
          summary.dialogueLinesUpdated += 1
          return {
            ...line,
            character: `${cleanTargetName}${nameCheck.suffix}`,
            ...(targetCharId ? { characterId: targetCharId } : {}),
          }
        })
        if (dialogueChanged) {
          updatedScene.dialogue = nextDialogue
          sceneChanged = true
        }
      }

      // 2. scene.characters (rewrite + deduplicate)
      if (Array.isArray(scene.characters)) {
        let castChanged = false
        const seenKeys = new Set<string>()
        const nextCast: any[] = []
        for (const entry of scene.characters) {
          const isString = typeof entry === 'string'
          const rawName = isString
            ? entry
            : entry && typeof entry === 'object' && typeof entry.name === 'string'
              ? entry.name
              : ''
          const idMatchesMerged = Boolean(
            !isString && entry?.id && mergeIdSet.has(String(entry.id))
          )
          const nameCheck = matchesVariantName(rawName)
          let nextEntry = entry
          let effectiveName = rawName

          if (idMatchesMerged || nameCheck.matched) {
            castChanged = true
            summary.sceneCastEntriesUpdated += 1
            effectiveName = cleanTargetName
            nextEntry = isString
              ? cleanTargetName
              : {
                  ...entry,
                  name: cleanTargetName,
                  ...(targetCharId ? { id: targetCharId } : {}),
                }
          }

          const dedupeKey = toCanonicalName(effectiveName).toLowerCase()
          if (dedupeKey && seenKeys.has(dedupeKey)) {
            castChanged = true
            continue
          }
          if (dedupeKey) seenKeys.add(dedupeKey)
          nextCast.push(nextEntry)
        }
        if (castChanged) {
          updatedScene.characters = nextCast
          sceneChanged = true
        }
      }

      // 3. scene.beats
      if (Array.isArray(scene.beats)) {
        let beatsChanged = false
        const nextBeats = scene.beats.map((beat: any) => {
          if (!beat || typeof beat !== 'object') return beat
          let beatChanged = false
          const nextBeat: Record<string, any> = { ...beat }

          for (const field of ['character', 'speaker'] as const) {
            const check = matchesVariantName(beat[field])
            if (check.matched) {
              nextBeat[field] = `${cleanTargetName}${check.suffix}`
              beatChanged = true
            }
          }
          if (beat.characterId && mergeIdSet.has(String(beat.characterId)) && targetCharId) {
            nextBeat.characterId = targetCharId
            beatChanged = true
          }

          // beat.beatDirection.castInFrame
          if (Array.isArray(beat.beatDirection?.castInFrame)) {
            let castInFrameChanged = false
            const seenFrameCast = new Set<string>()
            const nextCastInFrame: string[] = []
            for (const name of beat.beatDirection.castInFrame) {
              const check = matchesVariantName(name)
              const resolved = check.matched ? cleanTargetName : name
              if (check.matched) castInFrameChanged = true
              const key = typeof resolved === 'string' ? toCanonicalName(resolved).toLowerCase() : ''
              if (key && seenFrameCast.has(key)) {
                castInFrameChanged = true
                continue
              }
              if (key) seenFrameCast.add(key)
              nextCastInFrame.push(resolved)
            }
            if (castInFrameChanged) {
              nextBeat.beatDirection = {
                ...beat.beatDirection,
                castInFrame: nextCastInFrame,
              }
              beatChanged = true
            }
          }

          // beat.referenceSelection.characterIds & characterWardrobes
          if (beat.referenceSelection && typeof beat.referenceSelection === 'object') {
            const refSel = beat.referenceSelection
            let refChanged = false
            let nextCharIds = refSel.characterIds
            let nextCharWardrobes = refSel.characterWardrobes

            if (Array.isArray(refSel.characterIds) && targetCharId) {
              const seenIds = new Set<string>()
              const mapped: string[] = []
              for (const rawId of refSel.characterIds) {
                const strId = String(rawId)
                const replaced =
                  mergeIdSet.has(strId) || matchesVariantName(strId).matched
                    ? targetCharId
                    : strId
                if (replaced !== strId) refChanged = true
                if (seenIds.has(replaced)) {
                  refChanged = true
                  continue
                }
                seenIds.add(replaced)
                mapped.push(replaced)
              }
              if (refChanged) nextCharIds = mapped
            }

            if (
              refSel.characterWardrobes &&
              typeof refSel.characterWardrobes === 'object' &&
              targetCharId
            ) {
              const remapped: Record<string, any> = {}
              for (const [k, val] of Object.entries(refSel.characterWardrobes)) {
                const nextKey =
                  mergeIdSet.has(k) || matchesVariantName(k).matched ? targetCharId : k
                if (nextKey !== k) refChanged = true
                if (!(nextKey in remapped)) {
                  remapped[nextKey] = val
                }
              }
              if (refChanged) nextCharWardrobes = remapped
            }

            if (refChanged) {
              nextBeat.referenceSelection = {
                ...refSel,
                ...(nextCharIds !== undefined ? { characterIds: nextCharIds } : {}),
                ...(nextCharWardrobes !== undefined ? { characterWardrobes: nextCharWardrobes } : {}),
              }
              beatChanged = true
            }
          }

          // Optional prose replacement inside beat descriptions
          if (unification.replaceInActionText && proseVariantList.length > 0) {
            for (const field of ['actionDescription', 'visualDescription'] as const) {
              if (typeof beat[field] === 'string' && beat[field].trim()) {
                const res = replaceCharacterSpellingsInProse(
                  beat[field],
                  cleanTargetName,
                  proseVariantList
                )
                if (res.replacements > 0) {
                  nextBeat[field] = res.text
                  summary.proseReplacements += res.replacements
                  beatChanged = true
                }
              }
            }
          }

          if (beatChanged) {
            beatsChanged = true
            summary.beatRefsUpdated += 1
            return nextBeat
          }
          return beat
        })
        if (beatsChanged) {
          updatedScene.beats = nextBeats
          sceneChanged = true
        }
      }

      // 4. scene.dialogueAudio (all language streams)
      if (scene.dialogueAudio && typeof scene.dialogueAudio === 'object') {
        let audioChanged = false
        const nextDialogueAudio: Record<string, any> = { ...scene.dialogueAudio }
        for (const [langKey, langVal] of Object.entries(scene.dialogueAudio)) {
          if (!Array.isArray(langVal)) continue
          let langChanged = false
          const nextEntries = langVal.map((entry: any) => {
            if (!entry || typeof entry !== 'object') return entry
            const idMatches = Boolean(entry.characterId && mergeIdSet.has(String(entry.characterId)))
            const nameCheck = matchesVariantName(entry.character)
            if (!idMatches && !nameCheck.matched) return entry
            langChanged = true
            summary.audioEntriesUpdated += 1
            return {
              ...entry,
              character: `${cleanTargetName}${nameCheck.suffix}`,
              ...(targetCharId ? { characterId: targetCharId } : {}),
            }
          })
          if (langChanged) {
            nextDialogueAudio[langKey] = nextEntries
            audioChanged = true
          }
        }
        if (audioChanged) {
          updatedScene.dialogueAudio = nextDialogueAudio
          sceneChanged = true
        }
      }

      // 5. scene.sceneDirection.talent.characters
      if (Array.isArray(scene.sceneDirection?.talent?.characters)) {
        let dirChanged = false
        const seenTalent = new Set<string>()
        const nextTalentChars: any[] = []
        for (const item of scene.sceneDirection.talent.characters) {
          const isString = typeof item === 'string'
          const rawName = isString
            ? item
            : item && typeof item === 'object' && typeof item.name === 'string'
              ? item.name
              : ''
          const nameCheck = matchesVariantName(rawName)
          const effectiveName = nameCheck.matched ? cleanTargetName : rawName
          if (nameCheck.matched) dirChanged = true
          const key = toCanonicalName(effectiveName).toLowerCase()
          if (key && seenTalent.has(key)) {
            dirChanged = true
            continue
          }
          if (key) seenTalent.add(key)
          nextTalentChars.push(
            nameCheck.matched ? (isString ? cleanTargetName : { ...item, name: cleanTargetName }) : item
          )
        }
        if (dirChanged) {
          updatedScene.sceneDirection = {
            ...scene.sceneDirection,
            talent: {
              ...scene.sceneDirection.talent,
              characters: nextTalentChars,
            },
          }
          sceneChanged = true
        }
      }

      // 6. Optional prose replacement in scene action / visualDescription / narration
      if (unification.replaceInActionText && proseVariantList.length > 0) {
        for (const field of ['action', 'visualDescription', 'narration'] as const) {
          if (typeof scene[field] === 'string' && scene[field].trim()) {
            const res = replaceCharacterSpellingsInProse(
              scene[field],
              cleanTargetName,
              proseVariantList
            )
            if (res.replacements > 0) {
              updatedScene[field] = res.text
              summary.proseReplacements += res.replacements
              sceneChanged = true
            }
          }
        }
      }

      if (sceneChanged) {
        touchedSceneIndices.add(sceneIdx)
        return updatedScene as TScene
      }
      return scene
    })

    summary.groupsApplied += 1
  }

  summary.scenesUpdated = touchedSceneIndices.size

  return {
    characters: nextCharacters,
    scenes: nextScenes,
    summary,
  }
}
