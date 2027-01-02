/**
 * One sentence names each attached image. The instruction repeats that same
 * token, so the model is told which picture is which subject.
 *
 * Captions are the text part immediately before the image bytes ("the next
 * image"). The instruction comes after every image ("the images above").
 */

export type ReferenceImageRole =
  | 'identity'
  | 'wardrobe'
  | 'character'
  | 'prop'
  | 'location'
  | 'opening-frame'

export interface ReferenceImageBinding {
  role: ReferenceImageRole
  /** `person [1]`, `prop [1]`, or `location [1]`. Omitted for the opening frame. */
  token?: string
  /** Library display name, used in the instruction so a stored legend still parses. */
  name?: string
  /** Short physical note after the caption sentence. Shot rules stay in the task. */
  descriptor?: string
  /** Consistent scene wardrobe text when no separate wardrobe image is attached. */
  wardrobeDescription?: string
  /** Portrait-verified permanent facial traits (skin, hair, facial hair, age) to lock likeness. */
  identityTraits?: string
  /** Physical scale / dimensions anchor for props or locations (e.g. "palm-sized 10cm", "10m room"). */
  scaleNote?: string
  /** Current set/environment state note for location continuity (e.g. "storm-darkened interior"). */
  setStateNote?: string
}

export const OPENING_FRAME_CAPTION = 'The next image is the opening frame.'

export const CLOSING_FRAME_CAPTION = 'The next image is the closing frame.'

export const IMAGES_ABOVE_LEAD = 'Use the images above.'

const NEXT_IMAGE_CAPTION =
  /^The next image is (?:the identity of |the wardrobe of |the full-body reference of |the identity and wardrobe of )?(person \[\d+\]|prop \[\d+\]|location \[\d+\]|the opening frame(?:\s*\(0s\))?|the closing frame)\./i

export function isNextImageCaption(text?: string | null): boolean {
  return NEXT_IMAGE_CAPTION.test((text || '').trim())
}

function subjectLabel(token: string, name?: string): string {
  const display = name?.trim()
  return display ? `${token} (${display})` : token
}

export function formatNextImageCaption(binding: ReferenceImageBinding): string {
  const token = binding.token?.replace(/\s+/g, ' ').trim()
  let sentence: string
  switch (binding.role) {
    case 'identity':
      sentence = `The next image is the identity of ${token}.`
      break
    case 'wardrobe':
      sentence = `The next image is the wardrobe of ${token}.`
      break
    case 'character':
      sentence = `The next image is the identity and wardrobe of ${token}.`
      break
    case 'prop':
      sentence = `The next image is ${token}.`
      break
    case 'location':
      sentence = `The next image is ${token}.`
      break
    case 'opening-frame':
      sentence = OPENING_FRAME_CAPTION
      break
    default:
      sentence = token ? `The next image is ${token}.` : OPENING_FRAME_CAPTION
  }
  const descriptor = binding.descriptor?.replace(/\s+/g, ' ').trim()
  return descriptor ? `${sentence} ${descriptor}` : sentence
}

interface PersonSlot {
  token: string
  name?: string
  identity: boolean
  wardrobe: boolean
  character: boolean
  wardrobeDescription?: string
  identityTraits?: string
}

function ensureSentencePeriod(text: string): string {
  const clean = text.replace(/[.;,\s]+$/g, '').trim()
  return clean ? `${clean}.` : ''
}

function personInstruction(slot: PersonSlot): string {
  const named = subjectLabel(slot.token, slot.name)
  if (slot.character && !slot.identity && !slot.wardrobe) {
    const traits = slot.identityTraits?.replace(/[.;,\s]+$/g, '').trim()
    const base = traits
      ? `${named} is the person in the identity and wardrobe image of ${slot.token} (preserve exact portrait features: ${traits}).`
      : `${named} is the person in the identity and wardrobe image of ${slot.token}.`
    if (slot.wardrobeDescription?.trim()) {
      const formatted = ensureSentencePeriod(slot.wardrobeDescription)
      if (formatted) return `${base} Clothes of ${slot.token}: ${formatted}`
    }
    return base
  }
  const parts: string[] = []
  if (slot.identity || slot.character) {
    const traits = slot.identityTraits?.replace(/[.;,\s]+$/g, '').trim()
    parts.push(
      traits
        ? `${named} is the person in the identity image of ${slot.token} (preserve exact portrait features: ${traits}).`
        : `${named} is the person in the identity image of ${slot.token}.`
    )
  }
  if (slot.wardrobe) {
    parts.push(`Clothes of ${slot.token} are the wardrobe image of ${slot.token}.`)
  } else if (!slot.character && slot.wardrobeDescription?.trim()) {
    const formatted = ensureSentencePeriod(slot.wardrobeDescription)
    if (formatted) {
      parts.push(`Clothes of ${slot.token}: ${formatted}`)
    }
  }
  return parts.join(' ')
}

/**
 * Instruction lead. Points backward at the images already attached.
 * Priority order: People (character + wardrobe), then locations, then props.
 * The opening frame is named only on its caption.
 */
export function formatImagesAboveBinding(bindings: ReferenceImageBinding[]): string {
  const people = new Map<string, PersonSlot>()
  const props: ReferenceImageBinding[] = []
  const locations: ReferenceImageBinding[] = []

  for (const binding of bindings) {
    const token = binding.token?.replace(/\s+/g, ' ').trim()
    if (!token || binding.role === 'opening-frame') continue
    if (binding.role === 'identity' || binding.role === 'wardrobe' || binding.role === 'character') {
      const slot = people.get(token) ?? {
        token,
        name: binding.name,
        identity: false,
        wardrobe: false,
        character: false,
        wardrobeDescription: undefined,
        identityTraits: undefined,
      }
      if (!slot.name && binding.name) slot.name = binding.name
      if (!slot.wardrobeDescription && binding.wardrobeDescription?.trim()) {
        slot.wardrobeDescription = binding.wardrobeDescription.trim()
      }
      if (!slot.identityTraits && binding.identityTraits?.trim()) {
        slot.identityTraits = binding.identityTraits.trim()
      }
      if (binding.role === 'identity') slot.identity = true
      if (binding.role === 'wardrobe') slot.wardrobe = true
      if (binding.role === 'character') slot.character = true
      people.set(token, slot)
      continue
    }
    if (binding.role === 'prop') props.push(binding)
    if (binding.role === 'location') locations.push(binding)
  }

  const lines: string[] = []
  for (const slot of people.values()) {
    const line = personInstruction(slot)
    if (line) lines.push(line)
  }
  for (const binding of locations) {
    const token = binding.token!.replace(/\s+/g, ' ').trim()
    const extras = [
      binding.scaleNote?.trim() ? `True scale: ${binding.scaleNote.trim()}` : '',
      binding.setStateNote?.trim() ? `Set state: ${binding.setStateNote.trim()}` : '',
    ].filter(Boolean)
    const suffix = extras.length > 0 ? ` (${extras.join('; ')})` : ''
    lines.push(
      `${subjectLabel(token, binding.name)} is the place in the location image of ${token}${suffix}.`
    )
  }
  for (const binding of props) {
    const token = binding.token!.replace(/\s+/g, ' ').trim()
    const scaleSuffix = binding.scaleNote?.trim()
      ? ` (True physical scale: ${binding.scaleNote.trim()})`
      : ''
    lines.push(
      `${subjectLabel(token, binding.name)} is the object in the prop image of ${token}${scaleSuffix}.`
    )
  }
  if (lines.length === 0) return ''
  return [IMAGES_ABOVE_LEAD, ...lines].join('\n')
}

function withTrailingDescriptor(
  binding: ReferenceImageBinding,
  fullText: string,
  matchedPrefix: string
): ReferenceImageBinding {
  const rest = fullText.slice(matchedPrefix.length).trim()
  return rest ? { ...binding, descriptor: rest } : binding
}

export function bindingFromCaption(caption?: string | null): ReferenceImageBinding | null {
  const text = (caption || '').trim()
  if (!text) return null
  const openingMatch = text.match(/^The next image is the opening frame(?:\s*\(0s\))?\./i)
  if (openingMatch) {
    return withTrailingDescriptor({ role: 'opening-frame' }, text, openingMatch[0])
  }
  const identity = text.match(/^The next image is the identity of (person \[\d+\])\./i)
  if (identity && !/identity and wardrobe/i.test(text)) {
    return withTrailingDescriptor(
      { role: 'identity', token: normalizeToken(identity[1]) },
      text,
      identity[0]
    )
  }
  const wardrobe = text.match(/^The next image is the wardrobe of (person \[\d+\])\./i)
  if (wardrobe) {
    return withTrailingDescriptor(
      { role: 'wardrobe', token: normalizeToken(wardrobe[1]) },
      text,
      wardrobe[0]
    )
  }
  const character = text.match(
    /^The next image is the identity and wardrobe of (person \[\d+\])\./i
  )
  if (character) {
    return withTrailingDescriptor(
      { role: 'character', token: normalizeToken(character[1]) },
      text,
      character[0]
    )
  }
  const prop = text.match(/^The next image is (prop \[\d+\])\./i)
  if (prop) {
    return withTrailingDescriptor(
      { role: 'prop', token: normalizeToken(prop[1]) },
      text,
      prop[0]
    )
  }
  const location = text.match(/^The next image is (location \[\d+\])\./i)
  if (location) {
    return withTrailingDescriptor(
      { role: 'location', token: normalizeToken(location[1]) },
      text,
      location[0]
    )
  }
  return null
}

function normalizeToken(token: string): string {
  return token.replace(/\s+/g, ' ').replace(/^(person|prop|location)\s*\[/i, (_, kind) => {
    const name = String(kind).toLowerCase()
    return `${name} [`
  })
}

const LEGACY_LABEL =
  /^(identity|wardrobe|location|prop) reference(?:\s+\d+)?:\s*(.+)$/i

/**
 * Bind a list of reference records. Captions that already name a token win.
 * Older "Identity reference N: Name" labels become the same sentences, with
 * the token counted among people / props / locations — not the pre-cap index.
 */
export function bindingsFromReferenceRecords(
  refs: Array<{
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
    dimensions?: string
    canonicalScale?: string
    currentSetState?: string
  }>
): ReferenceImageBinding[] {
  const personByName = new Map<string, string>()
  let nextPerson = 1
  let nextProp = 1
  let nextLocation = 1

  const bindings: ReferenceImageBinding[] = []
  for (const ref of refs) {
    const scaleNote = ref.dimensions?.trim() || ref.canonicalScale?.trim() || undefined
    const setStateNote = ref.currentSetState?.trim() || undefined
    const fromCaption = bindingFromCaption(ref.name)
    if (fromCaption?.token || fromCaption?.role === 'opening-frame') {
      bindings.push({
        ...fromCaption,
        name: ref.characterName || ref.propName || ref.locationName || fromCaption.name,
        ...(ref.wardrobeDescription?.trim()
          ? { wardrobeDescription: ref.wardrobeDescription.trim() }
          : {}),
        ...(ref.identityTraits?.trim()
          ? { identityTraits: ref.identityTraits.trim() }
          : {}),
        ...(scaleNote ? { scaleNote } : {}),
        ...(setStateNote ? { setStateNote } : {}),
      })
      continue
    }

    const legacy = ref.name?.trim().match(LEGACY_LABEL)
    const legacyRole = legacy?.[1]?.toLowerCase()
    const legacyName = legacy?.[2]?.replace(/\s*\([^)]*\)\s*$/, '').trim()
    const trimmedRawName = ref.name?.trim() || ''
    const plainDisplayName =
      trimmedRawName &&
      !legacy &&
      !isNextImageCaption(trimmedRawName) &&
      !/^Reference\s+\d+$/i.test(trimmedRawName)
        ? trimmedRawName.split('—')[0]?.trim() || trimmedRawName
        : undefined
    const refRole = ref.refRole || ''
    const role = (ref.role || '').toLowerCase()
    const isWardrobe = refRole === 'wardrobe' || legacyRole === 'wardrobe' || role === 'wardrobe'
    const isDiptych =
      refRole === 'wardrobe-diptych' || role === 'wardrobe-diptych' || role === 'character'
    const isProp = Boolean(ref.propName) || role.startsWith('prop') || legacyRole === 'prop'
    const isLocation = Boolean(ref.locationName) || role === 'location' || legacyRole === 'location'
    const isPerson =
      Boolean(ref.characterName) ||
      role === 'identity' ||
      legacyRole === 'identity' ||
      isWardrobe ||
      isDiptych

    const characterName =
      ref.characterName ||
      (legacyRole === 'identity' || legacyRole === 'wardrobe'
        ? legacyName
        : isPerson && !isProp && !isLocation
          ? plainDisplayName
          : undefined)
    const propName =
      ref.propName ||
      (legacyRole === 'prop' ? legacyName : isProp ? plainDisplayName : undefined)
    const locationName =
      ref.locationName ||
      (legacyRole === 'location' ? legacyName : isLocation ? plainDisplayName : undefined)

    if (isPerson && !isProp && !isLocation) {
      let key = (characterName || legacyName || '').toLowerCase()
      if (!key && ref.name) {
        const known = [...personByName.keys()].find((name) =>
          ref.name!.toLowerCase().includes(name)
        )
        if (known) key = known
      }
      let token =
        ref.subjectOrdinal != null
          ? `person [${ref.subjectOrdinal}]`
          : key
            ? personByName.get(key)
            : undefined
      if (!token) {
        token = `person [${nextPerson}]`
        nextPerson += 1
        if (key) personByName.set(key, token)
      } else if (key && !personByName.has(key)) {
        personByName.set(key, token)
        const ordinal = Number(token.match(/\[(\d+)\]/)?.[1])
        if (Number.isFinite(ordinal) && ordinal >= nextPerson) nextPerson = ordinal + 1
      }
      bindings.push({
        role: isDiptych ? 'character' : isWardrobe ? 'wardrobe' : 'identity',
        token,
        name: characterName || legacyName,
        ...(ref.wardrobeDescription?.trim()
          ? { wardrobeDescription: ref.wardrobeDescription.trim() }
          : {}),
        ...(ref.identityTraits?.trim()
          ? { identityTraits: ref.identityTraits.trim() }
          : {}),
      })
      continue
    }

    if (isProp) {
      const token = libraryToken(ref.promptToken, 'prop') || `prop [${nextProp++}]`
      bindings.push({
        role: 'prop',
        token,
        name: propName,
        ...(scaleNote ? { scaleNote } : {}),
      })
      continue
    }

    if (isLocation) {
      const token = libraryToken(ref.promptToken, 'location') || `location [${nextLocation++}]`
      bindings.push({
        role: 'location',
        token,
        name: locationName,
        ...(scaleNote ? { scaleNote } : {}),
        ...(setStateNote ? { setStateNote } : {}),
      })
    }
  }
  return bindings
}

function libraryToken(promptToken: string | undefined, kind: 'prop' | 'location'): string | undefined {
  const token = promptToken?.replace(/\s+/g, ' ').trim()
  if (!token) return undefined
  return new RegExp(`^${kind} \\[\\d+\\]$`, 'i').test(token) ? normalizeToken(token) : undefined
}

const GENERIC_PERSON_FIRST_TOKENS = new Set([
  'the',
  'a',
  'an',
  'man',
  'woman',
  'boy',
  'girl',
  'person',
  'character',
  'narrator',
  'voice',
  'voiceover',
  'young',
  'old',
  'elderly',
  'dr',
  'mr',
  'mrs',
  'ms',
  'miss',
  'sir',
  'lady',
  'lord',
  'captain',
  'detective',
  'officer',
  'agent',
  'doctor',
  'professor',
  'general',
  'colonel',
  'major',
  'sergeant',
  'lieutenant',
  'guard',
  'soldier',
])

const QUOTED_SPEECH_SPLIT =
  /("[^"\n]*"|(?<![A-Za-z0-9])'(?:[^'\n]|(?<=[A-Za-z0-9])'(?=[A-Za-z0-9]))*'(?![A-Za-z0-9]))/g

/**
 * Replace visual names with the token on their image. Quoted speech is left
 * alone so a spoken line can keep the speaker's name.
 */
export function rewriteVisualNamesToTokens(
  text: string,
  replacements: Array<{ name?: string; token?: string }>
): string {
  if (!text?.trim()) return text
  const baseEntries = replacements
    .map((entry) => ({
      name: entry.name?.trim() || '',
      token: entry.token?.replace(/\s+/g, ' ').trim() || '',
    }))
    .filter((entry) => entry.name && entry.token && entry.name !== entry.token)
  if (baseEntries.length === 0) return text

  const stripQualifiers = (raw: string): string =>
    raw.replace(/\s*\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const isSuffixToken = (tok: string): boolean => /^(?:sr|jr|ii|iii|iv|v)\.?$/i.test(tok)

  const extractPersonAliases = (fullName: string): { base: string; core: string; aliases: string[] } => {
    const base = stripQualifiers(fullName)
    const rawWords = base.split(/\s+/).filter(Boolean)
    const withoutTitles = rawWords.filter(
      (w) => !GENERIC_PERSON_FIRST_TOKENS.has(w.replace(/[^A-Za-z0-9_-]/g, '').toLowerCase())
    )
    const coreWords = withoutTitles.filter((w) => !isSuffixToken(w))
    const core = coreWords.join(' ').trim()
    const out = new Set<string>()
    if (base && base.toLowerCase() !== fullName.toLowerCase()) out.add(base)
    if (core && core.toLowerCase() !== fullName.toLowerCase()) out.add(core)
    if (coreWords.length > 2) {
      out.add(`${coreWords[0]} ${coreWords[coreWords.length - 1]}`)
    }
    if (coreWords.length >= 2) {
      const first = coreWords[0].replace(/[^A-Za-z0-9_-]/g, '')
      const last = coreWords[coreWords.length - 1].replace(/[^A-Za-z0-9_-]/g, '')
      if (first.length >= 3 && !GENERIC_PERSON_FIRST_TOKENS.has(first.toLowerCase())) out.add(first)
      if (last.length >= 3 && !GENERIC_PERSON_FIRST_TOKENS.has(last.toLowerCase())) out.add(last)
    }
    return {
      base,
      core: core || base,
      aliases: [...out].map((a) => a.replace(/[.,;:]+$/, '').trim()).filter((a) => a.length >= 3),
    }
  }

  const aliasOwners = new Map<string, Set<string>>()
  const baseOwners = new Map<string, { base: string; core: string; tokens: Set<string> }>()
  for (const entry of baseEntries) {
    if (!/^person\s*\[\d+\]$/i.test(entry.token)) continue
    const { base, core, aliases } = extractPersonAliases(entry.name)
    if (core) {
      const bKey = core.toLowerCase()
      const existing = baseOwners.get(bKey) ?? { base, core, tokens: new Set<string>() }
      existing.tokens.add(entry.token)
      baseOwners.set(bKey, existing)
    }
    for (const alias of aliases) {
      const key = alias.toLowerCase()
      if (!aliasOwners.has(key)) aliasOwners.set(key, new Set())
      aliasOwners.get(key)!.add(entry.token)
    }
  }

  const exactEntries: Array<{ name: string; token: string }> = []
  const aliasEntries: Array<{ name: string; token: string }> = []
  const seenExact = new Set<string>()
  const seenAlias = new Set<string>()
  const pushExact = (name: string, token: string) => {
    const clean = name.trim()
    if (!clean || clean === token) return
    const key = clean.toLowerCase()
    if (seenExact.has(key)) return
    seenExact.add(key)
    exactEntries.push({ name: clean, token })
  }
  const pushAlias = (name: string, token: string) => {
    const clean = name.trim()
    if (!clean || clean === token) return
    const key = clean.toLowerCase()
    if (seenExact.has(key) || seenAlias.has(key)) return
    seenAlias.add(key)
    aliasEntries.push({ name: clean, token })
  }

  for (const entry of baseEntries) {
    if (/^person\s*\[\d+\]$/i.test(entry.token)) {
      const charAlias = `Char_${entry.name
        .replace(/[^A-Za-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '')
        .toUpperCase()}`
      if (charAlias.length > 5) {
        pushExact(charAlias, entry.token)
      }
    }
    pushExact(entry.name, entry.token)
    if (/^person\s*\[\d+\]$/i.test(entry.token)) {
      const { aliases } = extractPersonAliases(entry.name)
      for (const alias of aliases) {
        if (aliasOwners.get(alias.toLowerCase())?.size === 1) {
          pushAlias(alias, entry.token)
        }
      }
    }
  }

  const sortedExact = exactEntries.sort((a, b) => b.name.length - a.name.length)
  const sortedAliases = aliasEntries.sort((a, b) => b.name.length - a.name.length)
  if (sortedExact.length === 0 && sortedAliases.length === 0) return text

  const parts = text.split(QUOTED_SPEECH_SPLIT)
  return parts
    .map((part, index) => {
      if (index % 2 === 1) return part
      let next = part
      for (const entry of sortedExact) {
        const pattern = new RegExp(
          `(?<![\\p{L}\\p{N}_])${escapeRegExp(entry.name)}(?![\\p{L}\\p{N}_])`,
          'giu'
        )
        next = next.replace(pattern, entry.token)
      }
      for (const owner of baseOwners.values()) {
        if (owner.tokens.size !== 1) continue
        const [token] = [...owner.tokens]
        for (const stem of [owner.base, owner.core]) {
          if (!stem || stem.length < 3) continue
          const siblingPattern = new RegExp(
            `(?<![\\p{L}\\p{N}_])${escapeRegExp(stem)}(?:\\s+(?:Sr|Jr|II|III|IV)\\.?)?\\s*\\((?:Age[d]?\\s*\\d{1,3}|\\d{1,3}(?:\\s*yrs?)?|Young|Teen|Adult|Older|Elder|(?:19|20)\\d{2})[^)]*\\)(?![\\p{L}\\p{N}_])`,
            'giu'
          )
          next = next.replace(siblingPattern, token)
        }
      }
      for (const entry of sortedAliases) {
        const pattern = new RegExp(
          `(?<![\\p{L}\\p{N}_])${escapeRegExp(entry.name)}(?![\\p{L}\\p{N}_])`,
          'giu'
        )
        next = next.replace(pattern, entry.token)
      }
      return next
    })
    .join('')
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}
