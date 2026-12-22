import { NextRequest, NextResponse } from 'next/server'
import Project from '../../../../models/Project'
import { sequelize } from '../../../../config/database'
import { generateSceneDirection } from '@/lib/sceneGeneration/generateDirection'
import { mergeSceneForDirection } from '@/lib/sceneGeneration/mergeSceneForDirection'
import { applyBeatsToScene, ensureSceneBeats, getSceneBeats } from '@/lib/script/beatMigration'
import { syncBeatStillPromptToDirection } from '@/lib/storyboard/syncBeatStillPrompt'
import { refreshProductionSegmentVideoPrompts } from '@/lib/scene/syncBeatVideoPrompt'
import { generateSceneContentHash, stampSceneDirectionContentHash } from '@/lib/utils/contentHash'
import { mergeScenePreservingMedia } from '@/lib/storyboard/mergeSceneMedia'
import { readFilmingStyleFromMetadata } from '@/lib/script/filmingStyle'
import { isGeminiTimeoutError } from '@/lib/vertexai/geminiTextFallback'

export const maxDuration = 300
export const runtime = 'nodejs'

/** Leave a 60s cushion for DB row lock + persistence before Vercel's 300s SIGKILL. */
const SCENE_DIRECTION_ROUTE_SOFT_DEADLINE_MS = 240_000
const SCENE_DIRECTION_PRIMARY_TIMEOUT_MS = 95_000

interface GenerateDirectionRequest {
  projectId: string
  sceneIndex: number
  scene: {
    heading?: string | { text: string }
    action?: string
    visualDescription?: string
    narration?: string
    dialogue?: Array<{ character: string; text?: string; line?: string }>
    characters?: string[]
    [key: string]: any
  }
}

export async function POST(req: NextRequest) {
  const requestStartedAt = Date.now()
  try {
    const { projectId, sceneIndex, scene }: GenerateDirectionRequest = await req.json()

    if (!projectId || sceneIndex === undefined || !scene) {
      return NextResponse.json(
        { success: false, error: 'Missing required fields: projectId, sceneIndex, or scene' },
        { status: 400 }
      )
    }

    await sequelize.authenticate()

    const project = await Project.findByPk(projectId)
    if (!project) {
      return NextResponse.json(
        { success: false, error: 'Project not found' },
        { status: 404 }
      )
    }

    const initialMetadata = project.metadata || {}
    const initialVisionPhase = initialMetadata.visionPhase || {}
    const initialScript = initialVisionPhase.script || {}
    const initialScriptScenes =
      initialScript.script?.scenes || initialScript.scenes || []

    if (sceneIndex < 0 || sceneIndex >= initialScriptScenes.length) {
      return NextResponse.json(
        { success: false, error: `Invalid scene index: ${sceneIndex}` },
        { status: 400 }
      )
    }

    const dbScene = initialScriptScenes[sceneIndex] as Record<string, unknown>
    const sceneForDirection = mergeSceneForDirection(
      dbScene,
      scene as Record<string, unknown>
    )

    const filmingStyle = readFilmingStyleFromMetadata(
      initialMetadata as Record<string, unknown> | undefined
    )
    const elapsedBeforeLlmMs = Date.now() - requestStartedAt
    const totalTimeoutMs = Math.max(
      45_000,
      SCENE_DIRECTION_ROUTE_SOFT_DEADLINE_MS - elapsedBeforeLlmMs
    )
    const timeoutMs = Math.min(SCENE_DIRECTION_PRIMARY_TIMEOUT_MS, totalTimeoutMs)

    let sceneDirection
    try {
      const result = await generateSceneDirection({
        scene: sceneForDirection,
        sceneIndex,
        filmingStyle,
        signal: req.signal,
        timeoutMs,
        totalTimeoutMs,
      })
      sceneDirection = result.sceneDirection
    } catch (error: any) {
      if (req.signal?.aborted || error?.name === 'AbortError') {
        return NextResponse.json(
          { success: false, error: 'Scene direction request cancelled' },
          { status: 499 }
        )
      }
      const timedOut = isGeminiTimeoutError(error)
      console.error('[Scene Direction] Generation error:', error)
      return NextResponse.json(
        {
          success: false,
          error: timedOut
            ? 'Scene direction timed out while generating — please retry.'
            : 'Failed to generate scene direction',
          details: error?.message || 'Unknown error',
        },
        { status: timedOut ? 504 : 500 }
      )
    }

    // Re-read after Gemini under row lock so we patch sceneDirection onto the latest DB snapshot,
    // not the ~25s-stale snapshot from request start (avoids clobbering concurrent edits/stills).
    const applyDirectionUpdate = async (fresh: any, transaction?: any) => {
      const metadata = fresh.metadata || {}
      const visionPhase = metadata.visionPhase || {}
      const script = visionPhase.script || {}
      const scriptScenes = script.script?.scenes || script.scenes || []

      if (sceneIndex < 0 || sceneIndex >= scriptScenes.length) {
        return { kind: 'invalid_index' as const }
      }

      let persistedDirection = sceneDirection
      const updatedScenes = scriptScenes.map((s: any, idx: number) => {
        if (idx !== sceneIndex) return s
        const stampedDirection =
          sceneDirection && typeof sceneDirection === 'object'
            ? {
                ...sceneDirection,
                basedOnContentHash: generateSceneContentHash(s),
              }
            : sceneDirection
        const ensured = ensureSceneBeats({
          ...s,
          sceneDirection: stampedDirection,
        } as Record<string, unknown>)
        const beats = getSceneBeats(ensured)
        const syncedBeats = beats.map((beat) =>
          beat.beatDirection
            ? syncBeatStillPromptToDirection(beat, {
                sceneIndex: idx,
                lookbook: visionPhase.lookbook,
                artStyleAnchor: visionPhase.artStyle,
              })
            : beat
        )
        let nextScene = applyBeatsToScene(ensured, syncedBeats)
        if (Array.isArray(nextScene.segments) && nextScene.segments.length > 0) {
          const refreshedSegments = refreshProductionSegmentVideoPrompts(
            nextScene.segments as any[],
            nextScene,
            { allBeats: true }
          )
          if (refreshedSegments) {
            nextScene = { ...nextScene, segments: refreshedSegments }
          }
        }
        const merged = stampSceneDirectionContentHash(
          mergeScenePreservingMedia(s, nextScene) as Record<string, any>
        )
        if (merged?.sceneDirection && typeof merged.sceneDirection === 'object') {
          persistedDirection = merged.sceneDirection
        }
        return merged
      })

      const updatedScript = script.script
        ? { ...script, script: { ...script.script, scenes: updatedScenes } }
        : { ...script, scenes: updatedScenes }

      await fresh.update(
        {
          metadata: {
            ...metadata,
            visionPhase: {
              ...visionPhase,
              script: updatedScript,
              scenes: updatedScenes,
            },
          },
        },
        transaction ? { transaction } : undefined
      )

      return { kind: 'ok' as const, sceneDirection: persistedDirection }
    }

    const persistOutcome =
      typeof (sequelize as { transaction?: unknown })?.transaction === 'function'
        ? await sequelize.transaction(async (transaction) => {
            const fresh = await Project.findByPk(projectId, {
              transaction,
              lock: transaction.LOCK?.UPDATE,
            })
            if (!fresh) return { kind: 'not_found' as const }
            return applyDirectionUpdate(fresh, transaction)
          })
        : await (async () => {
            const fresh = await Project.findByPk(projectId)
            if (!fresh) return { kind: 'not_found' as const }
            return applyDirectionUpdate(fresh)
          })()

    if (persistOutcome.kind === 'not_found') {
      return NextResponse.json(
        { success: false, error: 'Project not found after direction generation' },
        { status: 404 }
      )
    }
    if (persistOutcome.kind === 'invalid_index') {
      return NextResponse.json(
        { success: false, error: `Invalid scene index after refresh: ${sceneIndex}` },
        { status: 400 }
      )
    }

    console.log(
      '[Scene Direction] Successfully generated and saved direction for scene',
      sceneIndex
    )

    return NextResponse.json({
      success: true,
      sceneDirection: persistOutcome.sceneDirection ?? sceneDirection,
    })
  } catch (error: any) {
    console.error('[Scene Direction] Error:', error)
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to generate scene direction' },
      { status: 500 }
    )
  }
}
