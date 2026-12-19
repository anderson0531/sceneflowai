import { NextRequest, NextResponse } from 'next/server'
import { put } from '@vercel/blob'
import { sequelize } from '@/config/database'
import CollabSession from '@/models/CollabSession'
import ClientAssetSubmission, { type ContinuitySlotType } from '@/models/ClientAssetSubmission'
import Project from '@/models/Project'
import { resolveBlueprintShareByToken } from '@/lib/blueprint/shareSession'
import { sessionDbId } from '@/lib/blueprint/shareAuth'
import { sanitizeCustomerImageUpload } from '@/lib/producer/quarantineCheck'
import { ensureProducerPlatformSchema } from '@/lib/database/migrateProducerPlatform'
import type {
  BlueprintContinuityReferencePhoto,
  BlueprintSessionPayload,
} from '@/lib/blueprint/shareTypes'

export const runtime = 'nodejs'
export const maxDuration = 60

type RouteCtx = { params: Promise<{ token: string }> }

const ALLOWED_BLUEPRINT_SLOT_TYPES = new Set<'character' | 'location' | 'prop'>([
  'character',
  'location',
  'prop',
])

const MAX_CONTINUITY_PHOTOS_PER_BLUEPRINT = 16

/**
 * Mirrors an uploaded customer Blueprint reference photo onto `Project.metadata.visionPhase`
 * so if the customer later books Production, the Continuity Library starts pre-populated
 * with zero rework.
 */
async function mirrorPhotoOntoProjectVisionPhase(input: {
  projectId: string
  photo: BlueprintContinuityReferencePhoto
}): Promise<void> {
  const project = await Project.findByPk(input.projectId).catch(() => null)
  if (!project) return
  const md = ((project.metadata || {}) as Record<string, any>)
  const vp = { ...(md.visionPhase || {}) }
  const needle = input.photo.slotName.trim().toLowerCase()

  if (input.photo.slotType === 'character') {
    const chars = Array.isArray(vp.characters) ? vp.characters.map((c: any) => ({ ...c })) : []
    const idx = chars.findIndex(
      (c: any) =>
        String(c?.id || '') === input.photo.slotId ||
        String(c?.name || '').trim().toLowerCase() === needle
    )
    if (idx >= 0) {
      chars[idx].referenceImage = input.photo.imageUrl
      chars[idx].imageUrl = chars[idx].imageUrl || input.photo.imageUrl
      chars[idx].clientUploadedReference = true
    } else {
      chars.push({
        id: input.photo.slotId,
        name: input.photo.slotName,
        role: 'Subject',
        referenceImage: input.photo.imageUrl,
        imageUrl: input.photo.imageUrl,
        clientUploadedReference: true,
      })
    }
    vp.characters = chars
  } else if (input.photo.slotType === 'location') {
    const refs = { ...(vp.references || {}) }
    const locs = Array.isArray(refs.sceneReferences)
      ? refs.sceneReferences.map((l: any) => ({ ...l }))
      : []
    const idx = locs.findIndex(
      (l: any) =>
        String(l?.id || '') === input.photo.slotId ||
        String(l?.name || '').trim().toLowerCase() === needle
    )
    if (idx >= 0) {
      locs[idx].imageUrl = input.photo.imageUrl
      locs[idx].clientUploadedReference = true
    } else {
      locs.push({
        id: input.photo.slotId,
        name: input.photo.slotName,
        imageUrl: input.photo.imageUrl,
        clientUploadedReference: true,
      })
    }
    refs.sceneReferences = locs
    vp.references = refs
  } else if (input.photo.slotType === 'prop') {
    const refs = { ...(vp.references || {}) }
    const props = Array.isArray(refs.objectReferences)
      ? refs.objectReferences.map((p: any) => ({ ...p }))
      : []
    const idx = props.findIndex(
      (p: any) =>
        String(p?.id || '') === input.photo.slotId ||
        String(p?.name || '').trim().toLowerCase() === needle
    )
    if (idx >= 0) {
      props[idx].imageUrl = input.photo.imageUrl
      props[idx].clientUploadedReference = true
    } else {
      props.push({
        id: input.photo.slotId,
        name: input.photo.slotName,
        imageUrl: input.photo.imageUrl,
        clientUploadedReference: true,
      })
    }
    refs.objectReferences = props
    vp.references = refs
  }

  await project.update({
    metadata: {
      ...md,
      visionPhase: vp,
    },
  })
}

export async function POST(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    await sequelize.authenticate()
    await ensureProducerPlatformSchema()

    const resolved = await resolveBlueprintShareByToken(token)
    if (!resolved) {
      return NextResponse.json({ success: false, error: 'Blueprint session not found' }, { status: 404 })
    }
    if (resolved.accessRole === 'guest_reviewer') {
      return NextResponse.json(
        {
          success: false,
          error: 'GUEST_READ_ONLY: Only the primary customer can upload continuity reference photos.',
        },
        { status: 403 }
      )
    }

    const { session, payload } = resolved
    const allowPhotoIteration =
      payload.shareSettings?.allowPhotoLikenessIteration !== false &&
      payload.shareSettings?.brandProfileSnapshot?.blueprintDeliveryConfig
        ?.allowPhotoLikenessIteration !== false
    if (!allowPhotoIteration) {
      return NextResponse.json(
        {
          success: false,
          error: 'Photo-likeness Blueprint uploads are not enabled for this link.',
        },
        { status: 403 }
      )
    }

    if (payload.shareSettings?.approvalStatus === 'approved') {
      return NextResponse.json(
        {
          success: false,
          error: 'BLUEPRINT_LOCKED: This Blueprint has already been approved.',
        },
        { status: 409 }
      )
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const slotId = String(formData.get('slotId') || '').trim().slice(0, 120)
    const slotTypeRaw = String(formData.get('slotType') || 'character').trim() as
      | 'character'
      | 'location'
      | 'prop'
    const slotName = String(formData.get('slotName') || 'Reference').trim().slice(0, 160)
    const caption = formData.get('caption') ? String(formData.get('caption')).slice(0, 500) : null

    if (!file || !slotId || !slotName) {
      return NextResponse.json(
        { success: false, error: 'file, slotId, and slotName are required' },
        { status: 400 }
      )
    }

    const slotType = ALLOWED_BLUEPRINT_SLOT_TYPES.has(slotTypeRaw) ? slotTypeRaw : 'character'

    const rawBuffer = Buffer.from(await file.arrayBuffer())
    const sanitized = await sanitizeCustomerImageUpload({
      buffer: rawBuffer,
      mimeType: file.type || 'image/jpeg',
      caption,
    })

    if (!sanitized.ok) {
      return NextResponse.json(
        { success: false, error: sanitized.error },
        { status: sanitized.status }
      )
    }
    if (sanitized.quarantine.status === 'flagged') {
      return NextResponse.json(
        {
          success: false,
          error: sanitized.quarantine.reason || 'Caption flagged by safety filter',
        },
        { status: 422 }
      )
    }

    const projectId = String((session as { project_id?: string }).project_id || payload.projectId || '')
    const ownerUserId = String((session as { owner_user_id?: string }).owner_user_id || '')
    const safeSlotSegment = slotId.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 80)
    const blobKey = `projects/${projectId || 'blueprint'}/blueprint-continuity/${safeSlotSegment}-${Date.now()}.jpg`
    const blob = await put(blobKey, sanitized.sanitizedBuffer, {
      access: 'public',
      contentType: sanitized.outputMimeType,
    })

    let submissionId: string | undefined
    if (projectId && ownerUserId) {
      try {
        const sub = await ClientAssetSubmission.create({
          collab_session_id: sessionDbId(session),
          project_id: projectId,
          owner_user_id: ownerUserId,
          slot_id: slotId,
          slot_type: slotType as ContinuitySlotType,
          slot_name: slotName,
          customer_name: payload.shareSettings?.customerName || 'Client',
          customer_email: payload.shareSettings?.customerEmail || null,
          blob_url: blob.url,
          mime_type: sanitized.outputMimeType,
          file_size_bytes: sanitized.sanitizedBuffer.length,
          caption,
          metadata: {
            mediaKind: 'image',
            source: 'blueprint_photo_likeness',
            exifStripped: true,
          },
          quarantine_status: 'clean',
          approval_status: 'approved',
        })
        submissionId = sub.id
      } catch (subErr) {
        console.warn('[blueprint/upload-continuity] Submission audit row warning:', subErr)
      }
    }

    const nowIso = new Date().toISOString()
    const newPhoto: BlueprintContinuityReferencePhoto = {
      slotId,
      slotType,
      slotName,
      imageUrl: blob.url,
      uploadedAt: nowIso,
      ...(submissionId ? { submissionId } : {}),
    }

    const existingPhotos = Array.isArray(payload.continuityReferencePhotos)
      ? payload.continuityReferencePhotos
      : []
    const nextPhotos = [
      ...existingPhotos.filter((p) => p.slotId !== slotId),
      newPhoto,
    ].slice(-MAX_CONTINUITY_PHOTOS_PER_BLUEPRINT)

    const nextPayload: BlueprintSessionPayload = {
      ...payload,
      continuityReferencePhotos: nextPhotos,
    }

    await CollabSession.update(
      { payload: nextPayload as unknown as Record<string, unknown> },
      { where: { id: sessionDbId(session) } }
    )

    if (projectId) {
      await mirrorPhotoOntoProjectVisionPhase({ projectId, photo: newPhoto }).catch((err) => {
        console.warn('[blueprint/upload-continuity] VisionPhase mirror warning:', err)
      })
    }

    return NextResponse.json({
      success: true,
      photo: newPhoto,
      continuityReferencePhotos: nextPhotos,
    })
  } catch (err: unknown) {
    console.error('[blueprint/share/upload-continuity] POST Error:', err)
    const message = err instanceof Error ? err.message : 'Upload failed'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest, ctx: RouteCtx) {
  try {
    const { token } = await ctx.params
    await sequelize.authenticate()

    const resolved = await resolveBlueprintShareByToken(token)
    if (!resolved) {
      return NextResponse.json({ success: false, error: 'Blueprint session not found' }, { status: 404 })
    }
    if (resolved.accessRole === 'guest_reviewer') {
      return NextResponse.json({ success: false, error: 'GUEST_READ_ONLY' }, { status: 403 })
    }

    const slotId = req.nextUrl.searchParams.get('slotId')?.trim()
    if (!slotId) {
      return NextResponse.json({ success: false, error: 'slotId query param is required' }, { status: 400 })
    }

    const existingPhotos = Array.isArray(resolved.payload.continuityReferencePhotos)
      ? resolved.payload.continuityReferencePhotos
      : []
    const nextPhotos = existingPhotos.filter((p) => p.slotId !== slotId)

    await CollabSession.update(
      {
        payload: {
          ...resolved.payload,
          continuityReferencePhotos: nextPhotos,
        } as unknown as Record<string, unknown>,
      },
      { where: { id: sessionDbId(resolved.session) } }
    )

    return NextResponse.json({
      success: true,
      continuityReferencePhotos: nextPhotos,
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to remove photo'
    return NextResponse.json({ success: false, error: message }, { status: 500 })
  }
}
