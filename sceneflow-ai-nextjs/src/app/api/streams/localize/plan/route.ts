/**
 * POST /api/streams/localize/plan
 *
 * Deterministically inspects all scenes/shots in a project and builds an editable,
 * credit-quoted `MultilanguagePlan` (Regenerate vs Dub) without spending any credits.
 */

import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import Project from '@/models/Project'
import { resolveStoryboardScenes } from '@/lib/storyboard/resolveStoryboardScenes'
import {
  buildMultilanguagePlan,
  type HybridStrategyPreset,
  type RegenResolutionPolicy,
} from '@/lib/streams/hybridShotClassifier'
import type { ActiveLanguageShotMethod } from '@/lib/scene/languageShotLocalize'
import type { SceneProductionData } from '@/components/vision/scene-production/types'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions)
    const userId = session?.user?.id || session?.user?.email
    if (!userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = (await req.json()) as {
      projectId?: string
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

    const metadata = (project.metadata || {}) as Record<string, any>
    const visionPhase = (metadata.visionPhase || {}) as Record<string, any>
    const scenes = resolveStoryboardScenes({
      script: visionPhase.script,
      visionPhaseScenes: visionPhase.scenes,
    }) as Array<Record<string, unknown>>
    const sceneProductions: Record<string, SceneProductionData | undefined> =
      (visionPhase.production?.scenes as Record<string, SceneProductionData | undefined>) ?? {}

    const plan = buildMultilanguagePlan({
      projectMetadata: metadata,
      scenes,
      sceneProductions,
      targetLanguages: Array.isArray(body.targetLanguages) ? body.targetLanguages : [],
      preset: body.preset,
      includeSignageRegen: body.includeSignageRegen,
      resolutionPolicy: body.resolutionPolicy,
      missingOnly: body.missingOnly,
      concurrency: body.concurrency,
      shotMethodOverrides: body.shotMethodOverrides,
      signageOverrides: body.signageOverrides,
      sceneIndices: body.sceneIndices,
    })

    return NextResponse.json({ success: true, plan })
  } catch (error) {
    console.error('[StreamsLocalizePlan] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to build multilanguage plan' },
      { status: 500 }
    )
  }
}
