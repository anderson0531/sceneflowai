import { NextRequest, NextResponse } from 'next/server'
import { QueryTypes } from 'sequelize'
import '@/models'
import { Series } from '@/models/Series'
import { sequelize } from '@/config/database'
import { getAuthenticatedUserId } from '@/lib/projectAccess'
import { checkWorkspaceSeriesAccess } from '@/lib/producer/workspaceAccess'
import { canRoleEditProject } from '@/lib/producer/teamGovernance'
import {
  buildPublicSeriesJoinResolution,
  normalizeSeriesJoinCode,
} from '@/lib/series/seriesPublishing'
import type { PublicSeriesJoinResolution } from '@/types/seriesPublishing'

export interface AuthorizedSeriesResult {
  series: Series
  actorUserId: string
}

/**
 * Load a Series and verify the requesting actor has read or write permission.
 */
export async function authorizeSeriesPublishingRequest(
  request: NextRequest,
  seriesId: string,
  mode: 'read' | 'write'
): Promise<{ ok: true; data: AuthorizedSeriesResult } | { ok: false; response: NextResponse }> {
  await sequelize.authenticate()

  const actorUserId = await getAuthenticatedUserId(request)
  if (!actorUserId) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Authentication required' },
        { status: 401 }
      ),
    }
  }

  const series = await Series.findByPk(seriesId)
  if (!series) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Series not found' },
        { status: 404 }
      ),
    }
  }

  if (series.user_id && series.user_id !== actorUserId) {
    const access = await checkWorkspaceSeriesAccess(series.user_id, actorUserId, series.id)
    if (!access.allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: 'You do not have permission to access this series' },
          { status: 403 }
        ),
      }
    }
    if (mode === 'write' && access.role && !canRoleEditProject(access.role)) {
      return {
        ok: false,
        response: NextResponse.json(
          { success: false, error: 'You do not have permission to edit publishing settings for this series' },
          { status: 403 }
        ),
      }
    }
  }

  return { ok: true, data: { series, actorUserId } }
}

/**
 * Resolve an active Series Join Code (e.g., `ANDERSON-4821`) into a safe public DTO.
 * Uses PostgreSQL JSONB extraction on `series.metadata->'publishing'->'joinCode'`.
 */
export async function resolveSeriesByJoinCode(
  rawCode: string,
  appOrigin?: string
): Promise<PublicSeriesJoinResolution | null> {
  const normalized = normalizeSeriesJoinCode(rawCode)
  if (!normalized) return null

  await sequelize.authenticate()
  const rows = await sequelize.query<{
    id: string
    title: string
    metadata: Record<string, unknown> | null
  }>(
    `SELECT id, title, metadata
     FROM series
     WHERE status != 'archived'
       AND UPPER(COALESCE(metadata->'publishing'->'joinCode'->>'code', '')) = :code
       AND COALESCE((metadata->'publishing'->'joinCode'->>'enabled')::boolean, false) = true
     LIMIT 1`,
    {
      replacements: { code: normalized },
      type: QueryTypes.SELECT,
    }
  )

  const match = rows[0]
  if (!match) return null

  return buildPublicSeriesJoinResolution({
    seriesTitle: match.title,
    metadata: match.metadata,
    appOrigin,
  })
}
