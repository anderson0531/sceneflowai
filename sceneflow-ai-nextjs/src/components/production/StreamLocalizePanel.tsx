'use client'

import React, { useMemo } from 'react'
import { CheckCircle2, Cloud, Loader2, Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Switch } from '@/components/ui/switch'
import { cn } from '@/lib/utils'
import {
  clampStreamLocalizeSpeed,
  readScriptScenesFromProject,
} from '@/lib/streams/streamLocalize'
import {
  MAX_DUB_AUDIO_PLAYBACK_RATE,
  MIN_DUB_AUDIO_PLAYBACK_RATE,
} from '@/lib/scene/languageShotLocalize'
import {
  getLocalizeState,
  type ProjectStream,
  type StreamStemMode,
} from '@/lib/streams/projectStreams'
import { useStreamLocalize } from '@/hooks/streams/useStreamLocalize'
import type { SceneProductionData } from '@/components/vision/scene-production/types'
import type { FinalCutSelection } from '@/lib/types/finalCut'

export interface StreamLocalizePanelProps {
  projectId: string
  projectTitle?: string
  script?: unknown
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
  onOpenMultilanguagePlanner?: () => void
}

function stageDisplayLabel(stage: string): string {
  switch (stage) {
    case 'stems':
      return 'Demucs Background Stems'
    case 'translate':
      return 'Scene-Batched Translation'
    case 'generate':
      return 'Parallel 15s Clips & Dub TTS'
    case 'render_scenes':
      return 'Parallel Cloud Run Scene Renders'
    case 'final_cut':
      return 'Final Cut Master Stitch'
    case 'done':
      return 'Completed'
    default:
      return stage
  }
}

function sceneStatusLabel(status: string): string {
  if (status === 'complete') return 'Complete'
  if (status === 'rendering') return 'Rendering'
  if (status === 'preparing-stems') return 'Preparing stems'
  if (status === 'skipped') return 'Skipped'
  if (status === 'error') return 'Error'
  return status
}

function localizeStatusBadge(status: string | undefined): string {
  const styles: Record<string, string> = {
    idle: 'bg-zinc-700/60 text-zinc-300',
    preparing: 'bg-amber-500/15 text-amber-200',
    processing: 'bg-cyan-500/15 text-cyan-200',
    rendering: 'bg-amber-500/15 text-amber-200',
    stitching: 'bg-cyan-500/15 text-cyan-200',
    ready: 'bg-emerald-500/15 text-emerald-200',
    completed: 'bg-emerald-500/15 text-emerald-200',
    error: 'bg-red-500/15 text-red-200',
    failed: 'bg-red-500/15 text-red-200',
  }
  return styles[String(status)] || styles.idle
}

export function StreamLocalizePanel({
  projectId,
  projectTitle,
  script,
  metadata,
  stream,
  allStreams,
  sceneProductionState,
  finalCutSelection,
  onSaveStreams,
  onPersistSceneProduction,
  reloadSceneProduction,
  onOpenMultilanguagePlanner,
}: StreamLocalizePanelProps) {
  const persisted = getLocalizeState(stream)
  const {
    running,
    activeJob,
    localizeDraft,
    setSpeed,
    setStemMode,
    runLocalize,
  } = useStreamLocalize({
    projectId,
    projectTitle,
    script,
    metadata,
    stream,
    allStreams,
    sceneProductionState,
    finalCutSelection,
    onSaveStreams,
    onPersistSceneProduction,
    reloadSceneProduction,
  })

  const scriptScenes = useMemo(() => readScriptScenesFromProject(script), [script])
  const activeLocalize = running ? localizeDraft : persisted
  const clampedSpeed = clampStreamLocalizeSpeed(localizeDraft.speed)

  return (
    <div className="space-y-4">
      <p className="text-[11px] text-zinc-400 leading-relaxed">
        15s Hybrid Localization uses your clean 2-way plan from the Mixer &amp; Stream Planner:
        <strong className="text-zinc-200"> Regenerate Clip</strong> builds native localized video for on-camera dialogue &amp; optional signage,
        while <strong className="text-zinc-200">Dub Master</strong> expands 15s handles first, slows video gently down to 0.85×, and caps dubbed audio speed at{' '}
        <strong className="text-cyan-300">1.15× max</strong> for natural delivery.
      </p>

      {/* Durable Cloud Job Progress Banner */}
      {activeJob && (activeJob.status === 'queued' || activeJob.status === 'processing') && (
        <div className="rounded-lg border border-cyan-500/40 bg-cyan-950/25 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-medium text-cyan-100">
              <Cloud className="w-4 h-4 text-cyan-300 animate-pulse" />
              <span>Cloud Build Running: {stageDisplayLabel(activeJob.stage)}</span>
            </div>
            <span className="text-xs font-mono text-cyan-200">{activeJob.progress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-cyan-500 to-violet-500 transition-all duration-500"
              style={{ width: `${Math.max(4, Math.min(100, activeJob.progress))}%` }}
            />
          </div>
          {activeJob.subtitle && (
            <p className="text-[11px] text-cyan-200/80">{activeJob.subtitle}</p>
          )}
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-xs text-zinc-300">Dubbed dialogue speed ceiling</span>
            <span className="text-xs font-mono text-violet-300">
              {clampedSpeed.toFixed(2)}×
            </span>
          </div>
          <input
            type="range"
            min={MIN_DUB_AUDIO_PLAYBACK_RATE}
            max={MAX_DUB_AUDIO_PLAYBACK_RATE}
            step={0.05}
            value={clampedSpeed}
            disabled={running}
            onChange={(e) => setSpeed(Number(e.target.value))}
            className="w-full accent-violet-500"
          />
          <p className="text-[11px] text-zinc-500 mt-1.5">
            Quality-locked dubbed audio range ({MIN_DUB_AUDIO_PLAYBACK_RATE.toFixed(2)}× – {MAX_DUB_AUDIO_PLAYBACK_RATE.toFixed(2)}× max).
          </p>
        </div>

        <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3 flex flex-col justify-between">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs text-zinc-300">Keep original background stems</p>
              <p className="text-[11px] text-zinc-500 mt-0.5">
                Demucs removes Master speech on dubbed shots while preserving ambient SFX &amp; music.
              </p>
            </div>
            <Switch
              checked={localizeDraft.stemMode === 'keep-background'}
              disabled={running}
              onCheckedChange={(checked) =>
                setStemMode((checked ? 'keep-background' : 'mute-all') as StreamStemMode)
              }
            />
          </div>
        </div>
      </div>

      <div className="rounded-lg border border-zinc-800/80 bg-zinc-900/30 overflow-hidden">
        <div className="px-3 py-2 border-b border-zinc-800/80 flex items-center justify-between gap-2">
          <span className="text-[11px] uppercase tracking-wider text-zinc-500 font-medium">
            Scenes in stream ({scriptScenes.length})
          </span>
          <span
            className={cn(
              'text-[10px] uppercase tracking-wider px-2 py-0.5 rounded',
              localizeStatusBadge(activeJob?.status ?? activeLocalize.status)
            )}
          >
            {activeJob?.status ?? activeLocalize.status}
          </span>
        </div>
        <ul className="divide-y divide-zinc-800/60 max-h-48 overflow-y-auto">
          {scriptScenes.map(({ sceneId, sceneNumber, scene }) => {
            const sceneStatus = activeLocalize.sceneStatuses?.[sceneId]
            const heading =
              typeof (scene as { heading?: unknown }).heading === 'string'
                ? (scene as { heading: string }).heading
                : `Scene ${sceneNumber}`
            return (
              <li key={sceneId} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                <span className="text-zinc-300 truncate">{heading}</span>
                <span
                  className={cn(
                    'shrink-0 text-[10px] uppercase tracking-wide',
                    sceneStatus?.status === 'complete'
                      ? 'text-emerald-300'
                      : sceneStatus?.error
                        ? 'text-red-300'
                        : 'text-zinc-500'
                  )}
                >
                  {sceneStatus
                    ? sceneStatusLabel(sceneStatus.status)
                    : activeLocalize.status === 'ready'
                      ? 'Ready'
                      : 'Queued on build'}
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      {(activeJob?.error || activeLocalize.error) ? (
        <p className="text-xs text-red-300">{activeJob?.error || activeLocalize.error}</p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          className="bg-sf-primary hover:bg-sf-accent text-white"
          disabled={running || scriptScenes.length === 0}
          onClick={() => void runLocalize()}
        >
          {running ? (
            <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
          ) : (
            <Sparkles className="w-4 h-4 mr-1.5" />
          )}
          {running
            ? 'Building in Cloud…'
            : activeLocalize.status === 'ready'
              ? 'Rebuild Localized Master'
              : 'Build Localized Master (Cloud Hybrid)'}
        </Button>
        {onOpenMultilanguagePlanner && (
          <Button
            size="sm"
            variant="outline"
            className="border-zinc-700 text-zinc-200 hover:bg-zinc-800"
            onClick={onOpenMultilanguagePlanner}
          >
            Edit Hybrid Shot Plan
          </Button>
        )}
        {activeLocalize.status === 'ready' && stream.mp4Url ? (
          <span className="inline-flex items-center gap-1 text-xs text-emerald-300">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Master ready — Preview or Publish above.
          </span>
        ) : null}
      </div>
    </div>
  )
}
