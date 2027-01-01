/**
 * POST /api/streams/localize/start
 *
 * Approves a Hybrid Multilanguage Stream plan, persists the shot choices into
 * `mixerSettingsByLanguage`, creates a durable Postgres `GenerationJob`, and
 * launches autonomous concurrent server execution via Inngest (or HTTP step fallback).
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getSessionUserId } from '@/lib/auth/sessionUser'
import Project from '@/models/Project'
import { resolveStoryboardScenes } from '@/lib/storyboard/resolveStoryboardScenes'
import {
  buildMultilanguagePlan,
  type HybridStrategyPreset,
  type MultilanguagePlan,
  type RegenResolutionPolicy,
} from '@/lib/streams/hybridShotClassifier'
import type { ActiveLanguageShotMethod } from '@/lib/scene/languageShotLocalize'
import type { SceneProductionData } from '@/components/vision/scene-production/types'
import { startMultilanguageStreamJob } from '@/lib/jobs/multilanguageStreamWorker'

export const dynamic = 'force-dynamic'
export const maxDuration = 60

export async function POST(req: NextRequest) {
  try {
    const internalSecret = process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal'
    const isInternal = req.headers.get('x-internal-job') === internalSecret
    const internalUserId = isInternal ? req.headers.get('x-user-id')?.trim() || undefined : undefined

    const session = isInternal ? null : await getServerSession(authOptions)
    const accountUserId = internalUserId || (await getSessionUserId()) || session?.user?.id
    if (!accountUserId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as {
      projectId?: string
      plan?: MultilanguagePlan
      targetLanguages?: string[]
      preset?: HybridStrategyPreset
      includeSignageRegen?: boolean
      resolutionPolicy?: RegenResolutionPolicy
      missingOnly?: boolean
      concurrency?: number
      shotMethodOverrides?: Record<string, ActiveLanguageShotMethod>
      signageOverrides?: Record<string, string>
      sceneIndices?: number[]
    }

    if (!body.projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
    }

    const project = await Project.findByPk(body.projectId)
    if (!project) {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }

    // Recompute authoritative server-side plan with caller's approved overrides so pricing &
    // segment IDs always match current Postgres state cleanly.
    const metadata = (project.metadata || {}) as Record<string, any>
    const visionPhase = (metadata.visionPhase || {}) as Record<string, any>
    const scenes = resolveStoryboardScenes({
      script: visionPhase.script,
      visionPhaseScenes: visionPhase.scenes,
    }) as Array<Record<string, unknown>>
    const sceneProductions: Record<string, SceneProductionData | undefined> =
      (visionPhase.production?.scenes as Record<string, SceneProductionData | undefined>) ?? {}

    const approvedOverrides: Record<string, ActiveLanguageShotMethod> = {
      ...(body.shotMethodOverrides || {}),
    }
    const approvedSignage: Record<string, string> = {
      ...(body.signageOverrides || {}),
    }
    if (body.plan?.scenes) {
      for (const s of body.plan.scenes) {
        for (const sh of s.shots) {
          if (sh.segmentId && !approvedOverrides[sh.segmentId]) {
            approvedOverrides[sh.segmentId] = sh.method
          }
          if (sh.segmentId && sh.signageTextOverride && !approvedSignage[sh.segmentId]) {
            approvedSignage[sh.segmentId] = sh.signageTextOverride
          }
        }
      }
    }

    const plan = buildMultilanguagePlan({
      projectMetadata: metadata,
      scenes,
      sceneProductions,
      targetLanguages: body.targetLanguages ?? body.plan?.targetLanguages ?? [],
      preset: body.preset ?? body.plan?.preset ?? 'hybrid_cinema',
      includeSignageRegen:
        body.includeSignageRegen ?? body.plan?.includeSignageRegen ?? false,
      resolutionPolicy:
        body.resolutionPolicy ?? body.plan?.resolutionPolicy ?? 'match_master',
      missingOnly: body.missingOnly ?? body.plan?.missingOnly ?? true,
      concurrency: body.concurrency ?? body.plan?.concurrency ?? 4,
      shotMethodOverrides: approvedOverrides,
      signageOverrides: approvedSignage,
      sceneIndices: body.sceneIndices,
    })

    if (plan.targetLanguages.length === 0) {
      return NextResponse.json(
        { error: 'Select at least one target language different from the Master language' },
        { status: 400 }
      )
    }

    const { jobId, dispatchedVia } = await startMultilanguageStreamJob({
      userId: accountUserId,
      projectId: body.projectId,
      plan,
    })

    return NextResponse.json({
      success: true,
      jobId,
      dispatchedVia,
      status: 'processing',
      plan,
    })
  } catch (error) {
    console.error('[StreamsLocalizeStart] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to start multilanguage build' },
      { status: 500 }
    )
  }
}
