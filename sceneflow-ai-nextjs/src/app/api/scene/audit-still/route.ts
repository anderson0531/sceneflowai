/**
 * POST /api/scene/audit-still
 *
 * On-demand / UI-triggered VLM continuity audit for an existing beat still.
 * Runs the same non-resampling Gemini Flash Vision critic as the async post-upload
 * auto-flagger and persists `storyboardImageReferenceStatus` + defect/repair metadata
 * onto the matching beat.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Project from '../../../../models/Project'
import { ensureDatabaseConnection } from '../../../../config/database'
import {
  selectFullContinuityAuditPlates,
  type ReferenceAdherencePlate,
} from '@/lib/imagen/referenceAdherence'
import { auditAndPersistBeatStillContinuity } from '@/lib/scene/auditStillContinuityAsync'
import { getSceneBeats } from '@/lib/script/beatMigration'

export const maxDuration = 30
export const runtime = 'nodejs'

interface AuditStillRequestBody {
  projectId: string
  sceneIndex: number
  beatId?: string
  beatIndex?: number
  imageUrl?: string
  shotType?: string
  plates?: ReferenceAdherencePlate[]
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ success: false, error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as AuditStillRequestBody
    const { projectId, sceneIndex, beatId, beatIndex } = body

    if (!projectId || typeof sceneIndex !== 'number' || sceneIndex < 0) {
      return NextResponse.json(
        { success: false, error: 'projectId and valid sceneIndex are required' },
        { status: 400 }
      )
    }

    await ensureDatabaseConnection()
    const project = await Project.findByPk(projectId)
    if (!project) {
      return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 })
    }

    const ownerId = (project as any).user_id
    if (ownerId && ownerId !== session.user?.id && ownerId !== session.user?.email) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 })
    }

    const metadata = ((project as any).metadata || {}) as Record<string, any>
    const visionPhase = (metadata.visionPhase || {}) as Record<string, any>
    const storedScript = visionPhase.script || {}
    const scenes: any[] = storedScript.script?.scenes || storedScript.scenes || []
    const scene = scenes[sceneIndex]
    if (!scene) {
      return NextResponse.json({ success: false, error: 'Scene not found' }, { status: 404 })
    }

    const beats = getSceneBeats(scene)
    const beat =
      (beatId ? beats.find((b) => b.beatId === beatId) : undefined) ??
      (typeof beatIndex === 'number' && beatIndex >= 0 ? beats[beatIndex] : undefined)

    if (!beat) {
      return NextResponse.json({ success: false, error: 'Beat not found' }, { status: 404 })
    }

    const imageUrl = (body.imageUrl || beat.storyboardImageUrl || '').trim()
    if (!imageUrl) {
      return NextResponse.json(
        { success: false, error: 'Beat does not have a generated still imageUrl to audit' },
        { status: 400 }
      )
    }

    let plates: ReferenceAdherencePlate[] = Array.isArray(body.plates) ? body.plates : []
    if (plates.length === 0) {
      const characters: any[] = Array.isArray(visionPhase.characters) ? visionPhase.characters : []
      const refs = (visionPhase.references || {}) as Record<string, any>
      const locations: any[] = Array.isArray(refs.locationReferences) ? refs.locationReferences : []
      const objects: any[] = Array.isArray(refs.objectReferences) ? refs.objectReferences : []

      const castNames = new Set(
        (Array.isArray(beat.beatDirection?.castInFrame) ? beat.beatDirection.castInFrame : [])
          .map((n) => String(n || '').trim().toLowerCase())
          .filter(Boolean)
      )
      if (castNames.size === 0 && beat.character && beat.character.toUpperCase() !== 'NARRATOR') {
        castNames.add(beat.character.trim().toLowerCase())
      }

      const matchedChars = characters.filter((c) => {
        const name = String(c?.name || '').trim().toLowerCase()
        return name && castNames.has(name)
      })

      const propNames = new Set(
        (Array.isArray(beat.beatDirection?.keyProps) ? beat.beatDirection.keyProps : [])
          .map((p) => String(p || '').trim().toLowerCase())
          .filter(Boolean)
      )
      const matchedObjects = objects.filter((o) => {
        const name = String(o?.name || '').trim().toLowerCase()
        return name && propNames.has(name) && o?.imageUrl
      })

      const sceneHeadingLower = String(scene.heading || '').toLowerCase()
      const matchedLocations = locations.filter((l) => {
        const locName = String(l?.location || l?.name || '').trim().toLowerCase()
        return locName && sceneHeadingLower.includes(locName) && l?.imageUrl
      })

      plates = selectFullContinuityAuditPlates({
        identities: matchedChars.map((c) => ({
          name: c.name,
          imageUrl: c.referenceImage || c.imageUrl,
        })),
        wardrobes: matchedChars
          .map((c) => {
            const wUrl = c.defaultWardrobeImageUrl || c.wardrobeImageUrl
            return wUrl ? { name: `${c.name} wardrobe`, imageUrl: wUrl } : null
          })
          .filter((w): w is { name: string; imageUrl: string } => Boolean(w)),
        locations: matchedLocations.map((l) => ({
          name: l.location || l.name,
          imageUrl: l.imageUrl,
        })),
        objects: matchedObjects.map((o) => ({
          name: o.name,
          description: o.description,
          imageUrl: o.imageUrl,
        })),
      })
    }

    const outcome = await auditAndPersistBeatStillContinuity({
      projectId,
      sceneIndex,
      beatId: beat.beatId,
      beatIndex: typeof beatIndex === 'number' ? beatIndex : beats.findIndex((b) => b.beatId === beat.beatId),
      imageUrl,
      shotType: body.shotType || beat.beatDirection?.shotType || null,
      plates,
      retryIfUrlNotYetSaved: false,
    })

    return NextResponse.json({
      success: true,
      ...outcome,
    })
  } catch (error: any) {
    console.error('[API /api/scene/audit-still] Error:', error)
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to audit still continuity' },
      { status: 500 }
    )
  }
}
