/**
 * Permanent On-Demand Biometric Erasure Service.
 *
 * Satisfies commercial right-of-publicity / biometric retention compliance (BIPA / GDPR):
 * permanently purges stored face/wardrobe plates, voice samples, and spoken consent
 * recordings from Vercel Blob / GCS, deletes linked cloned voices (ElevenLabs / Chirp 3),
 * tombstones the `VoiceConsent` row (clearing biometric URLs while keeping a minimal
 * non-biometric revocation timestamp), and strips biometric fields from the shared
 * Continuity Library (`ReferenceAsset`) and every linked project.
 */

import { del as deleteVercelBlob } from '@vercel/blob'
import { Op } from 'sequelize'
import ReferenceAsset from '@/models/ReferenceAsset'
import ReferenceAssetLink from '@/models/ReferenceAssetLink'
import Project from '@/models/Project'
import { VoiceConsent } from '@/models/VoiceConsent'
import { UserVoiceClone } from '@/models/UserVoiceClone'
import type { HostIdentityBundle } from '@/lib/continuity/hostEnrollmentService'

export interface BiometricDeletionDeps {
  deleteBlobUrl?: (url: string) => Promise<boolean>
  deleteElevenLabsVoice?: (voiceId: string) => Promise<boolean>
}

export interface PermanentBiometricDeletionResult {
  success: boolean
  assetId: string
  deletedBlobUrls: string[]
  failedBlobUrls: string[]
  revokedElevenLabsVoiceIds: string[]
  tombstonedConsentIds: string[]
  updatedProjectIds: string[]
  deletedAt: string
}

/** Collect every unique biometric media URL stored on a HostIdentityBundle & ReferenceAsset. */
export function collectBiometricMediaUrls(args: {
  bundle?: Partial<HostIdentityBundle> | null
  extraUrls?: Array<string | null | undefined>
}): string[] {
  const urls = new Set<string>()
  const add = (val?: string | null) => {
    if (typeof val === 'string' && val.trim().startsWith('http')) {
      urls.add(val.trim())
    }
  }
  const b = args.bundle
  if (b?.plates) {
    add(b.plates.front0DegUrl)
    add(b.plates.left45DegUrl)
    add(b.plates.right45DegUrl)
    add(b.plates.fullBodyWardrobeUrl)
    add(b.plates.enrollmentVideoUrl)
  }
  if (b?.voice) {
    add(b.voice.consentAudioBlobUrl)
    add(b.voice.referenceSliceWavUrl)
  }
  for (const extra of args.extraUrls || []) {
    add(extra)
  }
  return [...urls]
}

async function defaultDeleteBlobUrl(url: string): Promise<boolean> {
  try {
    if (url.includes('blob.vercel-storage.com')) {
      await deleteVercelBlob(url)
      return true
    }
    if (url.startsWith('gs://') || url.includes('storage.googleapis.com')) {
      const { Storage } = await import('@google-cloud/storage')
      const storage = new Storage()
      let bucketName = ''
      let objectPath = ''
      if (url.startsWith('gs://')) {
        const rest = url.slice(5)
        const slash = rest.indexOf('/')
        bucketName = rest.slice(0, slash)
        objectPath = rest.slice(slash + 1)
      } else {
        const parsed = new URL(url)
        const segments = parsed.pathname.replace(/^\/+/, '').split('/')
        bucketName = segments.shift() || ''
        objectPath = segments.join('/')
      }
      if (bucketName && objectPath) {
        await storage.bucket(bucketName).file(objectPath).delete({ ignoreNotFound: true })
        return true
      }
    }
    return false
  } catch (err) {
    console.warn('[BiometricDeletion] Failed to delete media blob:', url, err)
    return false
  }
}

async function defaultDeleteElevenLabsVoice(voiceId: string): Promise<boolean> {
  const apiKey = process.env.ELEVENLABS_API_KEY
  if (!apiKey || !voiceId.trim()) return false
  try {
    const res = await fetch(
      `https://api.elevenlabs.io/v1/voices/${encodeURIComponent(voiceId.trim())}`,
      {
        method: 'DELETE',
        headers: { 'xi-api-key': apiKey },
      }
    )
    return res.ok || res.status === 404
  } catch (err) {
    console.warn('[BiometricDeletion] Failed to delete ElevenLabs voice:', voiceId, err)
    return false
  }
}

/**
 * Build a scrubbed tombstone HostIdentityBundle with zero retained face/voice URLs or keys.
 */
export function buildDeletedBiometricBundle(
  existing: Partial<HostIdentityBundle> | null | undefined,
  deletedAtIso: string
): HostIdentityBundle {
  return {
    hostId: existing?.hostId || 'deleted_host',
    characterId: existing?.characterId || '',
    displayName: existing?.displayName || 'Deleted Biometric Profile',
    avatarHandle: null,
    libraryAssetId: existing?.libraryAssetId || null,
    enrollmentVersion: (existing?.enrollmentVersion || 0) + 1,
    enrollmentGroomingAckAt: null,
    groomingChecklist: null,
    plates: {
      front0DegUrl: null,
      left45DegUrl: null,
      right45DegUrl: null,
      fullBodyWardrobeUrl: null,
      enrollmentVideoUrl: null,
    },
    plateQuality: {},
    voice: {
      locale: existing?.voice?.locale || 'en-US',
      consentAudioBlobUrl: null,
      referenceSliceWavUrl: null,
      googleVoiceCloningKey: null,
      elevenLabsVoiceId: null,
      acousticVoiceDna: null,
    },
    biometricStatus: 'deleted',
    consent: {
      voiceConsentId: existing?.consent?.voiceConsentId || null,
      verificationCode: null,
      consentPhrase: null,
      consentSha256: null,
      attestedAdult18Plus: false,
      attestedAuthorizedLikeness: false,
      verifiedAt: null,
      revokedAt: deletedAtIso,
    },
    safetyScreening: null,
    nativeAvatar: {
      provider: 'none',
      consentVerifiedToken: null,
      tokenExpiresAt: null,
      supportedLanguages: [],
    },
    defaults: existing?.defaults || {
      studioLocationRefId: null,
      studioPresetId: 'dark_wood_broadcast',
      wardrobeRefId: null,
      preferredMicProp: 'none',
    },
    updatedAt: deletedAtIso,
  }
}

/**
 * Execute permanent biometric deletion for a Continuity Library character asset
 * (or a project-scoped character when `projectId` + `characterId` are supplied).
 */
export async function permanentlyDeleteAvatarBiometrics(args: {
  userId: string
  assetId?: string | null
  projectId?: string | null
  characterId?: string | null
  deps?: BiometricDeletionDeps
}): Promise<PermanentBiometricDeletionResult> {
  const deletedAt = new Date().toISOString()
  const deleteBlob = args.deps?.deleteBlobUrl || defaultDeleteBlobUrl
  const deleteEleven = args.deps?.deleteElevenLabsVoice || defaultDeleteElevenLabsVoice

  const blobUrlsToDelete = new Set<string>()
  const elevenVoiceIds = new Set<string>()
  const consentIds = new Set<string>()
  const linkedProjectIds = new Set<string>()
  if (args.projectId) linkedProjectIds.add(args.projectId)

  let assetRow: ReferenceAsset | null = null
  if (args.assetId) {
    assetRow = await ReferenceAsset.findOne({
      where: { id: args.assetId, user_id: args.userId },
    }).catch(() => null)
  }

  if (assetRow) {
    const attrs = (assetRow.attributes || {}) as Record<string, unknown>
    const bundle = (attrs.hostIdentityBundle || null) as Partial<HostIdentityBundle> | null
    for (const u of collectBiometricMediaUrls({
      bundle,
      extraUrls: [
        assetRow.reference_image_url,
        typeof attrs.headshotUrl === 'string' ? attrs.headshotUrl : null,
        typeof attrs.fullBodyUrl === 'string' ? attrs.fullBodyUrl : null,
      ],
    })) {
      blobUrlsToDelete.add(u)
    }
    if (bundle?.voice?.elevenLabsVoiceId) elevenVoiceIds.add(bundle.voice.elevenLabsVoiceId)
    if (typeof attrs.voiceId === 'string' && attrs.voiceId.trim()) {
      // Only delete if matched in UserVoiceClone owned by this user
      const cloneRow = await UserVoiceClone.findOne({
        where: { user_id: args.userId, elevenlabs_voice_id: attrs.voiceId.trim() },
      }).catch(() => null)
      if (cloneRow) {
        elevenVoiceIds.add(cloneRow.elevenlabs_voice_id)
        if (cloneRow.consent_id) consentIds.add(cloneRow.consent_id)
      }
    }
    if (bundle?.consent?.voiceConsentId) {
      consentIds.add(bundle.consent.voiceConsentId)
    }
    if (assetRow.origin_project_id) linkedProjectIds.add(assetRow.origin_project_id)

    const links = await ReferenceAssetLink.findAll({
      where: { asset_id: assetRow.id },
    }).catch(() => [])
    for (const link of links) {
      if (link.project_id) linkedProjectIds.add(link.project_id)
    }
  }

  // Also scan linked projects for character-level bundle media URLs
  const updatedProjectIds: string[] = []
  const projectList =
    linkedProjectIds.size > 0
      ? await Project.findAll({
          where: {
            id: { [Op.in]: [...linkedProjectIds] },
            user_id: args.userId,
          },
        }).catch(() => [])
      : []

  for (const project of projectList) {
    const md = ((project.metadata || {}) as Record<string, unknown>)
    const vp = ((md.visionPhase || {}) as Record<string, unknown>)
    const chars = Array.isArray(vp.characters) ? (vp.characters as Array<Record<string, unknown>>) : []
    let mutated = false

    const nextChars = chars.map((ch) => {
      const chBundle = (ch.hostIdentityBundle || null) as Partial<HostIdentityBundle> | null
      const matchesAsset =
        (args.assetId &&
          (ch.libraryAssetId === args.assetId || chBundle?.libraryAssetId === args.assetId)) ||
        (args.characterId && String(ch.id || '') === args.characterId)

      if (!matchesAsset) return ch

      for (const u of collectBiometricMediaUrls({ bundle: chBundle })) {
        blobUrlsToDelete.add(u)
      }
      if (chBundle?.voice?.elevenLabsVoiceId) elevenVoiceIds.add(chBundle.voice.elevenLabsVoiceId)
      if (chBundle?.consent?.voiceConsentId) consentIds.add(chBundle.consent.voiceConsentId)

      mutated = true
      const scrubbed = { ...ch }
      scrubbed.avatarHandle = null
      scrubbed.hostIdentityBundle = buildDeletedBiometricBundle(chBundle, deletedAt)
      if (scrubbed.referenceImage && chBundle?.plates?.front0DegUrl === scrubbed.referenceImage) {
        scrubbed.referenceImage = undefined
        scrubbed.imageUrl = undefined
      }
      return scrubbed
    })

    if (mutated) {
      await project.update({
        metadata: {
          ...md,
          visionPhase: {
            ...vp,
            characters: nextChars,
          },
        },
      })
      updatedProjectIds.push(project.id)
    }
  }

  // Tombstone VoiceConsent records & collect any additional consent audio URLs
  const tombstonedConsentIds: string[] = []
  for (const cid of consentIds) {
    const row = await VoiceConsent.findOne({
      where: { id: cid, user_id: args.userId },
    }).catch(() => null)
    if (row) {
      if (row.consent_audio_url) blobUrlsToDelete.add(row.consent_audio_url)
      if (Array.isArray(row.sample_audio_urls)) {
        for (const u of row.sample_audio_urls) {
          if (typeof u === 'string' && u.trim()) blobUrlsToDelete.add(u.trim())
        }
      }
      await row
        .update({
          consent_status: 'expired',
          consent_audio_url: null,
          sample_audio_urls: [],
          expires_at: new Date(deletedAt),
        })
        .catch(() => {})
      tombstonedConsentIds.push(row.id)
    }
  }

  // Revoke & delete cloned voices
  const revokedElevenLabsVoiceIds: string[] = []
  for (const vid of elevenVoiceIds) {
    const ok = await deleteEleven(vid)
    if (ok) revokedElevenLabsVoiceIds.push(vid)
    await UserVoiceClone.update(
      {
        is_active: false,
        archived_at: new Date(deletedAt),
        archived_reason: 'user_deleted',
      },
      { where: { user_id: args.userId, elevenlabs_voice_id: vid } }
    ).catch(() => {})
  }

  // Hard-delete all collected biometric blobs from storage
  const deletedBlobUrls: string[] = []
  const failedBlobUrls: string[] = []
  for (const url of blobUrlsToDelete) {
    const ok = await deleteBlob(url)
    if (ok) deletedBlobUrls.push(url)
    else failedBlobUrls.push(url)
  }

  // Scrub Continuity Library ReferenceAsset row (keeping non-biometric placeholder or archiving)
  if (assetRow) {
    const prevAttrs = (assetRow.attributes || {}) as Record<string, unknown>
    const prevBundle = (prevAttrs.hostIdentityBundle || null) as Partial<HostIdentityBundle> | null
    assetRow.reference_image_url = null
    assetRow.attributes = {
      ...prevAttrs,
      avatarHandle: null,
      headshotUrl: undefined,
      fullBodyUrl: undefined,
      voiceId: undefined,
      hostIdentityBundle: buildDeletedBiometricBundle(prevBundle, deletedAt) as unknown as Record<
        string,
        unknown
      >,
    }
    await assetRow.save()
  }

  return {
    success: true,
    assetId: args.assetId || args.characterId || '',
    deletedBlobUrls,
    failedBlobUrls,
    revokedElevenLabsVoiceIds,
    tombstonedConsentIds,
    updatedProjectIds,
    deletedAt,
  }
}
