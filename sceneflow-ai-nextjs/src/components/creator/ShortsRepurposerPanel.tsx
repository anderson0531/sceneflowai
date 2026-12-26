'use client'

import React, { useCallback, useState } from 'react'
import { Button } from '@/components/ui/Button'
import {
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Smartphone,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { ShortsReframeMode, ViralShortCandidate } from '@/lib/creator/shortsAndAutopilot'
import {
  KINETIC_CAPTION_PRESETS,
  type KineticCaptionStyleId,
} from '@/lib/creator/kineticCaptionsEngine'

export interface ShortsSourceScene {
  sceneId: string
  sceneIndex: number
  heading?: string
  durationSec: number
  spokenText: string
  renderedVideoUrl?: string
  hasTalkingHead?: boolean
  hasScreenRecording?: boolean
  musicAudioUrl?: string
}

export interface ShortsRepurposerPanelProps {
  projectId: string
  projectTitle?: string
  language?: string
  masterVideoUrl?: string
  scenes: ShortsSourceScene[]
}

const REFRAME_OPTIONS: Array<{ id: ShortsReframeMode; label: string; desc: string }> = [
  {
    id: 'crop_fill',
    label: 'Smart 9:16 Vertical Crop (0 cr)',
    desc: 'Fills 1080×1920 cleanly—best for talking-head / close-up shots',
  },
  {
    id: 'split_screen',
    label: 'Split-Screen (Wide Top + Host Bottom · 0 cr)',
    desc: 'Shows full 16:9 screen/B-roll above and zoomed presenter below',
  },
  {
    id: 'blur_pillarbox',
    label: 'Cinema Blur-Pillar (Uncropped 16:9 · 0 cr)',
    desc: 'Preserves full wide shot over dark blur + vertical kinetic captions',
  },
  {
    id: 'native_9x16',
    label: 'Native 9:16 Re-Frame',
    desc: 'Uses vertical crop/composition optimized for full-frame vertical cinema',
  },
]

export function ShortsRepurposerPanel({
  projectId,
  projectTitle = '',
  language = 'en',
  masterVideoUrl,
  scenes,
}: ShortsRepurposerPanelProps) {
  const [candidates, setCandidates] = useState<ViralShortCandidate[]>([])
  const [hunting, setHunting] = useState(false)
  const [customFocus, setCustomFocus] = useState('')
  const [targetCount, setTargetCount] = useState(4)
  const [renderingId, setRenderingId] = useState<string | null>(null)

  const handleHuntShorts = useCallback(async () => {
    if (scenes.length === 0) {
      toast.error('Add scenes or script content before hunting viral clips')
      return
    }
    setHunting(true)
    try {
      const res = await fetch('/api/creator/shorts/hunt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          projectTitle,
          language,
          targetCount,
          customFocus: customFocus.trim() || undefined,
          scenes: scenes.map((s) => ({
            sceneId: s.sceneId,
            sceneIndex: s.sceneIndex,
            heading: s.heading,
            durationSec: s.durationSec,
            spokenText: s.spokenText,
            hasTalkingHead: s.hasTalkingHead,
            hasScreenRecording: s.hasScreenRecording,
            hasRenderedVideo: Boolean(s.renderedVideoUrl || masterVideoUrl),
          })),
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !Array.isArray(data?.candidates)) {
        throw new Error(data?.error || 'Failed to hunt viral clips')
      }
      setCandidates(data.candidates)
      toast.success(`Found ${data.candidates.length} high-retention vertical Short candidates!`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Viral clip hunt failed')
    } finally {
      setHunting(false)
    }
  }, [projectId, projectTitle, language, targetCount, customFocus, scenes, masterVideoUrl])

  const updateCandidate = (id: string, patch: Partial<ViralShortCandidate>) => {
    setCandidates((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
  }

  const handleRenderShort = useCallback(
    async (clip: ViralShortCandidate) => {
      const scene = scenes[clip.sceneIndex]
      const sourceVideoUrl = scene?.renderedVideoUrl || masterVideoUrl
      if (!sourceVideoUrl) {
        toast.error(
          'Render at least one scene clip or master stream first before exporting 9:16 MP4'
        )
        return
      }
      setRenderingId(clip.id)
      updateCandidate(clip.id, { status: 'rendering' })
      try {
        const res = await fetch('/api/creator/shorts/render', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            sceneId: scene?.sceneId || `short-${clip.sceneIndex + 1}`,
            sceneNumber: clip.sceneIndex + 1,
            sourceVideoUrl,
            startSec: clip.startSec,
            endSec: clip.endSec,
            hookBanner: clip.hookBanner,
            spokenExcerpt: clip.spokenExcerpt,
            reframeMode: clip.reframeMode,
            captionStyle: clip.captionStyle,
            includeCaptions: true,
            musicAudioUrl: scene?.musicAudioUrl,
            language,
            loudnessTarget: 'web-14lufs',
          }),
        })
        const data = await res.json().catch(() => ({}))
        if (!res.ok || !data?.jobId) {
          throw new Error(data?.error || '9:16 Cloud Run render failed to start')
        }
        toast.info('Rendering 1080×1920 9:16 Short with kinetic captions on Cloud Run…')

        // Poll Cloud Run render job cleanly
        const pollUrl = data.pollUrl
        let finishedUrl: string | null = null
        for (let attempt = 0; attempt < 60; attempt++) {
          await new Promise((r) => setTimeout(r, 3000))
          const pollRes = await fetch(pollUrl)
          const pollData = await pollRes.json().catch(() => ({}))
          if (pollData?.status === 'COMPLETED' && (pollData?.downloadUrl || pollData?.outputUrl)) {
            finishedUrl = pollData.downloadUrl || pollData.outputUrl
            break
          }
          if (pollData?.status === 'FAILED') {
            throw new Error(pollData?.error || 'Cloud Run 9:16 render failed')
          }
        }

        if (!finishedUrl) {
          throw new Error('Render still running on Cloud Run — check Final Streams shortly')
        }

        updateCandidate(clip.id, {
          status: 'ready',
          renderedMp4Url: finishedUrl,
          renderJobId: data.jobId,
        })
        toast.success(`9:16 Short "${clip.title}" is ready to download & publish!`)
      } catch (err) {
        updateCandidate(clip.id, { status: 'error' })
        toast.error(err instanceof Error ? err.message : '9:16 render failed')
      } finally {
        setRenderingId(null)
      }
    },
    [scenes, masterVideoUrl, projectId, language]
  )

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/15 p-3 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-cyan-100">
            <strong className="text-cyan-300">1-Click Long-Form &rarr; 9:16 Viral Shorts Engine:</strong>{' '}
            Vertex Omni&apos;s edit API preserves source aspect ratio, so SceneFlow converts <em>every shot</em> into crisp <code>1080&times;1920</code> vertical MP4s on Cloud Run GPU FFmpeg using Smart Vertical Crop, Split-Screen (Demo + Host), or Cinema Blur-Pillar + Kinetic Captions &amp; `-14 LUFS` mastering.
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={customFocus}
            onChange={(e) => setCustomFocus(e.target.value)}
            placeholder="Optional hook angle (e.g., contrarian takes, bold stats, emotional stories)..."
            className="flex-1 min-w-[220px] rounded-md border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
          />
          <select
            value={targetCount}
            onChange={(e) => setTargetCount(Number(e.target.value))}
            className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200"
          >
            <option value={3}>Top 3 Shorts</option>
            <option value={4}>Top 4 Shorts</option>
            <option value={6}>Top 6 Shorts</option>
          </select>
          <Button
            type="button"
            size="sm"
            disabled={hunting}
            onClick={() => void handleHuntShorts()}
            className="h-8 bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-slate-950 font-semibold text-xs"
          >
            {hunting ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
            )}
            Hunt Viral Shorts (Gemini)
          </Button>
        </div>
      </div>

      {candidates.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-800 bg-slate-900/30 p-8 text-center space-y-2">
          <Smartphone className="h-8 w-8 mx-auto text-slate-600" />
          <p className="text-xs font-medium text-slate-300">
            Click &ldquo;Hunt Viral Shorts&rdquo; to automatically mine your episode for 25–60s YouTube Shorts, Instagram Reels, and TikToks.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {candidates.map((clip) => (
            <div
              key={clip.id}
              className="rounded-xl border border-slate-800 bg-slate-900/60 p-3 space-y-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold text-emerald-300 tabular-nums">
                      Hook {clip.hookScore}/100
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Scene #{clip.sceneIndex + 1} · {clip.startSec}s–{clip.endSec}s ({clip.durationSec}s)
                    </span>
                  </div>
                  <h4 className="text-xs font-semibold text-white mt-1">{clip.title}</h4>
                  <p className="text-[11px] text-slate-400 mt-0.5">{clip.rationale}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-wider text-slate-400">
                    Top Hook Banner
                  </label>
                  <input
                    type="text"
                    value={clip.hookBanner}
                    onChange={(e) => updateCandidate(clip.id, { hookBanner: e.target.value })}
                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-amber-200"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase tracking-wider text-slate-400">
                    9:16 Reframe Mode
                  </label>
                  <select
                    value={clip.reframeMode}
                    onChange={(e) =>
                      updateCandidate(clip.id, {
                        reframeMode: e.target.value as ShortsReframeMode,
                      })
                    }
                    className="w-full rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-xs text-slate-100"
                  >
                    {REFRAME_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <select
                  value={clip.captionStyle}
                  onChange={(e) =>
                    updateCandidate(clip.id, {
                      captionStyle: e.target.value as KineticCaptionStyleId,
                    })
                  }
                  className="rounded-md border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200"
                >
                  {Object.values(KINETIC_CAPTION_PRESETS).map((p) => (
                    <option key={p.id} value={p.id}>
                      Captions: {p.label}
                    </option>
                  ))}
                </select>

                <div className="flex items-center gap-1.5">
                  {clip.renderedMp4Url && (
                    <a
                      href={clip.renderedMp4Url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 text-[11px] font-medium text-emerald-200 hover:bg-emerald-500/25"
                    >
                      <Download className="h-3 w-3" />
                      Download 9:16 MP4
                    </a>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={renderingId === clip.id}
                    onClick={() => void handleRenderShort(clip)}
                    className="h-7 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-[11px]"
                  >
                    {renderingId === clip.id ? (
                      <>
                        <Loader2 className="mr-1 h-3 w-3 animate-spin" />
                        Rendering 9:16…
                      </>
                    ) : clip.status === 'ready' ? (
                      <>
                        <CheckCircle2 className="mr-1 h-3 w-3" />
                        Re-Render 9:16
                      </>
                    ) : (
                      <>
                        <Film className="mr-1 h-3 w-3" />
                        Render 9:16 MP4
                      </>
                    )}
                  </Button>
                </div>
              </div>

              {clip.renderedMp4Url && (
                <video
                  src={clip.renderedMp4Url}
                  controls
                  playsInline
                  className="mx-auto max-h-64 rounded-lg border border-slate-700"
                />
              )}

              {clip.hashtags.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-1">
                  {clip.hashtags.map((tag, i) => (
                    <span
                      key={i}
                      className="rounded bg-slate-800/80 px-1.5 py-0.5 text-[10px] text-cyan-300"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
