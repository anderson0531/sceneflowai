/**
 * Prevent and self-heal duplicate IDs across Continuity Library reference lists
 * (objectReferences, locationReferences, sceneReferences, characters).
 *
 * When two distinct entries share the same `id` (e.g. positional `prop-bp-1`
 * colliding across a Blueprint revision or Series Bible merge), any update by
 * `id` (image generation, upload, edit, PUT merge) silently mutates BOTH rows
 * together and clones the first row's image onto the second.
 *
 * Deterministic ID repair ensures lite loads, full hydration, PUT merges, and
 * background agents all derive the exact same repaired ID before persistence.
 */

export type ReferenceRowWithId = {
  id?: string
  name?: string
  location?: string
  locationDisplay?: string
  imageUrl?: string
  referenceImage?: string
}

export interface DuplicateIdReassignment {
  index: number
  previousId: string
  nextId: string
  label?: string
  clearedClonedImage: boolean
}

export interface RepairDuplicateReferenceIdsResult<T extends ReferenceRowWithId> {
  rows: T[]
  repaired: boolean
  reassigned: DuplicateIdReassignment[]
}

function rowLabel(row: ReferenceRowWithId): string {
  const raw = row.name || row.location || row.locationDisplay || ''
  return typeof raw === 'string' ? raw.trim() : ''
}

function normalizedLabel(row: ReferenceRowWithId): string {
  return rowLabel(row)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function slugifyLabel(label: string): string {
  return label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32)
}

function normalizedMediaUrl(url: unknown): string {
  return typeof url === 'string' ? url.trim() : ''
}

/**
 * Allocate a guaranteed-unique ID against `usedIds`, adding the chosen ID to
 * `usedIds` before returning.
 */
export function allocateUniqueReferenceId(
  preferredId: string | undefined,
  usedIds: Set<string>,
  fallbackPrefix: string,
  label?: string
): string {
  const trimmed = typeof preferredId === 'string' ? preferredId.trim() : ''
  if (trimmed && !usedIds.has(trimmed)) {
    usedIds.add(trimmed)
    return trimmed
  }

  const base = trimmed || fallbackPrefix
  const slug = label ? slugifyLabel(label) : ''
  if (slug) {
    const slugCandidate = `${base}--${slug}`
    if (!usedIds.has(slugCandidate)) {
      usedIds.add(slugCandidate)
      return slugCandidate
    }
    let counter = 2
    while (usedIds.has(`${slugCandidate}-${counter}`)) {
      counter += 1
    }
    const uniqueSlug = `${slugCandidate}-${counter}`
    usedIds.add(uniqueSlug)
    return uniqueSlug
  }

  let counter = 2
  while (usedIds.has(`${base}-${counter}`)) {
    counter += 1
  }
  const uniqueFallback = `${base}-${counter}`
  usedIds.add(uniqueFallback)
  return uniqueFallback
}

/**
 * Scan a reference array for duplicate or missing `id`s and deterministically
 * reassign colliding subsequent entries.
 *
 * When a colliding entry represents a different named entity AND carries the
 * exact same `imageUrl` as the first owner of that ID (the signature artifact
 * of duplicate-ID image clobbering), clears the cloned `imageUrl` on the
 * reassigned entry so it can be independently generated/uploaded.
 */
export function repairDuplicateReferenceIds<T extends ReferenceRowWithId>(
  rows: T[],
  options?: {
    fallbackPrefix?: string
    clearClonedImageOnCollision?: boolean
  }
): RepairDuplicateReferenceIdsResult<T> {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { rows: Array.isArray(rows) ? rows : [], repaired: false, reassigned: [] }
  }

  const fallbackPrefix = options?.fallbackPrefix || 'ref'
  const clearClonedImage = options?.clearClonedImageOnCollision ?? true

  // Fast path: check if all rows already have unique non-empty IDs
  const quickCheck = new Set<string>()
  let hasCollisionOrMissing = false
  for (const row of rows) {
    const id = typeof row?.id === 'string' ? row.id.trim() : ''
    if (!id || quickCheck.has(id)) {
      hasCollisionOrMissing = true
      break
    }
    quickCheck.add(id)
  }
  if (!hasCollisionOrMissing) {
    return { rows, repaired: false, reassigned: [] }
  }

  // Reserve every ID owned by its first occurrence so reassigned entries never
  // collide with a later row's legitimate ID.
  const firstOwnerById = new Map<string, T>()
  const usedIds = new Set<string>()
  for (const row of rows) {
    const id = typeof row?.id === 'string' ? row.id.trim() : ''
    if (id && !firstOwnerById.has(id)) {
      firstOwnerById.set(id, row)
      usedIds.add(id)
    }
  }

  const seenFirst = new Set<string>()
  const reassigned: DuplicateIdReassignment[] = []

  const repairedRows = rows.map((row, index) => {
    if (!row || typeof row !== 'object') return row
    const rawId = typeof row.id === 'string' ? row.id.trim() : ''
    if (rawId && !seenFirst.has(rawId)) {
      seenFirst.add(rawId)
      return row
    }

    const label = rowLabel(row)
    const nextId = allocateUniqueReferenceId(
      rawId || undefined,
      usedIds,
      `${fallbackPrefix}-${index + 1}`,
      label
    )

    let clearedClonedImage = false
    const patch: Record<string, unknown> = { id: nextId }

    if (clearClonedImage && rawId) {
      const firstOwner = firstOwnerById.get(rawId)
      const firstNorm = firstOwner ? normalizedLabel(firstOwner) : ''
      const currentNorm = normalizedLabel(row)
      const isDistinctEntity = Boolean(firstNorm && currentNorm && firstNorm !== currentNorm)

      if (isDistinctEntity && firstOwner) {
        const firstImg = normalizedMediaUrl(firstOwner.imageUrl)
        const currentImg = normalizedMediaUrl(row.imageUrl)
        if (firstImg && currentImg && firstImg === currentImg) {
          patch.imageUrl = ''
          clearedClonedImage = true
        }
        const firstRefImg = normalizedMediaUrl(firstOwner.referenceImage)
        const currentRefImg = normalizedMediaUrl(row.referenceImage)
        if (firstRefImg && currentRefImg && firstRefImg === currentRefImg) {
          patch.referenceImage = ''
          clearedClonedImage = true
        }
      }
    }

    reassigned.push({
      index,
      previousId: rawId,
      nextId,
      ...(label ? { label } : {}),
      clearedClonedImage,
    })

    return {
      ...row,
      ...patch,
    }
  })

  return {
    rows: repairedRows,
    repaired: reassigned.length > 0,
    reassigned,
  }
}
