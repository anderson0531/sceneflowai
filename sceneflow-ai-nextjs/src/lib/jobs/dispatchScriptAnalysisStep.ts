/**
 * Dispatch one Audience Resonance (script_analysis) worker step over HTTP.
 *
 * Each invocation gets its own serverless isolate, so memory never accumulates
 * across LLM calls. Vercel terminates a function once its response is sent, so
 * the outbound request is awaited inside `after()` rather than fired and
 * forgotten — otherwise the chain silently dies and the job stalls.
 *
 * What is awaited is only the *handshake*: the worker route acknowledges a step
 * before running it. Awaiting the phase itself would keep this function alive for
 * the whole phase, and since every step dispatches the next one the same way, the
 * lifetimes nested and the 60s start route timed out waiting on the entire job.
 */

import { after } from 'next/server'
import { resolveInternalStepOrigins } from '@/lib/jobs/resolveInternalStepOrigins'

export async function postScriptAnalysisStep(jobId: string): Promise<void> {
  const origins = resolveInternalStepOrigins()
  const secret = process.env.INTERNAL_JOB_SECRET || 'sceneflow-internal'
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET?.trim()

  let lastErr: unknown = null
  for (let i = 0; i < origins.length; i++) {
    const url = `${origins[i]}/api/internal/jobs/script-analysis/step`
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
      // Client-driven /api/vision/review-script/step ticks continue the job.
      console.error(
        `[ScriptAnalysis] Step dispatch returned ${res.status} for job ${jobId} url=${url} body=${body}`
      )
      return
    } catch (err) {
      lastErr = err
      if (i + 1 < origins.length) continue
    }
  }

  if (lastErr) {
    console.error('[ScriptAnalysis] Step dispatch failed:', lastErr)
  }
}

/**
 * Queue a step so the dispatch survives until after the current response is sent.
 *
 * For use from request handlers that are not themselves steps. A step chains its
 * successor by awaiting {@link postScriptAnalysisStep} inside the `after()`
 * it is already running in, rather than nesting another one.
 */
export function scheduleScriptAnalysisStep(jobId: string): void {
  try {
    after(() => postScriptAnalysisStep(jobId))
  } catch {
    // Outside a request lifecycle (e.g. scripts) — fall back to a direct call.
    void postScriptAnalysisStep(jobId)
  }
}
