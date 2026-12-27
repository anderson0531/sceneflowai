import { NextRequest, NextResponse } from 'next/server'
import { QueryTypes } from 'sequelize'
import Project from '../../../../../models/Project'
import { sequelize } from '../../../../../config/database'
import { deriveSegmentsFromBeats } from '@/lib/scene/deriveSegmentsFromBeats'
import { isBeatFirstPipelineEnabled } from '@/lib/script/beatMigration'
import { resolveProjectArtStyle } from '@/lib/vision/artStyle'
import {
  beatOwnVideoPromptFingerprint,
  compileBeatVideoPromptFromDirection,
  sameBeatOwnVideoPrompt,
} from '@/lib/scene/beatVideoPromptCompiler'
import { buildSceneStateLedger } from '@/lib/scene/sceneStateLedger'
import {
  parsePersistedMusicCues,
  resolveBeatMusicCue,
} from '@/lib/script/sceneMusicCues'
import type { DetailedSceneDirection } from '@/types/scene-direction'
import { getSceneBeats, isBeatExcluded } from '@/lib/script/beatMigration'
import {
  findSceneById,
  getVisionScriptScenes,
} from '@/lib/script/resolveSceneById'
import {
  resolveLiveTake,
  segmentHasPlayableVideo,
  unionRowsById,
} from '@/lib/storyboard/mediaVersions'
import { mergeScenePreservingMedia } from '@/lib/storyboard/mergeSceneMedia'
import type { SceneSegment } from '@/components/vision/scene-production/types'

export const runtime = 'nodejs'
export const maxDuration = 120

interface DeriveSegmentsBody {
  projectId: string
  /** Apply recommended split for this beat before deriving. */
  extendBeatId?: string
  /** Skip storyboard approval check (legacy / admin). */
  skipApprovalCheck?: boolean
  /** Active production language for TTS duration–aware extension planning. */
  language?: string
  /** Existing segments to merge generated assets into after re-derive. */
  existingSegments?: import('@/components/vision/scene-production/types').SceneSegment[]
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ sceneId: string }> }
) {
  try {
    const { sceneId } = await context.params
    const body = (await req.json()) as DeriveSegmentsBody
    const { projectId, extendBeatId, skipApprovalCheck, language, existingSegments } = body

    if (!projectId) {
      return NextResponse.json({ error: 'projectId is required' }, { status: 400 })
    }

    if (!isBeatFirstPipelineEnabled() && !skipApprovalCheck) {
      return NextResponse.json(
        {
          error: 'Beat-first pipeline is disabled',
          hint: 'Set BEAT_FIRST_PIPELINE=true or NEXT_PUBLIC_BEAT_FIRST_PIPELINE=true',
        },
        { status: 403 }
      )
    }

    await sequelize.authenticate()

    const runDeriveOnMatchedScene = (
      matchedScene: Record<string, unknown>,
      sceneIndex: number,
      artStyleId: string,
      storedSegments: SceneSegment[]
    ) => {
      const segmentsToKeep = unionProductionSegments(storedSegments, existingSegments)
      const deriveOptions = {
        requireApproved: false,
        language: language ?? 'en',
        existingSegments: segmentsToKeep,
      }
      void skipApprovalCheck
      void extendBeatId
      const result = deriveSegmentsFromBeats(matchedScene, deriveOptions)
      if (result.errors.length > 0) {
        return { kind: 'derive_errors' as const, errors: result.errors }
      }
      const rawWorkingScene = {
        ...(result.updatedScene ?? matchedScene),
      } as Record<string, unknown>
      if (rawWorkingScene.storyboardStatus !== 'approved') {
        rawWorkingScene.storyboardStatus = 'approved'
        rawWorkingScene.storyboardApprovedAt = new Date().toISOString()
      }
      const workingScene = mergeScenePreservingMedia(
        matchedScene,
        rawWorkingScene
      ) as Record<string, unknown>
      const changed = JSON.stringify(workingScene) !== JSON.stringify(matchedScene)
      return {
        kind: 'ok' as const,
        sceneIndex,
        artStyleId,
        segmentsToKeep,
        result,
        workingScene,
        changed,
      }
    }

    // Fast path: avoid detoasting/re-uploading 20–40 MB of full project metadata just to
    // derive segments for a single scene. Fetch scene stubs + only the single target scene,
    // and jsonb_set ONLY that scene index when it actually changed.
    const tryTargetedDerive = async () => {
      if (typeof (sequelize as { query?: unknown })?.query !== 'function') return null
      return sequelize.transaction(async (transaction) => {
        await sequelize.query(`SET LOCAL lock_timeout = '15000ms'`, { transaction }).catch(() => {})
        const probeRows = await sequelize.query<{
          nested_scenes_type: string | null
          legacy_scenes_type: string | null
          scene_stubs: Array<Record<string, unknown>> | string | null
          legacy_stubs: Array<Record<string, unknown>> | string | null
          stored_segments: SceneSegment[] | string | null
          style_meta: Record<string, unknown> | string | null
        }>(
          `
          SELECT
            jsonb_typeof(metadata->'visionPhase'->'script'->'script'->'scenes') AS nested_scenes_type,
            jsonb_typeof(metadata->'visionPhase'->'scenes') AS legacy_scenes_type,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object(
                'id', elem->>'id',
                'sceneId', elem->>'sceneId',
                'metadataId', elem->>'metadataId',
                'slug', elem->>'slug',
                'sceneNumber', elem->'sceneNumber'
              ) ORDER BY ord)
              FROM jsonb_array_elements(COALESCE(metadata->'visionPhase'->'script'->'script'->'scenes', CAST('[]' AS jsonb))) WITH ORDINALITY AS t(elem, ord)),
              CAST('[]' AS jsonb)
            ) AS scene_stubs,
            COALESCE(
              (SELECT jsonb_agg(jsonb_build_object(
                'id', elem->>'id',
                'sceneId', elem->>'sceneId',
                'metadataId', elem->>'metadataId',
                'slug', elem->>'slug',
                'sceneNumber', elem->'sceneNumber'
              ) ORDER BY ord)
              FROM jsonb_array_elements(COALESCE(metadata->'visionPhase'->'scenes', CAST('[]' AS jsonb))) WITH ORDINALITY AS t(elem, ord)),
              CAST('[]' AS jsonb)
            ) AS legacy_stubs,
            COALESCE(
              metadata #> ARRAY['visionPhase','production','scenes', :sceneId, 'segments'],
              CAST('[]' AS jsonb)
            ) AS stored_segments,
            jsonb_build_object(
              'style', metadata->'style',
              'artStyle', metadata->'artStyle',
              'visualStyle', metadata->'visualStyle',
              'visionPhase', jsonb_build_object(
                'artStyle', metadata->'visionPhase'->'artStyle',
                'visualStyle', metadata->'visionPhase'->'visualStyle',
                'lookbook', jsonb_build_object(
                  'artStyle', metadata->'visionPhase'->'lookbook'->'artStyle',
                  'visualStyle', metadata->'visionPhase'->'lookbook'->'visualStyle'
                )
              )
            ) AS style_meta
          FROM projects
          WHERE id = :projectId
          FOR UPDATE
          `,
          {
            replacements: { projectId, sceneId },
            type: QueryTypes.SELECT,
            transaction,
          }
        )
        const probe = probeRows[0]
        if (!probe) return { kind: 'not_found' as const }
        if (probe.nested_scenes_type !== 'array') return null

        const parseArr = <T,>(v: T[] | string | null | undefined): T[] => {
          if (Array.isArray(v)) return v
          if (typeof v === 'string') {
            try {
              const p = JSON.parse(v)
              return Array.isArray(p) ? p : []
            } catch {
              return []
            }
          }
          return []
        }
        const stubs = parseArr<Record<string, unknown>>(probe.scene_stubs)
        const { index: sceneIndex } = findSceneById(stubs, sceneId)
        if (sceneIndex < 0) return { kind: 'scene_not_found' as const }

        const sceneRows = await sequelize.query<{ scene: Record<string, unknown> | string | null }>(
          `SELECT metadata #> ARRAY['visionPhase','script','script','scenes', :sceneIndexStr] AS scene FROM projects WHERE id = :projectId`,
          {
            replacements: { projectId, sceneIndexStr: String(sceneIndex) },
            type: QueryTypes.SELECT,
            transaction,
          }
        )
        const rawScene = sceneRows[0]?.scene
        const matchedScene =
          typeof rawScene === 'string'
            ? (JSON.parse(rawScene) as Record<string, unknown>)
            : (rawScene as Record<string, unknown> | null)
        if (!matchedScene || typeof matchedScene !== 'object') {
          return { kind: 'scene_not_found' as const }
        }

        const styleMeta =
          typeof probe.style_meta === 'string'
            ? (JSON.parse(probe.style_meta) as Record<string, unknown>)
            : ((probe.style_meta || {}) as Record<string, unknown>)
        const artStyleId = resolveProjectArtStyle(styleMeta)
        const storedSegments = parseArr<SceneSegment>(probe.stored_segments)

        const derived = runDeriveOnMatchedScene(matchedScene, sceneIndex, artStyleId, storedSegments)
        if (derived.kind !== 'ok') return derived

        if (derived.changed) {
          const legacyStubs =
            probe.legacy_scenes_type === 'array'
              ? parseArr<Record<string, unknown>>(probe.legacy_stubs)
              : []
          const legacyIndex =
            legacyStubs.length > 0 ? findSceneById(legacyStubs, sceneId).index : -1
          let expr = `jsonb_set(COALESCE(metadata, CAST('{}' AS jsonb)), ARRAY['visionPhase','script','script','scenes','${sceneIndex}'], CAST(:sceneJson AS jsonb), false)`
          if (legacyIndex >= 0) {
            expr = `jsonb_set(${expr}, ARRAY['visionPhase','scenes','${legacyIndex}'], CAST(:sceneJson AS jsonb), false)`
          }
          await sequelize.query(
            `UPDATE projects SET metadata = ${expr}, updated_at = NOW() WHERE id = :projectId`,
            {
              replacements: {
                projectId,
                sceneJson: JSON.stringify(derived.workingScene),
              },
              type: QueryTypes.UPDATE,
              transaction,
            }
          )
        }

        return derived
      })
    }

    const targetedOutcome = await tryTargetedDerive().catch((fastErr: any) => {
      const code = fastErr?.original?.code || fastErr?.parent?.code || fastErr?.code
      if (code === '55P03' || /lock timeout/i.test(String(fastErr?.message || ''))) {
        throw fastErr
      }
      console.warn('[derive-segments] Targeted path failed; falling back to full load:', fastErr?.message || fastErr)
      return null
    })

    const txOutcome =
      targetedOutcome ??
      (await sequelize.transaction(async (transaction) => {
        if (typeof (sequelize as { query?: unknown })?.query === 'function') {
          await sequelize.query(`SET LOCAL lock_timeout = '15000ms'`, { transaction }).catch(() => {})
        }
        const project = await Project.findByPk(projectId, {
          transaction,
          lock: transaction.LOCK.UPDATE,
        })
        if (!project) {
          return { kind: 'not_found' as const }
        }

        const metadata = project.metadata || {}
        const visionPhase = { ...(metadata.visionPhase || {}) }
        const scenes = [...getVisionScriptScenes(visionPhase as Record<string, unknown>)]
        const { scene: matchedScene, index: sceneIndex } = findSceneById(scenes, sceneId)
        if (sceneIndex < 0 || !matchedScene) {
          return { kind: 'scene_not_found' as const }
        }

        const artStyleId = resolveProjectArtStyle(metadata)
        const storedSegments = readStoredProductionSegments(metadata, sceneId)
        const derived = runDeriveOnMatchedScene(matchedScene, sceneIndex, artStyleId, storedSegments)
        if (derived.kind !== 'ok') return derived

        if (derived.changed) {
          scenes[sceneIndex] = derived.workingScene
          const scriptRoot = visionPhase.script || {}
          const nested = scriptRoot.script || {}
          if (nested.scenes) {
            visionPhase.script = { ...scriptRoot, script: { ...nested, scenes } }
          } else {
            visionPhase.script = { ...scriptRoot, scenes }
          }
          if (Array.isArray(visionPhase.scenes)) {
            visionPhase.scenes = scenes
          }
          await project.update(
            {
              metadata: { ...metadata, visionPhase },
            },
            { transaction }
          )
        }

        return derived
      }))

    if (txOutcome.kind === 'not_found') {
      return NextResponse.json({ error: 'Project not found' }, { status: 404 })
    }
    if (txOutcome.kind === 'scene_not_found') {
      return NextResponse.json({ error: 'Scene not found' }, { status: 404 })
    }
    if (txOutcome.kind === 'derive_errors') {
      return NextResponse.json(
        { success: false, errors: txOutcome.errors, segments: [] },
        { status: 400 }
      )
    }

    const { sceneIndex, artStyleId, segmentsToKeep, result, workingScene } = txOutcome

    const allBeats = getSceneBeats(workingScene)
    const activeBeats = allBeats.filter((b) => !isBeatExcluded(b))
    const stateLedger = buildSceneStateLedger(activeBeats)
    const musicCues = parsePersistedMusicCues(
      (workingScene as Record<string, unknown>).sceneMusicCues,
      activeBeats
    )
    const sceneDirection =
      (workingScene as { sceneDirection?: unknown; detailedDirection?: unknown })
        .sceneDirection ??
      (workingScene as { detailedDirection?: unknown }).detailedDirection ??
      null
    const compiledSegments = result.segments.map((seg) => {
      const beatIndex = activeBeats.findIndex((b) => b.beatId === seg.beatId)
      const beat = beatIndex >= 0 ? activeBeats[beatIndex] : allBeats.find((b) => b.beatId === seg.beatId)
      if (!beat) return seg
      const musicCue = beatIndex >= 0 ? resolveBeatMusicCue(musicCues, beatIndex) : undefined
      const continuesSameLine = (seg.dialoguePortion?.partIndex ?? 0) > 0
      const compiled = compileBeatVideoPromptFromDirection(
        beat,
        sceneDirection as DetailedSceneDirection | null,
        {
          artStyleId,
          excerpt: seg.dialoguePortion?.excerpt,
          continuesSameLine,
          previousBeat: beatIndex > 0 ? activeBeats[beatIndex - 1] : undefined,
          sceneState: beatIndex >= 0 ? stateLedger[beatIndex] : undefined,
          ...(musicCue ? { musicCue } : {}),
        }
      )
      const videoPromptDirectionKey = beatOwnVideoPromptFingerprint(beat, {
        artStyleId,
        excerpt: seg.dialoguePortion?.excerpt,
        continuesSameLine,
        musicCue,
      })
      const existingMatch = segmentsToKeep.find((s) => s.segmentId === seg.segmentId)
      const resolvedGeneratedPrompt =
        existingMatch &&
        !existingMatch.isStale &&
        Boolean(existingMatch.generatedPrompt?.trim()) &&
        sameBeatOwnVideoPrompt(existingMatch.generatedPrompt, compiled.prompt)
          ? existingMatch.generatedPrompt!
          : compiled.prompt
      const isEstablishingShot =
        seg.isEstablishingShot === true ||
        beat.beatRole === 'establishing' ||
        (beatIndex === 0 &&
          beat.kind === 'action' &&
          /\bestablishing\b/i.test(beat.beatDirection?.shotType || ''))
      return {
        ...seg,
        ...(isEstablishingShot ? { isEstablishingShot: true } : {}),
        generatedPrompt: resolvedGeneratedPrompt,
        videoPrompt: resolvedGeneratedPrompt,
        videoPromptDirectionKey,
        userEditedPrompt: seg.userEditedPrompt ?? null,
      }
    })
    const keptIds = new Set(compiledSegments.map((segment) => segment.segmentId))
    const orphanClips = segmentsToKeep.filter(
      (segment) =>
        segment.segmentId &&
        !keptIds.has(segment.segmentId) &&
        segmentHasPlayableVideo(segment)
    )
    const segments = [...compiledSegments, ...orphanClips]

    return NextResponse.json({
      success: true,
      sceneIndex,
      sceneId,
      segments,
      segmentCount: segments.length,
      artStyleId,
      storyboardStatus: workingScene.storyboardStatus,
      storyboardApprovedAt: workingScene.storyboardApprovedAt,
    })
  } catch (err: unknown) {
    const anyErr = err as { code?: string; original?: { code?: string }; parent?: { code?: string }; message?: string }
    const pgCode = anyErr?.original?.code || anyErr?.parent?.code || anyErr?.code
    const message = err instanceof Error ? err.message : String(err)
    console.error('[derive-segments]', message)
    if (pgCode === '55P03' || /lock timeout/i.test(message)) {
      return NextResponse.json(
        { error: 'Project is currently busy saving. Please retry in a moment.', retryable: true },
        { status: 503 }
      )
    }
    return NextResponse.json({ error: message }, { status: 500 })
  }
}

function readStoredProductionSegments(
  metadata: { visionPhase?: { production?: { scenes?: Record<string, { segments?: SceneSegment[] }> } } } | null | undefined,
  sceneId: string
): SceneSegment[] {
  const stored = metadata?.visionPhase?.production?.scenes?.[sceneId]?.segments
  return Array.isArray(stored) ? stored : []
}

/** DB rows first, then the client list. A later row fills a missing video pointer. */
function unionProductionSegments(
  stored: SceneSegment[],
  client: SceneSegment[] | undefined
): SceneSegment[] {
  const byId = new Map<string, SceneSegment>()
  for (const segment of [...stored, ...(client ?? [])]) {
    if (!segment?.segmentId) continue
    const previous = byId.get(segment.segmentId)
    if (!previous) {
      byId.set(segment.segmentId, segment)
      continue
    }
    const takes = unionRowsById(previous.takes, segment.takes, 'id')
    const preferredTakeId = segment.currentTakeId || previous.currentTakeId
    const preferredActiveUrl = segment.activeAssetUrl || previous.activeAssetUrl
    const liveTake = resolveLiveTake(takes, preferredTakeId, preferredActiveUrl)
    byId.set(segment.segmentId, {
      ...previous,
      ...segment,
      takes,
      activeAssetUrl: preferredActiveUrl || liveTake?.url,
      currentTakeId: preferredTakeId || liveTake?.id,
      assetType: segment.assetType || previous.assetType,
      status:
        segmentHasPlayableVideo(previous) && segment.status === 'PENDING'
          ? previous.status
          : (segment.status ?? previous.status),
    })
  }
  return [...byId.values()]
}
