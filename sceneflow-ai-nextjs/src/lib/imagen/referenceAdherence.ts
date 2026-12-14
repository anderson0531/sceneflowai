/**
 * Whether a generated still used the plates that were sent with it.
 *
 * An image coming back is not a match. Identity and handheld-prop plates are
 * scored once, after upload, and the band is what the still light shows.
 * A parse failure is not evidence of a miss — the frame stays unchecked.
 */

import { generateWithVision } from '@/lib/vertexai/gemini'
import { safeParseJsonFromText } from '@/lib/safeJson'
import { classifyShotScale, type LikenessShotScale } from '@/lib/imagen/likenessMismatch'
import { isPictureProp } from '@/lib/imagen/pictureProp'
import { isFurnitureProp } from '@/lib/imagen/propScaleClause'
import { fetchReferenceImageAsBase64 } from '@/lib/storage/fetchReferenceImage'
import { LIKENESS_VALIDATION_MIN_RESERVE_MS } from '@/lib/scene/sceneImageTimeBudget'

export type ReferenceAdherenceBand = 'pass' | 'drift' | 'miss'

export type ReferenceAdherenceDefectCategory =
  | 'none'
  | 'identity_mismatch'
  | 'wardrobe_drift'
  | 'location_mismatch'
  | 'prop_defect'
  | 'axis_violation'
  | 'gibberish_or_slop'

export type ReferenceAdherenceRepairAction = 'none' | 'inpaint_mask' | 'regenerate'

export interface ReferenceAdherenceResult {
  band: ReferenceAdherenceBand
  reason: string
  defectCategory?: ReferenceAdherenceDefectCategory
  recommendedRepair?: ReferenceAdherenceRepairAction
  frameEditInstruction?: string
}

export interface ReferenceAdherencePlate {
  role: 'identity' | 'wardrobe' | 'location' | 'picture' | 'prop' | 'preceding'
  name: string
  imageUrl: string
}

const MAX_IDENTITY_PLATES = 1
const MAX_HELD_PROP_PLATES = 2
const MAX_FULL_AUDIT_IDENTITY_PLATES = 3
const MAX_FULL_AUDIT_WARDROBE_PLATES = 2
const MAX_FULL_AUDIT_LOCATION_PLATES = 1
const MAX_FULL_AUDIT_TOTAL_PLATES = 8

const BAND_RANK: Record<ReferenceAdherenceBand, number> = {
  pass: 2,
  drift: 1,
  miss: 0,
}

/** True when `next` is a stricter match than `current`. A tie keeps the first still. */
export function referenceAdherenceIsBetter(
  next: ReferenceAdherenceBand,
  current: ReferenceAdherenceBand
): boolean {
  return BAND_RANK[next] > BAND_RANK[current]
}

/**
 * Face-likeness skip is for Express drafts. A final still still gets the plate
 * score, including Frame Agent, which always sets skipLikenessValidation.
 */
export function shouldScoreReferenceAdherence(args: {
  skipLikenessValidation: boolean
  storyboardQuality?: string | null
}): boolean {
  if (!args.skipLikenessValidation) return true
  return args.storyboardQuality === 'final'
}

/**
 * A second Vertex sample after a plate miss.
 *
 * Express fail-fast already spent its one attempt. Another call holds the
 * image lane and, on 429, discards the uploaded still and stalls the shots
 * waiting behind it. Score the first still and keep it.
 */
export function shouldResampleReferenceAdherence(args: {
  failFast: boolean
  band?: ReferenceAdherenceBand | null
  resampleRound: number
  likenessRound: number
  canRetry: boolean
}): boolean {
  if (args.failFast) return false
  if (args.resampleRound !== 0 || args.likenessRound !== 0) return false
  if (!args.canRetry) return false
  return args.band === 'drift' || args.band === 'miss'
}

/** A thrown resample must not fail the request when the first still already uploaded. */
export function referenceResampleFailureKeepsFirst(args: {
  resampleRound: number
  hasFirstSample: boolean
  aborted: boolean
}): boolean {
  return args.resampleRound > 0 && args.hasFirstSample && !args.aborted
}

export const REFERENCE_ADHERENCE_VISION_OPTIONS = {
  temperature: 0.2,
  timeoutMs: LIKENESS_VALIDATION_MIN_RESERVE_MS,
  maxRetries: 0,
  thinkingLevel: 'minimal' as const,
}

const BANDS: ReferenceAdherenceBand[] = ['pass', 'drift', 'miss']

const BAND_ALIASES: Record<string, ReferenceAdherenceBand> = {
  match: 'pass',
  ok: 'pass',
  success: 'pass',
  partial: 'drift',
  yellow: 'drift',
  fail: 'miss',
  failed: 'miss',
  red: 'miss',
}

export function normalizeReferenceAdherenceBand(raw: unknown): ReferenceAdherenceBand | undefined {
  if (typeof raw !== 'string') return undefined
  const value = raw.trim().toLowerCase()
  if (!value) return undefined
  if ((BANDS as string[]).includes(value)) return value as ReferenceAdherenceBand
  return BAND_ALIASES[value]
}

/** Identity headshot plus handheld props. Furniture and wardrobe stay out. */
export function selectReferenceAdherencePlates(input: {
  identities?: Array<{ name?: string | null; imageUrl?: string | null }>
  objects?: Array<{ name?: string | null; description?: string | null; imageUrl?: string | null }>
}): ReferenceAdherencePlate[] {
  const plates: ReferenceAdherencePlate[] = []

  for (const identity of input.identities ?? []) {
    if (plates.filter((plate) => plate.role === 'identity').length >= MAX_IDENTITY_PLATES) break
    const name = identity.name?.trim()
    const imageUrl = identity.imageUrl?.trim()
    if (!name || !imageUrl) continue
    plates.push({ role: 'identity', name, imageUrl })
  }

  let held = 0
  for (const object of input.objects ?? []) {
    if (held >= MAX_HELD_PROP_PLATES) break
    const name = object.name?.trim() || ''
    const imageUrl = object.imageUrl?.trim()
    if (!imageUrl || isFurnitureProp(object.description, name)) continue
    held += 1
    plates.push({
      role: isPictureProp(name, object.description) ? 'picture' : 'prop',
      name: name || 'prop',
      imageUrl,
    })
  }

  return plates
}

/**
 * Full multi-cast & multi-category plate selector for the async non-blocking
 * VLM still continuity audit (identities up to 3, wardrobe up to 2, location up to 1,
 * held/picture props up to 2, plus optional preceding frame for sequence continuity).
 */
export function selectFullContinuityAuditPlates(input: {
  identities?: Array<{ name?: string | null; imageUrl?: string | null }>
  wardrobes?: Array<{ name?: string | null; imageUrl?: string | null }>
  locations?: Array<{ name?: string | null; imageUrl?: string | null }>
  objects?: Array<{ name?: string | null; description?: string | null; imageUrl?: string | null }>
  precedingFrameUrl?: string | null
}): ReferenceAdherencePlate[] {
  const plates: ReferenceAdherencePlate[] = []
  const seenUrls = new Set<string>()

  const pushUnique = (plate: ReferenceAdherencePlate) => {
    if (plates.length >= MAX_FULL_AUDIT_TOTAL_PLATES) return
    const url = plate.imageUrl.trim()
    if (!url || seenUrls.has(url)) return
    seenUrls.add(url)
    plates.push({ ...plate, imageUrl: url })
  }

  let identityCount = 0
  for (const identity of input.identities ?? []) {
    if (identityCount >= MAX_FULL_AUDIT_IDENTITY_PLATES) break
    const name = identity.name?.trim()
    const imageUrl = identity.imageUrl?.trim()
    if (!name || !imageUrl || seenUrls.has(imageUrl)) continue
    identityCount += 1
    pushUnique({ role: 'identity', name, imageUrl })
  }

  let wardrobeCount = 0
  for (const wardrobe of input.wardrobes ?? []) {
    if (wardrobeCount >= MAX_FULL_AUDIT_WARDROBE_PLATES) break
    const name = wardrobe.name?.trim()
    const imageUrl = wardrobe.imageUrl?.trim()
    if (!name || !imageUrl || seenUrls.has(imageUrl)) continue
    wardrobeCount += 1
    pushUnique({ role: 'wardrobe', name, imageUrl })
  }

  let locationCount = 0
  for (const location of input.locations ?? []) {
    if (locationCount >= MAX_FULL_AUDIT_LOCATION_PLATES) break
    const name = location.name?.trim() || 'Location'
    const imageUrl = location.imageUrl?.trim()
    if (!imageUrl || seenUrls.has(imageUrl)) continue
    locationCount += 1
    pushUnique({ role: 'location', name, imageUrl })
  }

  let heldCount = 0
  for (const object of input.objects ?? []) {
    if (heldCount >= MAX_HELD_PROP_PLATES) break
    const name = object.name?.trim() || ''
    const imageUrl = object.imageUrl?.trim()
    if (!imageUrl || seenUrls.has(imageUrl) || isFurnitureProp(object.description, name)) continue
    heldCount += 1
    pushUnique({
      role: isPictureProp(name, object.description) ? 'picture' : 'prop',
      name: name || 'prop',
      imageUrl,
    })
  }

  const precedingUrl = input.precedingFrameUrl?.trim()
  if (precedingUrl && !seenUrls.has(precedingUrl)) {
    pushUnique({
      role: 'preceding',
      name: 'Preceding shot',
      imageUrl: precedingUrl,
    })
  }

  return plates
}

const VALID_DEFECT_CATEGORIES = new Set<ReferenceAdherenceDefectCategory>([
  'none',
  'identity_mismatch',
  'wardrobe_drift',
  'location_mismatch',
  'prop_defect',
  'axis_violation',
  'gibberish_or_slop',
])

const VALID_REPAIR_ACTIONS = new Set<ReferenceAdherenceRepairAction>([
  'none',
  'inpaint_mask',
  'regenerate',
])

function clipReason(reason: string, band: ReferenceAdherenceBand): string {
  const text = reason.replace(/\s+/g, ' ').trim()
  if (text) return text.slice(0, 240)
  if (band === 'miss') return 'A sent reference plate was not used.'
  if (band === 'drift') return 'A held prop or photograph does not match its plate.'
  return 'The sent reference plates were used.'
}

export function parseReferenceAdherenceResponse(raw: unknown): ReferenceAdherenceResult | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const record = raw as Record<string, unknown>
  const band = normalizeReferenceAdherenceBand(record.band)
  if (!band) return undefined
  const reason = typeof record.reason === 'string' ? record.reason : ''
  const parsed: ReferenceAdherenceResult = { band, reason: clipReason(reason, band) }

  if (typeof record.defectCategory === 'string') {
    const normalizedCat = record.defectCategory.trim().toLowerCase() as ReferenceAdherenceDefectCategory
    if (VALID_DEFECT_CATEGORIES.has(normalizedCat)) {
      parsed.defectCategory = normalizedCat
    }
  }
  if (typeof record.recommendedRepair === 'string') {
    const normalizedRepair = record.recommendedRepair.trim().toLowerCase() as ReferenceAdherenceRepairAction
    if (VALID_REPAIR_ACTIONS.has(normalizedRepair)) {
      parsed.recommendedRepair = normalizedRepair
    }
  }
  if (typeof record.frameEditInstruction === 'string' && record.frameEditInstruction.trim()) {
    parsed.frameEditInstruction = record.frameEditInstruction.replace(/\s+/g, ' ').trim().slice(0, 240)
  }

  return parsed
}

function scaleLine(scale: LikenessShotScale): string {
  if (scale === 'wide') {
    return 'SHOT SCALE: wide. The face may be too small to judge. Do not call the actor a different person unless skin tone alone proves it. Judge wardrobe, location, held props, picture props, and visual artifacts normally.'
  }
  if (scale === 'close') {
    return 'SHOT SCALE: close-up. The face and any held prop or photograph are large enough to judge.'
  }
  if (scale === 'medium') {
    return 'SHOT SCALE: medium. Face, wardrobe, and held props are assessable. Do not require pore-level detail.'
  }
  return 'SHOT SCALE: unstated. Judge only what is visible. If the face is too small to compare, do not treat that as a miss.'
}

function buildAdherencePrompt(plates: ReferenceAdherencePlate[], shotType?: string | null): string {
  const hasWardrobePlate = plates.some((p) => p.role === 'wardrobe')
  const hasLocationPlate = plates.some((p) => p.role === 'location')

  const lines = plates.map((plate, index) => {
    const imageNumber = index + 2
    if (plate.role === 'identity') {
      return `IMAGE ${imageNumber}: IDENTITY of ${plate.name}. The actor in the still must be this person.`
    }
    if (plate.role === 'wardrobe') {
      return `IMAGE ${imageNumber}: WARDROBE of ${plate.name}. When this character's clothing is visible in frame, it should match this outfit silhouette, color palette, and key garments.`
    }
    if (plate.role === 'location') {
      return `IMAGE ${imageNumber}: LOCATION "${plate.name}". The room architecture, key surfaces, and environment lighting should clearly belong to this same set.`
    }
    if (plate.role === 'preceding') {
      return `IMAGE ${imageNumber}: PRECEDING SHOT. Maintain wardrobe, lighting continuity, and screen-direction consistency with this prior beat unless an explicit cut changed angle.`
    }
    if (plate.role === 'picture') {
      return `IMAGE ${imageNumber}: PICTURE PROP "${plate.name}". This is a photograph. The picture inside it must match this plate. Anyone shown belongs only inside that photograph, not as a person standing in the room.`
    }
    return `IMAGE ${imageNumber}: PROP "${plate.name}". The object in the still must match this plate. A different object is a miss. The same kind of object with the wrong shape, material, or markings is a drift.`
  })

  return `Compare IMAGE 1, the generated film still, with the reference plates that follow.

${lines.join('\n')}

${scaleLine(classifyShotScale(shotType))}

Choose exactly one band:
- "miss": an actor is plainly a different person, OR someone who belongs only inside a picture-prop plate is standing in the room, OR a held or displayed photograph is a different picture from its plate, OR a held prop is a different object from its plate${hasLocationPlate ? ', OR the background is plainly a completely different location from the LOCATION plate' : ''}, OR IMAGE 1 suffers from severe AI slop (split-screen/collage panels, garbled/gibberish signage text, extra fused limbs/duplicate person, or broken anatomy).
- "drift": the core actor/set is recognizable, but details noticeably drifted — e.g. wrong held-prop details, wrong picture inside a photograph${hasWardrobePlate ? ', wrong outfit color/garment compared to the WARDROBE plate' : ''}${hasLocationPlate ? ', or noticeable set-dressing mismatch from the LOCATION plate' : ''}.
- "pass": every sent plate was used accurately for the visible framing, and IMAGE 1 is clean single-frame cinematography with no AI slop artifacts.

${hasWardrobePlate ? 'An unreadable face on a wide shot is not a miss.' : 'Minor hair, age, or wardrobe variation on the same face is "pass". An unreadable face on a wide shot is not a miss.'}

Respond in JSON only:
{
  "band": "pass" | "drift" | "miss",
  "reason": "one concise sentence naming the exact mismatch or confirming adherence",
  "defectCategory": "none" | "identity_mismatch" | "wardrobe_drift" | "location_mismatch" | "prop_defect" | "axis_violation" | "gibberish_or_slop",
  "recommendedRepair": "none" | "inpaint_mask" | "regenerate",
  "frameEditInstruction": "optional concise one-sentence repair instruction when band is drift or miss, else empty string"
}`
}

export async function scoreReferenceAdherence(input: {
  generatedImageUrl: string
  plates: ReferenceAdherencePlate[]
  shotType?: string | null
  /** Optional retry/timeout override for decoupled async background audits (`after()`). */
  visionOptions?: { maxRetries?: number; timeoutMs?: number }
}): Promise<ReferenceAdherenceResult | null> {
  if (input.plates.length === 0) return null

  const [generated, ...plates] = await Promise.all([
    fetchReferenceImageAsBase64(input.generatedImageUrl, {
      label: 'generated frame',
      timeoutMs: LIKENESS_VALIDATION_MIN_RESERVE_MS,
    }),
    ...input.plates.map((plate) =>
      fetchReferenceImageAsBase64(plate.imageUrl, {
        label: plate.name,
        timeoutMs: LIKENESS_VALIDATION_MIN_RESERVE_MS,
      })
    ),
  ])

  const parts = [
    { inlineData: { data: generated.base64, mimeType: generated.mimeType } },
    ...plates.map((plate) => ({
      inlineData: { data: plate.base64, mimeType: plate.mimeType },
    })),
    { text: buildAdherencePrompt(input.plates, input.shotType) },
  ]

  const result = await generateWithVision(parts, {
    ...REFERENCE_ADHERENCE_VISION_OPTIONS,
    ...(input.visionOptions ?? {}),
  })
  let parsed: unknown
  try {
    parsed = safeParseJsonFromText(result.text)
  } catch (error) {
    console.error(
      '[Reference Adherence] could not parse validator response:',
      error instanceof Error ? error.message : error
    )
    return null
  }
  return parseReferenceAdherenceResponse(parsed) ?? null
}
