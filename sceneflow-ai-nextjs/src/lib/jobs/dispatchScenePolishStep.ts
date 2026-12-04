/**
 * Dispatch one Scene Polish worker step over HTTP.
 *
 * Mirrors `dispatchScriptAnalysisStep`: each invocation gets its own isolate,
 * and the outbound request is awaited inside `after()` because Vercel kills a
 * function as soon as its response is sent. Only the handshake is awaited —
 * the worker acknowledges before running Gemini.
 */

import { after } from 'next/server'
import { resolveInternalStepOrigins } from '@/lib/jobs/resolveInternalStepOrigins'

export async function postScenePolishStep(jobId: string): Promise<void> {
  const origins = resolveInternalStepOrigins()
  const secret = process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal'
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim()

  let lastErr: unknown = null
  for (let i = 0; i < origins.length; i++) {
    const url = `${origins[i]}/api/internal/jobs/scene-polish/step`
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-internal-job': secret,
          ...(bypass ? { 'x-vercel-protection-bypass': bypass } : {}),
        },
        body: JSON.stringify({ jobId }),
      })
      if (res.ok) return
      const body = (await res.text().catch(() => '')).slice(0, 300)
      if ((res.status === 401 || res.status === 403 || res.status === 508) && i + 1 < origins.length) {
        continue
      }
      // 508 = Vercel recursion protection (function self-fetch via x-vercel-id).
      // Client-driven /api/vision/polish-scene/step ticks continue the job.
      console.error(
        `[Scene Polish] Step dispatch returned ${res.status} for job ${jobId} url=${url} body=${body}`
      )
      return
    } catch (err) {
      lastErr = err
      if (i + 1 < origins.length) continue
    }
  }

  if (lastErr) {
    console.error('[Scene Polish] Step dispatch failed:', lastErr)
  }
}

/** Queue a step so the dispatch survives until after the current response is sent. */
export function scheduleScenePolishStep(jobId: string): void {
  try {
    after(() => postScenePolishStep(jobId))
  } catch {
    void postScenePolishStep(jobId)
  }
}
