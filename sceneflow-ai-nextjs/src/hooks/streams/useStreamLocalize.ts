'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { toast } from 'sonner'
import type { SceneProductionData } from '@/components/vision/scene-production/types'
import {
  clampDubAudioPlaybackRate,
  resolveLanguageShotMethod,
  type ActiveLanguageShotMethod,
} from '@/lib/scene/languageShotLocalize'
import {
  resolveLanguageClipPlayback,
  resolveProjectMasterLanguage,
} from '@/lib/scene/languageClipVersions'
import { readScriptScenesFromProject } from '@/lib/streams/streamLocalize'
import {
  getLocalizeState,
  type ProjectStream,
  type StreamLocalizeMode,
  type StreamLocalizeState,
  type StreamStemMode,
} from '@/lib/streams/projectStreams'
import type { FinalCutSelection, ProductionLanguage } from '@/lib/types/finalCut'

export interface UseStreamLocalizeArgs {
  projectId: string
  projectTitle?: string
  script: unknown
  metadata: unknown
  stream: ProjectStream
  allStreams: ProjectStream[]
  sceneProductionState: Record<string, SceneProductionData>
  finalCutSelection: FinalCutSelection
  onSaveStreams: (
    streams: ProjectStream[],
    compat?: { exportedVideoUrl?: string; exportedAnimaticUrl?: string }
  ) => Promise<void>
  onPersistSceneProduction: (
    sceneId: string,
    updater: (current: SceneProductionData | undefined) => SceneProductionData | undefined
  ) => void
  reloadSceneProduction: () => Promise<Record<string, SceneProductionData>>
}

export interface DurableLocalizeJobStatus {
  id: string
  status: string
  progress: number
  stage: string
  subtitle: string
  error?: string | null
  targetLanguages: string[]
  streamUrlsByLanguage?: Record<string, string>
}

export function useStreamLocalize({
  projectId,
  script,
  metadata,
  stream,
  allStreams,
  sceneProductionState,
  finalCutSelection,
  onSaveStreams,
  reloadSceneProduction,
}: UseStreamLocalizeArgs) {
  const [running, setRunning] = useState(false)
  const [activeJob, setActiveJob] = useState<DurableLocalizeJobStatus | null>(null)
  const [localizeDraft, setLocalizeDraft] = useState<StreamLocalizeState>(() => {
    const initial = getLocalizeState(stream)
    return {
      ...initial,
      speed: clampDubAudioPlaybackRate(initial.speed),
    }
  })
  const runningLocalizeRef = useRef<StreamLocalizeState>(localizeDraft)

  useEffect(() => {
    if (running) return
    const next = getLocalizeState(stream)
    setLocalizeDraft({
      ...next,
      speed: clampDubAudioPlaybackRate(next.speed),
    })
  }, [
    running,
    stream.localize?.updatedAt,
    stream.localize?.mode,
    stream.localize?.speed,
    stream.localize?.stemMode,
    stream.localize?.status,
  ])

  // Check if a durable server-side multilanguage job is already running for this project/language
  useEffect(() => {
    let cancelled = false
    const checkStatus = async () => {
      try {
        const res = await fetch(
          `/api/streams/localize/status?projectId=${encodeURIComponent(projectId)}`,
          { credentials: 'include' }
        )
        if (!res.ok || cancelled) return
        const data = (await res.json()) as { job?: any }
        const job = data.job
        if (!job || cancelled) return
        const langs: string[] = Array.isArray(job.targetLanguages) ? job.targetLanguages : []
        if (langs.length > 0 && !langs.includes(stream.language)) return
        setActiveJob({
          id: job.id,
          status: job.status,
          progress: job.progress ?? 0,
          stage: job.stage ?? 'translate',
          subtitle: job.subtitle ?? '',
          error: job.error ?? null,
          targetLanguages: langs,
          streamUrlsByLanguage: job.telemetry?.streamUrlsByLanguage ?? job.result?.streamUrlsByLanguage,
        })
        if (job.status === 'queued' || job.status === 'processing') {
          setRunning(true)
        }
      } catch {
        // Ignore transient status fetch failures
      }
    }
    void checkStatus()
    return () => {
      cancelled = true
    }
  }, [projectId, stream.language])

  const persistStreamLocalize = useCallback(
    async (patch: Partial<StreamLocalizeState>) => {
      const mergedLocalize: StreamLocalizeState = {
        ...runningLocalizeRef.current,
        ...patch,
        speed: clampDubAudioPlaybackRate(patch.speed ?? runningLocalizeRef.current.speed),
        updatedAt: new Date().toISOString(),
      }
      runningLocalizeRef.current = mergedLocalize
      const nextStream: ProjectStream = {
        ...stream,
        localize: mergedLocalize,
      }
      const updated = allStreams.map((s) =>
        s.language === stream.language ? nextStream : s
      )
      await onSaveStreams(updated)
      setLocalizeDraft(mergedLocalize)
      return nextStream
    },
    [allStreams, onSaveStreams, stream]
  )

  const setDraft = useCallback((patch: Partial<StreamLocalizeState>) => {
    setLocalizeDraft((prev) => ({
      ...prev,
      ...patch,
      speed: clampDubAudioPlaybackRate(patch.speed ?? prev.speed),
    }))
  }, [])

  const saveDraftSettings = useCallback(async () => {
    await persistStreamLocalize({
      mode: 'dub',
      speed: clampDubAudioPlaybackRate(localizeDraft.speed),
      stemMode: localizeDraft.stemMode,
    })
  }, [localizeDraft.speed, localizeDraft.stemMode, persistStreamLocalize])

  // Poll durable server job while active
  useEffect(() => {
    if (!activeJob || (activeJob.status !== 'queued' && activeJob.status !== 'processing')) {
      return
    }
    let stopped = false
    const timer = setInterval(async () => {
      if (stopped) return
      try {
        const res = await fetch(
          `/api/streams/localize/status?jobId=${encodeURIComponent(activeJob.id)}`,
          { credentials: 'include' }
        )
        if (!res.ok || stopped) return
        const data = (await res.json()) as { job?: any }
        const job = data.job
        if (!job || stopped) return

        const nextStatus: DurableLocalizeJobStatus = {
          id: job.id,
          status: job.status,
          progress: job.progress ?? 0,
          stage: job.stage ?? 'translate',
          subtitle: job.subtitle ?? '',
          error: job.error ?? null,
          targetLanguages: job.targetLanguages ?? [],
          streamUrlsByLanguage: job.telemetry?.streamUrlsByLanguage ?? job.result?.streamUrlsByLanguage,
        }
        setActiveJob(nextStatus)

        if (job.status === 'completed') {
          setRunning(false)
          const masterUrl = nextStatus.streamUrlsByLanguage?.[stream.language]
          await reloadSceneProduction()
          if (masterUrl) {
            const renderedAt = new Date().toISOString()
            const mergedLocalize: StreamLocalizeState = {
              ...runningLocalizeRef.current,
              mode: 'dub',
              status: 'ready',
              error: undefined,
              updatedAt: renderedAt,
            }
            runningLocalizeRef.current = mergedLocalize
            const selection: FinalCutSelection = {
              ...finalCutSelection,
              format: 'full-video',
              language: stream.language as ProductionLanguage,
              presetId: 'all-video',
            }
            const nextStream: ProjectStream = {
              ...stream,
              localize: mergedLocalize,
              status: 'ready',
              mp4Url: masterUrl,
              renderedAt,
              format: 'full-video',
              finalCutSnapshot: selection,
            }
            const updated = allStreams.map((s) =>
              s.language === stream.language ? nextStream : s
            )
            await onSaveStreams(updated, { exportedVideoUrl: masterUrl })
            setLocalizeDraft(mergedLocalize)
          }
          toast.success(`${stream.language.toUpperCase()} localized stream is ready`)
        } else if (job.status === 'failed' || job.status === 'cancelled') {
          setRunning(false)
          await persistStreamLocalize({
            status: 'error',
            error: job.error || 'Localization job failed',
          })
          toast.error(job.error || 'Localization job failed')
        }
      } catch {
        // Keep polling on transient network error
      }
    }, 4500)

    return () => {
      stopped = true
      clearInterval(timer)
    }
  }, [
    activeJob,
    allStreams,
    finalCutSelection,
    onSaveStreams,
    persistStreamLocalize,
    reloadSceneProduction,
    stream,
  ])

  const runLocalize = useCallback(async () => {
    if (running) return
    setRunning(true)
    runningLocalizeRef.current = localizeDraft

    const language = stream.language
    const speed = clampDubAudioPlaybackRate(localizeDraft.speed)
    const stemMode = localizeDraft.stemMode
    const masterLanguage = resolveProjectMasterLanguage(
      (metadata as Record<string, unknown> | undefined) ?? undefined
    )
    const toastId = toast.loading(`Starting cloud hybrid build for ${language.toUpperCase()}…`)

    try {
      await persistStreamLocalize({
        mode: 'dub',
        speed,
        stemMode,
        status: 'preparing',
        error: undefined,
      })

      // Collect current 2-way Mixer shot choices ('regenerate' | 'double') across scenes
      const shotMethodOverrides: Record<string, ActiveLanguageShotMethod> = {}
      const signageOverrides: Record<string, string> = {}
      const scriptScenes = readScriptScenesFromProject(script)
      for (const { sceneId } of scriptScenes) {
        const prod = sceneProductionState[sceneId]
        if (!prod) continue
        const langMixer = prod.mixerSettingsByLanguage?.[language]
        const shotConfigs = langMixer?.languageShotConfigs || {}
        for (const seg of prod.segments || []) {
          const cfg = shotConfigs[seg.segmentId]
          const hasLangClip = !resolveLanguageClipPlayback(seg, language, masterLanguage).usingMaster
          shotMethodOverrides[seg.segmentId] = resolveLanguageShotMethod({
            config: cfg,
            hasLanguageClip: hasLangClip,
          }) as ActiveLanguageShotMethod
          if (cfg?.signageText?.trim()) {
            signageOverrides[seg.segmentId] = cfg.signageText.trim()
          }
        }
      }

      const res = await fetch('/api/streams/localize/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          projectId,
          targetLanguages: [language],
          preset: 'hybrid_cinema',
          resolutionPolicy: 'match_master',
          missingOnly: true,
          concurrency: 4,
          shotMethodOverrides,
          signageOverrides,
        }),
      })

      const data = (await res.json().catch(() => ({}))) as {
        jobId?: string
        dispatchedVia?: string
        error?: string
      }
      if (!res.ok || !data.jobId) {
        throw new Error(data.error || `Failed to start cloud localization (HTTP ${res.status})`)
      }

      setActiveJob({
        id: data.jobId,
        status: 'processing',
        progress: 5,
        stage: 'stems',
        subtitle: 'Queued autonomous server build (safe to close tab)',
        targetLanguages: [language],
      })
      await persistStreamLocalize({ status: 'rendering' })
      toast.success(
        `Cloud build started for ${language.toUpperCase()} — runs concurrently in the background.`,
        { id: toastId }
      )
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Localization failed'
      await persistStreamLocalize({ status: 'error', error: message })
      toast.error(message, { id: toastId })
      setRunning(false)
    }
  }, [
    localizeDraft,
    metadata,
    persistStreamLocalize,
    projectId,
    running,
    sceneProductionState,
    script,
    stream.language,
  ])

  const setMode = useCallback(
    (_mode: StreamLocalizeMode) => setDraft({ mode: 'dub' }),
    [setDraft]
  )
  const setSpeed = useCallback(
    (speed: number) => setDraft({ speed: clampDubAudioPlaybackRate(speed) }),
    [setDraft]
  )
  const setStemMode = useCallback(
    (stemMode: StreamStemMode) => setDraft({ stemMode }),
    [setDraft]
  )

  return {
    running,
    activeJob,
    localizeDraft,
    setDraft,
    saveDraftSettings,
    runLocalize,
    estimatedLipsyncCredits: 0,
    setMode,
    setSpeed,
    setStemMode,
  }
}
