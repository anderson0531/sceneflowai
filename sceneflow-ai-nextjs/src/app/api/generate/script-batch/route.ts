import { NextRequest } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { resolveRequestStoryLocale } from '@/i18n/server/requestLocale'
import { buildProperNounGlossary, localeDirective } from '@/lib/prompts/localeDirective'
import { CreditService } from '@/services/CreditService'
import { quoteScriptGenerationCredits } from '@/lib/credits/quoteGenerationCredits'
import { resolveActiveUserTier } from '@/lib/credits/resolveUserTier'

export const runtime = 'nodejs'
export const maxDuration = 300

type SceneIn = { id?: string; slugline?: string; summary?: string; objective?: string; keyAction?: string; emotionalTone?: string }

function upper(s?: string): string { return String(s || '').toUpperCase() }
function clean(s?: string): string { return String(s || '').replace(/\s+/g, ' ').trim() }

function buildBriefPrompt({ title, treatment, scenes, index }: { title?: string; treatment?: any; scenes: SceneIn[]; index: number }) {
  const logline = treatment?.logline || title || ''
  const chars = Array.isArray(treatment?.characters) ? treatment.characters : []
  const charLines = chars.map((c:any)=>`- ${c.name}: ${c.description}`).join('\n') || '- (none)'
  const current = scenes[index]
  const prev = index>0 ? scenes[index-1] : null
  const next = index<scenes.length-1 ? scenes[index+1] : null
  return [
    'You are an expert script editor and story analyst.',
    'Create a concise Director\'s Brief for the CURRENT SCENE to guide a screenwriter.',
    '',
    '--- OVERALL CONTEXT ---',
    `LOGLINE: ${logline}`,
    `KEY CHARACTERS:\n${charLines}`,
    '',
    '--- SCENE SEQUENCE CONTEXT ---',
    prev ? `PREVIOUS SCENE SUMMARY: ${prev.summary || ''}` : 'PREVIOUS SCENE SUMMARY: This is the opening scene.',
    `CURRENT SCENE SUMMARY: ${current.summary || ''}`,
    `CURRENT SCENE OBJECTIVE: ${current.objective || 'Not specified.'}`,
    next ? `NEXT SCENE SUMMARY: ${next.summary || ''}` : 'NEXT SCENE SUMMARY: This is the final scene.',
    '',
    '--- YOUR TASK ---',
    'Provide Core Purpose, Emotional Arc, Key Beats & Subtext, and Setup for Next Scene. Keep concise and actionable.'
  ].join('\n')
}

function buildScenePrompt({ title, episode, sceneNumber, scene, directorsBrief, languageBlock = '' }: { title?: string; episode?: string; sceneNumber: number; scene: SceneIn; directorsBrief: string; languageBlock?: string }) {
  const slug = upper(scene.slugline || 'INT./EXT. LOCATION - DAY')
  return [
    'You are an award-winning screenwriter. Write a compelling, professional, and COMPLETE scene script.',
    'Requirements:',
    '- The scene must be COMPLETE from beginning to end, fully realizing its objective.',
    '- Include SCENE START/SCENE END.',
    '- Include a clear slugline.',
    '- Use VISUAL and AUDIO sections.',
    '- Include an Estimated Duration line (video duration, not reading time).',
    '- Cinematic, specific, sensory detail; avoid generic filler.',
    '',
    '--- CONTEXT & DIRECTION ---',
    `DIRECTOR'S BRIEF: ${directorsBrief || '(not provided)'}`,
    '-------------------------',
    '',
    title && `TITLE: ${title}`,
    episode && `EPISODE: ${episode}`,
    `SCENE NUMBER: ${sceneNumber}`,
    '',
    `SLUGLINE: ${slug}`,
    `SUMMARY: ${scene.summary || ''}`,
    scene.objective ? `SCENE OBJECTIVE: ${scene.objective}` : '',
    scene.keyAction ? `KEY ACTION: ${scene.keyAction}` : '',
    scene.emotionalTone ? `EMOTIONAL TONE: ${scene.emotionalTone}` : '',
    '',
    'Now, using the Director\'s Brief for guidance, produce the complete scene.',
    languageBlock
  ].filter(Boolean).join('\n')
}

function deterministicFallback(title: string, episode: string, scenes: SceneIn[]): string {
  return scenes.map((s, i) => [
    `SCENE: ${i+1}`,
    title && `Title: ${title}`,
    episode && `Episode: ${episode}`,
    'Estimated Duration: 60 seconds',
    '',
    'SCENE START',
    '',
    upper(s.slugline || 'INT./EXT. LOCATION - DAY'),
    '',
    'VISUAL:',
    s.summary || '',
    '',
    'AUDIO:',
    'SOUND — ambient environment, subtle and textured',
    'HOST (V.O.) — one line that frames intent.',
    '',
    'SCENE END'
  ].filter(Boolean).join('\n')).join('\n\n')
}

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit & { timeoutMs?: number } = {}) {
  const { timeoutMs = 40000, ...rest } = init
  const controller = new AbortController()
  const id = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const resp = await fetch(input, { ...rest, signal: controller.signal })
    return resp
  } finally {
    clearTimeout(id)
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions as any).catch(() => null)
    if (!session) {
      return new Response(JSON.stringify({ success: false, error: 'Unauthorized' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      })
    }
    const forwardHeaders: Record<string, string> = { 'Content-Type': 'application/json' }
    const incomingCookie = req.headers.get('cookie')
    if (incomingCookie) forwardHeaders.cookie = incomingCookie
    const body = await req.json().catch(()=>({}))
    const scenes: SceneIn[] = Array.isArray(body?.scenes) ? body.scenes : []
    if (!scenes.length) return new Response('scenes[] required', { status: 400 })

    const userId = (session as any)?.user?.id || (session as any)?.user?.email
    const userTier = userId ? await resolveActiveUserTier(userId) : null
    const scriptQuote = quoteScriptGenerationCredits({
      sceneCount: scenes.length,
      tierName: userTier,
    })
    if (userId) {
      const hasCredits = await CreditService.ensureCredits(userId, scriptQuote.credits)
      if (!hasCredits) {
        return new Response(
          JSON.stringify({ success: false, error: 'Insufficient credits for batch script generation', required: scriptQuote.credits }),
          { status: 402, headers: { 'Content-Type': 'application/json' } }
        )
      }
    }
    const title = clean(body?.title || '')
    const episode = clean(body?.episode || '')
    const treatment = body?.treatment || {}

    // Scene scripts are read and performed, so they have to be written in the
    // language the treatment is in.
    const { storyLocale, properNouns } = await resolveRequestStoryLocale(req, {
      projectId: body?.projectId,
    })
    const languageBlock = localeDirective(storyLocale, {
      properNouns: buildProperNounGlossary(
        { characters: Array.isArray(treatment?.characters) ? treatment.characters : [] },
        [...properNouns, title]
      ),
    })

    const origin = req.nextUrl?.origin || process.env.NEXT_PUBLIC_SITE_URL || process.env.VERCEL_URL || ''
    const base = String(origin).replace(/^https?:\/\//, '').replace(/\/$/, '')
    const url = `https://${base}/api/cue/respond`

      // Build cacheable treatment context (identical for all scenes in this batch)
      const batchChars = Array.isArray(treatment?.characters) ? treatment.characters : []
      const treatmentContext = [
        title ? `TITLE: ${title}` : '',
        treatment?.logline ? `LOGLINE: ${treatment.logline}` : '',
        batchChars.length > 0 ? `CHARACTERS:\n${batchChars.map((c:any) => `- ${c.name}: ${c.description}`).join('\n')}` : '',
        treatment?.genre ? `GENRE: ${treatment.genre}` : '',
        treatment?.tone ? `TONE: ${treatment.tone}` : '',
      ].filter(Boolean).join('\n\n')
      
      const batchProjectId = body?.projectId || 'batch-default'

    let outParts: string[] = []
    for (let i=0;i<scenes.length;i++) {
      try {
        // Step 1: Director's Brief (timeout ~20s)
        const briefPrompt = buildBriefPrompt({ title, treatment, scenes, index: i })
        const briefResp = await fetchWithTimeout(url, { method:'POST', headers: forwardHeaders, body: JSON.stringify({ prompt: briefPrompt, context: { mode:'text', type:'analysis', cacheZone: 'batch_brief', cacheContext: treatmentContext, projectId: batchProjectId } }), timeoutMs: 20000 })
        const briefJson = await briefResp.json().catch(()=>({}))
        const directorsBrief = String(briefJson?.reply || '').trim()
        // Step 2: Strict scene script (timeout ~60s)
        const scenePrompt = buildScenePrompt({ title, episode, sceneNumber: i+1, scene: scenes[i], directorsBrief, languageBlock })
        const sceneResp = await fetchWithTimeout(url, { method:'POST', headers: forwardHeaders, body: JSON.stringify({ prompt: scenePrompt, context: { mode:'scene_script', type:'scene_script', cacheZone: 'batch_script', cacheContext: treatmentContext, projectId: batchProjectId } }), timeoutMs: 60000 })
        if (!sceneResp.ok) throw new Error('Scene gen failed')
        const sceneJson = await sceneResp.json().catch(()=>({}))
        const sceneText = String(sceneJson?.reply || '').trim()
        outParts.push(`SCENE: ${i+1}\n\n${sceneText}`)
      } catch {
        // fallback single scene
        outParts.push(deterministicFallback(title, episode, [scenes[i]]))
      }
    }

    const out = outParts.join('\n\n')
    if (userId && out) {
      await CreditService.charge(userId, scriptQuote.credits, 'ai_usage', body?.projectId || null, {
        operation: 'generate_script_batch',
        sceneCount: scenes.length,
        providerUsd: scriptQuote.providerUsd,
      }).catch((err: unknown) => console.warn('[generate/script-batch] Credit charge failed:', err))
    }
    return new Response(out, { status: 200, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  } catch (e: any) {
    return new Response(`Batch script failed: ${e?.message || 'unknown'}`, { status: 500 })
  }
}


