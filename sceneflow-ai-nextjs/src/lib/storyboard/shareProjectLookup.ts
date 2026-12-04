import { QueryTypes } from 'sequelize'
import Project from '@/models/Project'
import { sequelize, withDatabaseSelfHeal } from '@/config/database'

export function projectMatchesShareToken(project: InstanceType<typeof Project>, shareToken: string): boolean {
  const screeningLink = project.metadata?.screeningRoomShareLink
  const storyboardLink = project.metadata?.storyboardShareLink
  return (
    (screeningLink?.shareToken === shareToken && screeningLink?.isActive) ||
    (storyboardLink?.shareToken === shareToken && storyboardLink?.isActive) ||
    (screeningLink?.slug === shareToken && screeningLink?.isActive) ||
    (storyboardLink?.slug === shareToken && storyboardLink?.isActive)
  )
}

export async function findActiveShareProject(shareToken: string) {
  const trimmed = shareToken?.trim()
  if (!trimmed) return null

  return withDatabaseSelfHeal(async () => {
    const rows = await sequelize.query<{ id: string }>(
      `
        SELECT id
        FROM projects
        WHERE (
          (
            metadata->'screeningRoomShareLink'->>'shareToken' = :shareToken
            AND COALESCE((metadata->'screeningRoomShareLink'->>'isActive')::boolean, false) = true
          )
          OR (
            metadata->'storyboardShareLink'->>'shareToken' = :shareToken
            AND COALESCE((metadata->'storyboardShareLink'->>'isActive')::boolean, false) = true
          )
          OR (
            metadata->'screeningRoomShareLink'->>'slug' = :shareToken
            AND COALESCE((metadata->'screeningRoomShareLink'->>'isActive')::boolean, false) = true
          )
          OR (
            metadata->'storyboardShareLink'->>'slug' = :shareToken
            AND COALESCE((metadata->'storyboardShareLink'->>'isActive')::boolean, false) = true
          )
        )
        LIMIT 1
      `,
      {
        replacements: { shareToken: trimmed },
        type: QueryTypes.SELECT,
      }
    )

    if (!rows || rows.length === 0) {
      return null
    }

    const project = await Project.findByPk(rows[0].id)
    if (project && projectMatchesShareToken(project, trimmed)) {
      return project
    }
    return null
  }, 'findActiveShareProject')
}
