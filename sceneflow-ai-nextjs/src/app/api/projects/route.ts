import { after, NextRequest, NextResponse } from 'next/server'
import { Op } from 'sequelize'
import '@/models'
import Project from '@/models/Project'
import User from '@/models/User'
import WorkspaceMember from '@/models/WorkspaceMember'
import ProjectAssignment from '@/models/ProjectAssignment'
import {
  isDatabaseCircuitOpen,
  selectedConnectionIsPooled,
  sequelize,
} from '@/config/database'
import { ensureProducerPlatformSchema } from '@/lib/database/migrateProducerPlatform'
import { ensureProjectsPerformanceIndexes } from '@/lib/database/migrateProjectsIndexes'
import { SubscriptionService } from '../../../services/SubscriptionService'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { getAuthenticatedUserId } from '@/lib/projectAccess'
import { resolveUser, resolveUserId } from '@/lib/userHelper'
import { normalizeWorkflowStep } from '@/constants/workflowSteps'
import { slimProjectResponseMetadata } from '@/lib/projects/slimProjectPutPayload'
import {
  BLUEPRINT_RAW_STEPS,
  buildProjectListOrder,
  buildProjectListWhere,
  parseProjectListParams,
  type ProjectFacetCounts,
} from '@/lib/projects/projectListQuery'
import { buildAccessibleProjectsScope } from '@/lib/producer/workspaceProjectsQuery'
import { ALL_DEMO_PROJECT_IDS, isDemoProjectId } from '@/lib/demo/demoProjectIds'
import {
  getAllUiSandboxProjectSummaries,
  getUiSandboxProject,
} from '@/lib/demo/uiSandboxProject'

export const dynamic = 'force-dynamic'
export const revalidate = 0
export const maxDuration = 60

const SUMMARY_METADATA_SQL = `jsonb_strip_nulls(jsonb_build_object(
  'genre', metadata->'genre',
  'format', metadata->'format',
  'duration', metadata->'duration',
  'concept', CASE WHEN metadata->>'concept' IS NOT NULL THEN to_jsonb(LEFT(metadata->>'concept', 400)) END,
  'tone', metadata->'tone',
  'style', metadata->'style',
  'targetAudience', CASE WHEN metadata->>'targetAudience' IS NOT NULL THEN to_jsonb(LEFT(metadata->>'targetAudience', 240)) END,
  'estimatedCost', metadata->'estimatedCost',
  'Cost', metadata->'Cost',
  'creditsUsed', metadata->'creditsUsed',
  'creditsBudget', metadata->'creditsBudget',
  'estimatedTotalCredits', metadata->'estimatedTotalCredits',
  'estimatedCreditsToComplete', metadata->'estimatedCreditsToComplete',
  'directorScore', COALESCE(
    metadata->'visionPhase'->'reviews'->'director'->'overallScore',
    metadata->'directorScore'
  ),
  'audienceScore', COALESCE(
    metadata->'visionPhase'->'reviews'->'audience'->'overallScore',
    metadata->'blueprintAudienceResonance'->'analysis'->'overallScore',
    metadata->'audienceScore'
  ),
  'sceneCount', COALESCE(
    CASE
      WHEN jsonb_typeof(metadata->'visionPhase'->'script'->'script'->'scenes') = 'array'
        THEN to_jsonb(jsonb_array_length(metadata->'visionPhase'->'script'->'script'->'scenes'))
      WHEN jsonb_typeof(metadata->'visionPhase'->'scenes') = 'array'
        THEN to_jsonb(jsonb_array_length(metadata->'visionPhase'->'scenes'))
      ELSE NULL
    END,
    metadata->'sceneCount'
  ),
  'seriesId', metadata->'seriesId',
  'episodeNumber', metadata->'episodeNumber',
  'billboardUrl', COALESCE(metadata->'billboardUrl', metadata->'visionPhase'->'billboardUrl'),
  'thumbnailUrl', COALESCE(metadata->'thumbnailUrl', metadata->'visionPhase'->'thumbnailUrl', metadata->'thumbnail'),
  'thumbnailGeneratedAt', metadata->'thumbnailGeneratedAt',
  'posterUrl', metadata->'posterUrl',
  'clientOrder', metadata->'clientOrder'
))`

const LITE_LIST_METADATA_SQL = `metadata #- '{visionPhase,production}' #- '{visionPhase,scenes}'`

// GET /api/projects?userId=<uuid or email>
export async function GET(request: NextRequest) {
  const timestamp = new Date().toISOString()
  
  try {
    console.log(`[${timestamp}] [GET /api/projects] Request received`)
    
    const { searchParams } = new URL(request.url)
    const id = searchParams.get('id')
    const listParams = parseProjectListParams(searchParams)
    const { isSummary, includeFacets, page, pageSize } = listParams
    let userIdParam = searchParams.get('userId') || request.headers.get('x-user-id') || undefined
    
    console.log(`[${timestamp}] [GET /api/projects] Query params:`, { id, userId: userIdParam, ...listParams })
    
    if (id) {
      console.log(`[${timestamp}] [GET /api/projects] Fetching single project by id:`, id)
      const singleQueryOptions = isSummary
        ? {
            attributes: [
              'id',
              'user_id',
              'series_id',
              'episode_number',
              'title',
              'description',
              'genre',
              'current_step',
              'step_progress',
              'status',
              'created_at',
              'updated_at',
              [sequelize.literal(SUMMARY_METADATA_SQL), 'metadata'],
            ] as any,
          }
        : undefined
      let p: any = null
      if (isDemoProjectId(id)) {
        try {
          p = singleQueryOptions
            ? await Project.findByPk(id, singleQueryOptions)
            : await Project.findByPk(id)
        } catch {
          p = null
        }
        if (!p) {
          const response = NextResponse.json({
            success: true,
            project: getUiSandboxProject(id),
            demoMode: true,
          })
          response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
          return response
        }
      } else {
        p = singleQueryOptions
          ? await Project.findByPk(id, singleQueryOptions)
          : await Project.findByPk(id)
      }
      if (!p) {
        console.log(`[${timestamp}] [GET /api/projects] Project not found:`, id)
        return NextResponse.json({ success: false, error: 'Project not found' }, { status: 404 })
      }
      const project = {
        id: p.id,
        title: p.title,
        description: p.description || '',
        genre: p.genre || p.metadata?.genre || undefined,
        series_id: p.series_id || p.metadata?.seriesId || null,
        seriesId: p.series_id || p.metadata?.seriesId || null,
        episode_number: p.episode_number ?? p.metadata?.episodeNumber ?? null,
        episodeNumber: p.episode_number ?? p.metadata?.episodeNumber ?? null,
        currentStep: normalizeWorkflowStep(p.current_step),
        progress: (typeof (p.step_progress as any)?.overall === 'number' ? (p.step_progress as any).overall : 0) || 0,
        status: (p.status as any) || 'draft',
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        completedSteps: Object.entries((p.step_progress as any) || {}).filter(([_, v]) => (v as number) === 100).map(([k]) => k),
        metadata: isSummary ? (p.metadata || {}) : slimProjectResponseMetadata(p.metadata || {})
      }
      console.log(`[${timestamp}] [GET /api/projects] Sending single project response`)
      const response = NextResponse.json({ success: true, project })
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
      return response
    }

    const sandboxParam = (searchParams.get('sandbox') || '').trim().toLowerCase()
    const includeSandbox = searchParams.get('includeSandbox') === '1' || sandboxParam === 'include'
    const sandboxOnly = sandboxParam === 'only'

    // Always prefer the canonical authenticated session user so /dashboard and
    // /dashboard/projects resolve the exact same DB user_id (never drifting
    // between email vs UUID query params).
    const sessionUserId = await getAuthenticatedUserId(request)
    let resolvedUserId: string | null = sessionUserId

    if (!resolvedUserId && !sandboxOnly) {
      if (!userIdParam) {
        console.log(`[${timestamp}] [GET /api/projects] Missing userId`)
        return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 401 })
      }
      if (isDatabaseCircuitOpen()) {
        console.warn(`[${timestamp}] [GET /api/projects] Skipping duplicate resolveUserId while DB circuit breaker is open`)
        return NextResponse.json(
          {
            success: false,
            error: 'Unable to load projects right now. Please retry.',
            databaseWarning: 'Database temporarily busy — retrying shortly',
          },
          { status: 503 }
        )
      }
      try {
        resolvedUserId = await resolveUserId(userIdParam)
        console.log(`[${timestamp}] [GET /api/projects] Resolved userId: ${userIdParam} -> ${resolvedUserId}`)
      } catch (err) {
        console.error(`[${timestamp}] [GET /api/projects] Failed to resolve user:`, err)
        if (process.env.ALLOW_DEMO_FALLBACK === 'true' && process.env.NODE_ENV !== 'production') {
          const demoSummaries = getAllUiSandboxProjectSummaries()
          return NextResponse.json({
            success: true,
            projects: demoSummaries,
            page: 1,
            pageSize: 20,
            total: demoSummaries.length,
            demoFallback: true,
          })
        }
        return NextResponse.json(
          {
            success: false,
            error: 'Unable to load projects right now. Please retry.',
            databaseWarning: err instanceof Error ? err.message : 'User resolution failed',
          },
          { status: 503 }
        )
      }
    }

    if (!resolvedUserId && !sandboxOnly) {
      console.error(`[${timestamp}] [GET /api/projects] resolveUserId returned empty id for: ${userIdParam}`)
      return NextResponse.json(
        { success: false, error: 'Unable to resolve user account' },
        { status: 503 }
      )
    }

    // Dedicated isolated Sandbox tab: return ONLY the 4 flagship sandbox demos
    // (preferring any materialized DB rows so edits stay visible, merged with
    // static offline templates) without mixing into normal production projects.
    if (sandboxOnly) {
      const metadataProjection = isSummary ? SUMMARY_METADATA_SQL : LITE_LIST_METADATA_SQL
      let dbSandboxRows: any[] = []
      try {
        dbSandboxRows = await Project.findAll({
          where: { id: { [Op.in]: [...ALL_DEMO_PROJECT_IDS] } },
          attributes: [
            'id',
            'user_id',
            'series_id',
            'episode_number',
            'title',
            'description',
            'genre',
            'current_step',
            'step_progress',
            'status',
            'created_at',
            'updated_at',
            [sequelize.literal(metadataProjection), 'metadata'],
          ],
        })
      } catch (sandboxDbErr) {
        console.warn(`[${timestamp}] [GET /api/projects] Sandbox DB read skipped:`, sandboxDbErr)
      }

      const dbById = new Map<string, any>()
      for (const p of dbSandboxRows) {
        dbById.set(p.id, {
          id: p.id,
          title: p.title,
          description: p.description || '',
          genre: p.genre || p.metadata?.genre || undefined,
          series_id: p.series_id || p.metadata?.seriesId || null,
          seriesId: p.series_id || p.metadata?.seriesId || null,
          episode_number: p.episode_number ?? p.metadata?.episodeNumber ?? null,
          episodeNumber: p.episode_number ?? p.metadata?.episodeNumber ?? null,
          currentStep: normalizeWorkflowStep(p.current_step),
          progress:
            (typeof (p.step_progress as any)?.overall === 'number'
              ? (p.step_progress as any).overall
              : 0) || 0,
          status: (p.status as any) || 'in_progress',
          createdAt: p.created_at,
          updatedAt: p.updated_at,
          completedSteps: Object.entries((p.step_progress as any) || {})
            .filter(([_, v]) => (v as number) === 100)
            .map(([k]) => k),
          assignedMembers: [],
          isSandbox: true,
          materializedInDb: true,
          metadata: isSummary ? p.metadata || {} : slimProjectResponseMetadata(p.metadata || {}),
        })
      }

      const staticSummaries = getAllUiSandboxProjectSummaries()
      const staticById = new Map<string, any>()
      for (const s of staticSummaries) {
        staticById.set(s.id, {
          ...s,
          assignedMembers: [],
          isSandbox: true,
          materializedInDb: false,
        })
      }

      let sandboxProjects = ALL_DEMO_PROJECT_IDS.map((demoId) => {
        const materialized = dbById.get(demoId)
        if (materialized) return materialized
        return staticById.get(demoId)
      }).filter(Boolean)

      if (listParams.q) {
        const needle = listParams.q.toLowerCase()
        sandboxProjects = sandboxProjects.filter(
          (p: any) =>
            String(p.title || '').toLowerCase().includes(needle) ||
            String(p.description || '').toLowerCase().includes(needle) ||
            String(p.genre || p.metadata?.genre || '').toLowerCase().includes(needle)
        )
      }

      const response = NextResponse.json({
        success: true,
        projects: sandboxProjects,
        page: 1,
        pageSize: sandboxProjects.length || pageSize,
        total: sandboxProjects.length,
        totalPages: 1,
        sandboxOnly: true,
      })
      response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
      response.headers.set('Pragma', 'no-cache')
      response.headers.set('Expires', '0')
      return response
    }

    console.log(`[${timestamp}] [GET /api/projects] Fetching projects for userId:`, resolvedUserId)

    // Schedule hot-path index verification AFTER response flush so it never
    // competes with the live request for a `pool.max=1` Cloud SQL slot.
    try {
      after(() => {
        void ensureProjectsPerformanceIndexes()
      })
    } catch {
      /* ignore outside Next.js request scope (e.g. unit tests) */
    }

    const workspaceOwnerId = searchParams.get('workspaceOwnerId') || undefined
    const scope = await buildAccessibleProjectsScope(resolvedUserId!, {
      activeWorkspaceOwnerId: workspaceOwnerId,
    })
    // By default, isolate materialized sandbox UUIDs out of normal projects & Dashboard
    // unless explicitly requested via `sandbox=include` or `includeSandbox=1`.
    const baseAccessWhere = includeSandbox
      ? scope.where
      : {
          [Op.and]: [scope.where, { id: { [Op.notIn]: [...ALL_DEMO_PROJECT_IDS] } }],
        }
    const accessibleOwnerIds = scope.accessibleOwnerIds
    const selfAssignedProjectIds = scope.selfAssignedProjectIds

    // Resolve PM assignment filters BEFORE building `where` ONLY when an explicit
    // `assignedPm` filter is active. When `assignedPm === 'all'`, fetch assignments
    // in parallel inside `Promise.all` below to eliminate a sequential DB roundtrip.
    let assignedProjectIdsForPm: string[] | null = null
    let allAssignedProjectIds: string[] | null = null
    let cachedWorkspaceAssignments: Array<{
      project_id: string
      member_user_id: string
      owner_user_id: string
    }> | null = null

    const fetchWorkspaceAssignments = async () => {
      try {
        const ownerIdsList = Array.from(accessibleOwnerIds)
        const allWsAssignments = await ProjectAssignment.findAll({
          where: { owner_user_id: { [Op.in]: ownerIdsList } },
          attributes: ['project_id', 'member_user_id', 'owner_user_id'],
        })
        return allWsAssignments.map((a) => ({
          project_id: a.project_id,
          member_user_id: a.member_user_id,
          owner_user_id: a.owner_user_id,
        }))
      } catch (assignErr) {
        console.warn(`[${timestamp}] [GET /api/projects] Assignment filter lookup skipped:`, assignErr)
        return null
      }
    }

    if (listParams.assignedPm !== 'all') {
      cachedWorkspaceAssignments = await fetchWorkspaceAssignments()
      if (cachedWorkspaceAssignments) {
        allAssignedProjectIds = Array.from(
          new Set([
            ...cachedWorkspaceAssignments.map((a) => a.project_id),
            ...selfAssignedProjectIds,
          ])
        )
        if (listParams.assignedPm !== 'unassigned') {
          const matchedIds = cachedWorkspaceAssignments
            .filter((a) => a.member_user_id === listParams.assignedPm)
            .map((a) => a.project_id)
          if (listParams.assignedPm === resolvedUserId) {
            matchedIds.push(...selfAssignedProjectIds)
          }
          assignedProjectIdsForPm = Array.from(new Set(matchedIds))
        }
      }
    }

    const where = buildProjectListWhere({
      baseAccessWhere,
      params: listParams,
      assignedProjectIdsForPm,
      allAssignedProjectIds,
    })
    const order = buildProjectListOrder(listParams.sort)
    const offset = (page - 1) * pageSize

    console.log(`[${timestamp}] [GET /api/projects] Query options:`, {
      page,
      pageSize,
      offset,
      isSummary,
      includeFacets,
      status: listParams.status,
      stage: listParams.stage,
      clientAction: listParams.clientAction,
      assignedPm: listParams.assignedPm,
      q: listParams.q ? '[redacted]' : '',
    })

    const metadataProjection = isSummary ? SUMMARY_METADATA_SQL : LITE_LIST_METADATA_SQL

    const runListQuery = async () => {
      // Single-query page + filtered total count via COUNT(*) OVER() (eliminates
      // the extra COUNT(*) DB connection that Project.findAndCountAll opens).
      const fetchedRows = await Project.findAll({
        where,
        attributes: [
          'id',
          'user_id',
          'series_id',
          'episode_number',
          'title',
          'description',
          'genre',
          'current_step',
          'step_progress',
          'status',
          'created_at',
          'updated_at',
          [sequelize.literal(metadataProjection), 'metadata'],
          [sequelize.literal('COUNT(*) OVER()'), '_totalCount'],
        ],
        order,
        limit: pageSize,
        offset,
      })
      let totalCount = fetchedRows.length
      if (fetchedRows.length > 0) {
        const rawTotal =
          (fetchedRows[0] as any).getDataValue?.('_totalCount') ??
          (fetchedRows[0] as any)._totalCount
        const parsed = Number(rawTotal)
        if (Number.isFinite(parsed) && parsed >= fetchedRows.length) {
          totalCount = parsed
        }
      } else if (offset > 0) {
        totalCount = await Project.count({ where })
      }
      return { rows: fetchedRows, count: totalCount }
    }

    const runCoreFacetQuery = async () => {
      if (!includeFacets) return null
      // Fast scalar-only facet query: touches ZERO `metadata` JSONB TOAST blobs!
      const bpList = BLUEPRINT_RAW_STEPS.map((s) => `'${s}'`).join(', ')
      return (await Project.findOne({
        where: baseAccessWhere,
        attributes: [
          [sequelize.literal(`COUNT(*) FILTER (WHERE status <> 'archived')`), 'totalNonArchived'],
          [
            sequelize.literal(
              `COUNT(*) FILTER (WHERE status <> 'archived' AND (current_step IS NULL OR current_step IN (${bpList})))`
            ),
            'blueprintCount',
          ],
          [
            sequelize.literal(
              `COUNT(*) FILTER (WHERE status <> 'archived' AND current_step IS NOT NULL AND current_step NOT IN (${bpList}))`
            ),
            'productionCount',
          ],
          [
            sequelize.literal(
              `COUNT(*) FILTER (WHERE status <> 'archived' AND (status::text IN ('in_progress', 'in-progress', 'active', 'draft')))`
            ),
            'activeCount',
          ],
          [
            sequelize.literal(
              `COUNT(*) FILTER (WHERE status <> 'archived' AND (status = 'completed' OR (CASE WHEN (step_progress->>'overall') ~ '^[0-9]+(\\.[0-9]+)?$' THEN (step_progress->>'overall')::numeric ELSE 0 END) >= 100))`
            ),
            'completedCount',
          ],
          [sequelize.literal(`COUNT(*) FILTER (WHERE status = 'archived')`), 'archivedCount'],
        ],
        raw: true,
      })) as any
    }

    const runClientFacetQuery = async () => {
      if (!includeFacets) return null
      // Partial-index-backed client-order facet query: skips all non-client projects
      // without decompressing their `metadata` JSONB blobs.
      return (await Project.findOne({
        where: {
          [Op.and]: [
            baseAccessWhere,
            { status: { [Op.ne]: 'archived' } },
            sequelize.literal(
              `LOWER(COALESCE(metadata->'clientOrder'->>'isClientProject', 'false')) = 'true'`
            ),
          ],
        },
        attributes: [
          [sequelize.literal(`COUNT(*)`), 'clientTotal'],
          [
            sequelize.literal(
              `COUNT(*) FILTER (WHERE metadata->'clientOrder'->>'actionState' = 'action_required')`
            ),
            'actionRequiredCount',
          ],
          [
            sequelize.literal(
              `COUNT(*) FILTER (WHERE metadata->'clientOrder'->>'actionState' = 'waiting_on_client')`
            ),
            'waitingOnClientCount',
          ],
          [
            sequelize.literal(
              `COUNT(*) FILTER (WHERE metadata->'clientOrder'->>'actionState' = 'client_approved')`
            ),
            'clientApprovedCount',
          ],
        ],
        raw: true,
      })) as any
    }

    const runAssignmentsQuery = async () =>
      listParams.assignedPm === 'all' && includeFacets
        ? fetchWorkspaceAssignments()
        : cachedWorkspaceAssignments

    let rows: any[] = []
    let count = 0
    let coreFacetRow: any = null
    let clientFacetRow: any = null
    let parallelAssignments: typeof cachedWorkspaceAssignments = cachedWorkspaceAssignments

    if (selectedConnectionIsPooled) {
      const [listResult, coreRes, clientRes, assignRes] = await Promise.all([
        runListQuery(),
        runCoreFacetQuery(),
        runClientFacetQuery(),
        runAssignmentsQuery(),
      ])
      rows = listResult.rows
      count = listResult.count
      coreFacetRow = coreRes
      clientFacetRow = clientRes
      parallelAssignments = assignRes
    } else {
      // Unpooled / Cloud SQL (`pool.max=1, maxUses=1`): run sequentially so
      // concurrent Promise.all queries never pile up in the single-slot pool queue.
      const listResult = await runListQuery()
      rows = listResult.rows
      count = listResult.count
      if (includeFacets) {
        coreFacetRow = await runCoreFacetQuery()
        if (Number(coreFacetRow?.totalNonArchived || 0) > 0) {
          clientFacetRow = await runClientFacetQuery()
          parallelAssignments = await runAssignmentsQuery()
        } else {
          clientFacetRow = null
          parallelAssignments = []
        }
      }
    }

    if (parallelAssignments !== null) {
      cachedWorkspaceAssignments = parallelAssignments
      if (allAssignedProjectIds === null) {
        allAssignedProjectIds = Array.from(
          new Set([
            ...parallelAssignments.map((a) => a.project_id),
            ...selfAssignedProjectIds,
          ])
        )
      }
    }

    let facets: ProjectFacetCounts | null = null
    if (includeFacets) {
      const totalNonArchived = Number(coreFacetRow?.totalNonArchived || 0)
      const assignedSet = new Set(allAssignedProjectIds || [])
      let unassignedCount = totalNonArchived
      if (assignedSet.size > 0) {
        const assignedNonArchived = await Project.count({
          where: {
            [Op.and]: [
              baseAccessWhere,
              { status: { [Op.ne]: 'archived' } },
              { id: { [Op.in]: Array.from(assignedSet) } },
            ],
          },
        })
        unassignedCount = Math.max(0, totalNonArchived - assignedNonArchived)
      }
      facets = {
        totalNonArchived,
        blueprintCount: Number(coreFacetRow?.blueprintCount || 0),
        productionCount: Number(coreFacetRow?.productionCount || 0),
        activeCount: Number(coreFacetRow?.activeCount || 0),
        completedCount: Number(coreFacetRow?.completedCount || 0),
        archivedCount: Number(coreFacetRow?.archivedCount || 0),
        clientTotal: Number(clientFacetRow?.clientTotal || 0),
        actionRequiredCount: Number(clientFacetRow?.actionRequiredCount || 0),
        waitingOnClientCount: Number(clientFacetRow?.waitingOnClientCount || 0),
        clientApprovedCount: Number(clientFacetRow?.clientApprovedCount || 0),
        unassignedCount,
      }
    }

    // Batch-hydrate assigned PM details for the returned page.
    // Reuse workspace assignments already fetched above (and skip entirely for
    // lightweight dashboard summary requests without facets or team assignments).
    const assignedMembersByProject = new Map<
      string,
      Array<{ memberUserId: string; memberEmail: string; role: string }>
    >()
    const pageProjectIds = rows.map((p: any) => p.id)
    const shouldHydratePm =
      pageProjectIds.length > 0 &&
      (includeFacets || listParams.assignedPm !== 'all' || !isSummary)
    if (shouldHydratePm) {
      try {
        const pageProjectIdSet = new Set(pageProjectIds)
        const pageAssignments =
          cachedWorkspaceAssignments !== null && selfAssignedProjectIds.length === 0
            ? cachedWorkspaceAssignments.filter((a) => pageProjectIdSet.has(a.project_id))
            : await ProjectAssignment.findAll({
                where: { project_id: { [Op.in]: pageProjectIds } },
                attributes: ['project_id', 'member_user_id', 'owner_user_id'],
              })
        if (pageAssignments.length > 0) {
          const memberUserIds = Array.from(new Set(pageAssignments.map((a) => a.member_user_id)))
          const ownerIds = Array.from(new Set(pageAssignments.map((a) => a.owner_user_id)))
          const memberRows = await WorkspaceMember.findAll({
            where: {
              owner_user_id: { [Op.in]: ownerIds },
              member_user_id: { [Op.in]: memberUserIds },
              status: 'active',
            },
            attributes: ['owner_user_id', 'member_user_id', 'member_email', 'role'],
          })
          const memberInfoMap = new Map<string, { memberEmail: string; role: string }>()
          for (const mr of memberRows) {
            if (mr.member_user_id) {
              memberInfoMap.set(`${mr.owner_user_id}:${mr.member_user_id}`, {
                memberEmail: mr.member_email,
                role: mr.role,
              })
            }
          }
          for (const pa of pageAssignments) {
            const info = memberInfoMap.get(`${pa.owner_user_id}:${pa.member_user_id}`)
            if (!info) continue
            const list = assignedMembersByProject.get(pa.project_id) || []
            list.push({
              memberUserId: pa.member_user_id,
              memberEmail: info.memberEmail,
              role: info.role,
            })
            assignedMembersByProject.set(pa.project_id, list)
          }
        }
      } catch (hydrateErr) {
        console.warn(`[${timestamp}] [GET /api/projects] PM hydration skipped:`, hydrateErr)
      }
    }

    console.log(`[${timestamp}] [GET /api/projects] Database returned ${rows.length} rows, total count: ${count}`)

    const projects = rows.map((p: any) => ({
      id: p.id,
      title: p.title,
      description: p.description || '',
      genre: p.genre || p.metadata?.genre || undefined,
      series_id: p.series_id || p.metadata?.seriesId || null,
      seriesId: p.series_id || p.metadata?.seriesId || null,
      episode_number: p.episode_number ?? p.metadata?.episodeNumber ?? null,
      episodeNumber: p.episode_number ?? p.metadata?.episodeNumber ?? null,
      currentStep: normalizeWorkflowStep(p.current_step),
      progress: (typeof (p.step_progress as any)?.overall === 'number' ? (p.step_progress as any).overall : 0) || 0,
      status: (p.status as any) || 'draft',
      createdAt: p.created_at,
      updatedAt: p.updated_at,
      completedSteps: Object.entries((p.step_progress as any) || {}).filter(([_, v]) => (v as number) === 100).map(([k]) => k),
      assignedMembers: assignedMembersByProject.get(p.id) || [],
      metadata: isSummary ? (p.metadata || {}) : slimProjectResponseMetadata(p.metadata || {})
    }))

    const projectsWithDemo =
      includeSandbox && page === 1 && !projects.some((p: any) => isDemoProjectId(p.id))
        ? [...getAllUiSandboxProjectSummaries(), ...projects]
        : projects

    const total = count + (projectsWithDemo.length - projects.length)
    const totalPages = Math.max(1, Math.ceil(total / pageSize))

    console.log(`[${timestamp}] [GET /api/projects] Sending response with ${projectsWithDemo.length} projects (total=${total}, page=${page}/${totalPages})`)
    const response = NextResponse.json({
      success: true,
      projects: projectsWithDemo,
      page,
      pageSize,
      total,
      totalPages,
      ...(facets ? { facets } : {}),
    })
    response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
    response.headers.set('Pragma', 'no-cache')
    response.headers.set('Expires', '0')
    
    return response
  } catch (error) {
    console.error(`[${timestamp}] [GET /api/projects] Error:`, error)
    console.error(`[${timestamp}] [GET /api/projects] Error details:`, {
      name: error instanceof Error ? error.name : 'Unknown',
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined
    })
    const { searchParams } = new URL(request.url)
    const requestedId = searchParams.get('id')
    if (requestedId && isDemoProjectId(requestedId)) {
      return NextResponse.json({
        success: true,
        project: getUiSandboxProject(requestedId),
        demoMode: true,
      })
    }
    if (!requestedId && process.env.ALLOW_DEMO_FALLBACK === 'true' && process.env.NODE_ENV !== 'production') {
      const demoSummaries = getAllUiSandboxProjectSummaries()
      return NextResponse.json({
        success: true,
        projects: demoSummaries,
        page: 1,
        pageSize: 20,
        total: demoSummaries.length,
        demoFallback: true,
        databaseWarning: error instanceof Error ? error.message : 'Database temporarily unavailable',
      })
    }
    return NextResponse.json({ 
      success: false, 
      error: error instanceof Error ? error.message : 'Unknown error',
      databaseWarning: error instanceof Error ? error.message : 'Database temporarily unavailable',
      errorSource: 'database' // Add source identifier
    }, { status: 503 })
  }
}

// POST /api/projects
// Body: { userId?: string, title: string, description?: string, metadata?: any, currentStep?: string }
export async function POST(request: NextRequest) {
  try {
    // Note: Run POST /api/setup/database once to create tables in fresh database
    
    const body = await request.json()
    const { userId: bodyUserId, title, description, metadata, currentStep } = body || {}
    const session = (await getServerSession(authOptions as any).catch(() => null)) as {
      user?: { id?: string; email?: string }
    } | null
    const sessionUserId = await getAuthenticatedUserId(request)

    // Never orphan an authenticated user's project under a browser localStorage UUID
    // if session resolution fails transiently — require canonical user resolution.
    let userId: string | null = sessionUserId || (session?.user ? null : bodyUserId || null)
    if (session?.user && !userId) {
      const fallbackIdent = session.user.id || session.user.email
      if (!fallbackIdent) {
        return NextResponse.json({ success: false, error: 'Authentication session invalid' }, { status: 401 })
      }
      try {
        const resolved = await resolveUser(fallbackIdent)
        if (!resolved?.id) {
          return NextResponse.json({ success: false, error: 'Unable to resolve user account' }, { status: 503 })
        }
        userId = resolved.id
      } catch (resolveErr) {
        return NextResponse.json(
          {
            success: false,
            error: 'Database temporarily unavailable while saving project. Please retry.',
            details: resolveErr instanceof Error ? resolveErr.message : undefined,
          },
          { status: 503 }
        )
      }
    }

    if (!title || typeof title !== 'string') {
      return NextResponse.json({ success: false, error: 'title is required' }, { status: 400 })
    }

    if (!userId) {
      return NextResponse.json({ success: false, error: 'Missing userId' }, { status: 401 })
    }

    // Ensure user exists (resolve canonical UUID when authenticated; only create temp
    // shadow user for genuinely unauthenticated localStorage callers).
    if (!session?.user) {
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)
      let user = isUuid ? await User.findByPk(userId) : await resolveUser(userId).catch(() => null)
      if (!user && isUuid) {
        console.log('[POST /api/projects] Unauthenticated user not found, creating temp user:', userId)
        user = await User.create({
          id: userId,
          email: `user-${userId}@temp.sceneflow.ai`,
          username: `user_${userId.slice(0, 8)}`,
          password_hash: 'oauth-user',
          is_active: true,
          email_verified: false,
        })
      }
      if (user?.id) {
        userId = user.id
      }
    }
    
    // Check project limits for user's subscription tier
    try {
      const limits = await SubscriptionService.checkProjectLimits(userId)
      if (!limits.canCreateProject) {
        return NextResponse.json({
          success: false,
          error: 'Project limit reached',
          message: `Your plan allows max ${limits.maxProjects} active projects. Upgrade to create more.`,
          currentProjects: limits.currentProjects,
          maxProjects: limits.maxProjects
        }, { status: 403 })
      }
    } catch (error) {
      // If limit check fails, log but don't block project creation (fail open)
      console.warn('[POST /api/projects] Project limit check failed:', error)
    }
    
    const { applyArtStyleToProjectMetadata, resolveProjectArtStyleSpec } = await import(
      '@/lib/artStyle/globalArtStyle'
    )
    const rawMeta = metadata && typeof metadata === 'object' ? metadata : {}
    const normalizedMeta =
      rawMeta.artStyle || rawMeta.artStyleSpec || rawMeta.filmTreatmentVariant || rawMeta.visionPhase?.artStyle
        ? applyArtStyleToProjectMetadata(rawMeta, resolveProjectArtStyleSpec(rawMeta))
        : rawMeta

    // Create
    const created = await Project.create({
      user_id: userId,
      title,
      description: description || '',
      status: 'draft',
      current_step: normalizeWorkflowStep(currentStep || 'blueprint'),
      step_progress: {},
      metadata: normalizedMeta
    } as any)

    return NextResponse.json({ success: true, project: created })
  } catch (error) {
    console.error('POST /api/projects failed:', error)
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 })
  }
}


// PUT /api/projects
// Body: { id: string, metadata?: any, title?, description?, status?, currentStep?, step_progress? }
export async function PUT(request: NextRequest) {
  try {
    // Note: Run POST /api/setup/database once to create tables in fresh database
    
    const body = await request.json()
    const { id, metadata, title, description, status, currentStep, step_progress } = body || {}
    if (!id) return NextResponse.json({ success: false, error: 'id is required' }, { status: 400 })

    if (isDemoProjectId(id)) {
      const sessionUserId = await getAuthenticatedUserId(request).catch(() => null)
      let materialized = false
      if (sessionUserId) {
        try {
          const { assertProjectAccess } = await import('@/lib/projectAccess')
          const access = await assertProjectAccess(id, sessionUserId)
          materialized = access.ok
        } catch {
          materialized = false
        }
      }
      if (!materialized) {
        const demo = getUiSandboxProject(id)
        return NextResponse.json({
          success: true,
          project: {
            ...demo,
            ...(typeof title === 'string' ? { title } : {}),
            ...(typeof description === 'string' ? { description } : {}),
            ...(status ? { status } : {}),
            ...(currentStep ? { currentStep } : {}),
            ...(metadata !== undefined ? { metadata } : {}),
          },
          demoMode: true,
        })
      }
    }

    const updateData: any = {}
    if (typeof title === 'string') updateData.title = title
    if (typeof description === 'string') updateData.description = description
    if (metadata !== undefined) updateData.metadata = metadata
    if (status) updateData.status = status
    if (currentStep) updateData.current_step = currentStep
    if (step_progress) updateData.step_progress = step_progress

    const [count] = await Project.update(updateData, { where: { id } })
    if (count === 0) return NextResponse.json({ success: false, error: 'Project not found or no changes' }, { status: 404 })
    return NextResponse.json({ success: true, project: { id, ...updateData, metadata: updateData.metadata ? slimProjectResponseMetadata(updateData.metadata) : undefined } })
  } catch (error) {
    console.error('PUT /api/projects failed:', error)
    return NextResponse.json({ success: false, error: error instanceof Error ? error.message : 'Unknown error' }, { status: 500 })
  }
}

