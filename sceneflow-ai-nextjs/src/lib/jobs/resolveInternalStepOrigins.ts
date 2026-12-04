/**
 * Resolves ordered candidate origins for internal serverless job-step
 * self-dispatches (`/api/internal/jobs/.../step`).
 *
 * On Vercel, prefer `VERCEL_URL` (and `VERCEL_PROJECT_PRODUCTION_URL`) ahead of
 * `NEXT_PUBLIC_APP_URL` because custom domains like `sceneflowai.studio` can
 * fail DNS (`getaddrinfo ENOTFOUND`) from inside certain serverless regions.
 * Callers iterate through these candidates and fall back on network/DNS errors.
 */
export function resolveInternalStepOrigins(
  env: Record<string, string | undefined> = process.env
): string[] {
  const rawCandidates: Array<string | undefined> = [
    env.VERCEL_URL ? `https://${env.VERCEL_URL.replace(/^https?:\/\//i, '')}` : undefined,
    env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL.replace(/^https?:\/\//i, '')}`
      : undefined,
    env.NEXT_PUBLIC_APP_URL,
  ]

  const seen = new Set<string>()
  const origins: string[] = []

  for (const raw of rawCandidates) {
    if (!raw) continue
    const cleaned = raw.trim().replace(/\/+$/, '')
    if (!cleaned || seen.has(cleaned)) continue
    seen.add(cleaned)
    origins.push(cleaned)
  }

  if (origins.length === 0) {
    origins.push('http://localhost:3000')
  }

  return origins
}
