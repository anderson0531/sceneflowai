'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import {
  Activity,
  Camera,
  CheckCircle2,
  Download,
  Film,
  Loader2,
  Sparkles,
  Subtitles,
  Volume2,
  Zap,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type { MixerLoudnessTarget, SceneSegment } from './types'
import {
  analyzeSceneRetentionPacing,
  type RetentionPacingAudit,
} from '@/lib/creator/retentionPacingEngine'
import {
  buildCaptionCuesFromSpokenSegments,
  exportCaptionCuesToAss,
  exportCaptionCuesToSrt,
  KINETIC_CAPTION_PRESETS,
  type KineticCaptionStyleId,
} from '@/lib/creator/kineticCaptionsEngine'
import { loadLocalBrandKit, saveLocalBrandKit } from '@/lib/creator/brandKit'
import { VIRTUAL_CAMERA_ANGLES } from '@/lib/creator/multiCamVirtualStudio'

export interface RetentionDirectorModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId?: string
  sceneId?: string
  segments: SceneSegment[]
  streamLanguage?: string
  onApplyPacingRecommendations?: (
    updates: Array<{
      segmentId: string
      punchInScale: number
      cameraAngle: string
      graphicCalloutText?: string
    }>
  ) => void
}

export function RetentionDirectorModal({
  open,
  onOpenChange,
  projectId,
  sceneId,
  segments,
  streamLanguage = 'en',
  onApplyPacingRecommendations,
}: RetentionDirectorModalProps) {
  const [activeTab, setActiveTab] = useState<'pacing' | 'captions' | 'mastering'>('pacing')
  const [audit, setAudit] = useState<RetentionPacingAudit>(() =>
    analyzeSceneRetentionPacing(segments)
  )
  const [runningAiAudit, setRunningAiAudit] = useState(false)

  // Captions state
  const initialKit = useMemo(() => loadLocalBrandKit(), [])
  const [captionStyle, setCaptionStyle] = useState<KineticCaptionStyleId>(
    initialKit.kineticCaptionStyle || 'documentary_clean'
  )
  const [previewAspect, setPreviewAspect] = useState<'16:9' | '9:16'>('16:9')

  // Mastering state
  const [loudnessTarget, setLoudnessTarget] = useState<MixerLoudnessTarget>(
    initialKit.loudnessTarget || 'web-14lufs'
  )
  const [autoDuckMusic, setAutoDuckMusic] = useState<boolean>(initialKit.autoDuckMusic ?? true)

  useEffect(() => {
    if (open) {
      setAudit(analyzeSceneRetentionPacing(segments))
    }
  }, [open, segments])

  const handleRunGeminiAudit = useCallback(async () => {
    setRunningAiAudit(true)
    try {
      const res = await fetch('/api/creator/retention-audit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          sceneId,
          segments,
          language: streamLanguage,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data?.audit) {
        throw new Error(data?.error || 'Retention audit failed')
      }
      setAudit(data.audit)
      toast.success('AI Retention Director updated callouts & B-roll cutaways')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'AI Retention audit failed')
    } finally {
      setRunningAiAudit(false)
    }
  }, [projectId, sceneId, segments, streamLanguage])

  const captionCues = useMemo(() => {
    let cursor = 0
    const spoken = segments.map((seg) => {
      const dur =
        typeof seg.actualVideoDuration === 'number' && seg.actualVideoDuration > 0
          ? seg.actualVideoDuration
          : seg.endTime > seg.startTime
            ? seg.endTime - seg.startTime
            : 8
      const startSec = cursor
      cursor += dur
      const text = (seg.dialogueLines ?? [])
        .map((l) => l.line?.trim())
        .filter(Boolean)
        .join(' ')
      return { text, startSec, endSec: cursor }
    })
    return buildCaptionCuesFromSpokenSegments(spoken, captionStyle)
  }, [segments, captionStyle])

  const downloadFile = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const handleSaveMasteringDefaults = () => {
    const kit = loadLocalBrandKit()
    saveLocalBrandKit({
      ...kit,
      kineticCaptionStyle: captionStyle,
      loudnessTarget,
      autoDuckMusic,
    })
    toast.success('Saved Caption & Broadcast Mastering defaults to your Show Brand Kit')
  }

  const activeCaptionPreset = KINETIC_CAPTION_PRESETS[captionStyle]
  const sampleCue = captionCues[0] || {
    text: activeCaptionPreset.uppercase
      ? 'ZERO RETAKES STUDIO QUALITY'
      : 'Zero retakes, studio broadcast quality.',
    emphasisWord: activeCaptionPreset.uppercase ? 'STUDIO' : 'broadcast',
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto border-slate-700 bg-slate-950 text-slate-100">
        <DialogHeader className="border-b border-slate-800 pb-2.5">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-white">
            <Activity className="h-5 w-5 text-amber-400" />
            Retention Director, Kinetic Captions &amp; Broadcast Mastering
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400">
            Automate visual pattern interrupts (zero-credit 112% FFmpeg punch-ins, 3-angle camera cuts, B-roll cutaways), word-timed kinetic captions, and `-14 / -16 LUFS` sidechain audio mastering.
          </DialogDescription>
        </DialogHeader>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-900 p-1 border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('pacing')}
            className={cn(
              'rounded-md py-1.5 text-xs font-medium flex items-center justify-center gap-1.5 transition',
              activeTab === 'pacing'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-500/40'
                : 'text-slate-400 hover:text-slate-200'
            )}
          >
            <Zap className="h-3.5 w-3.5" />
            Retention Pacing ({audit.retentionScore}/100)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('captions')}
            className={cn(
              'rounded-md py-1.5 text-xs font-medium flex items-center justify-center gap-1.5 transition',
              activeTab === 'captions'
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                : 'text-slate-400 hover:text-slate-200'
            )}
          >
            <Subtitles className="h-3.5 w-3.5" />
            Kinetic Captions ({captionCues.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('mastering')}
            className={cn(
              'rounded-md py-1.5 text-xs font-medium flex items-center justify-center gap-1.5 transition',
              activeTab === 'mastering'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40'
                : 'text-slate-400 hover:text-slate-200'
            )}
          >
            <Volume2 className="h-3.5 w-3.5" />
            Broadcast Mastering
          </button>
        </div>

        {/* TAB 1: Retention Pacing */}
        {activeTab === 'pacing' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-lg font-bold text-amber-300 tabular-nums">
                    {audit.retentionScore}/100
                  </span>
                  <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">
                    Longest static host stretch: {audit.longestStaticStretchSec}s
                  </span>
                  <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200">
                    {audit.patternInterruptCount} interrupts scheduled
                  </span>
                </div>
                <p className="text-xs text-slate-400">{audit.summary}</p>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={runningAiAudit}
                  onClick={() => void handleRunGeminiAudit()}
                  className="h-8 bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-xs"
                >
                  {runningAiAudit ? (
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="mr-1.5 h-3.5 w-3.5" />
                  )}
                  Enrich with AI Editor
                </Button>
                {onApplyPacingRecommendations && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      onApplyPacingRecommendations(
                        audit.actions.map((a) => ({
                          segmentId: a.segmentId,
                          punchInScale: a.recommendedPunchInScale,
                          cameraAngle: a.recommendedCameraAngle,
                          graphicCalloutText: a.graphicCalloutText,
                        }))
                      )
                      toast.success('Applied zero-credit punch-ins & multi-cam angle plan to scene!')
                    }}
                    className="h-8 border-emerald-500/40 bg-emerald-500/10 text-emerald-200 text-xs"
                  >
                    <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                    Apply Plan
                  </Button>
                )}
              </div>
            </div>

            <div className="max-h-[340px] overflow-y-auto space-y-2 pr-1">
              {audit.actions.map((act) => {
                const cam = VIRTUAL_CAMERA_ANGLES[act.recommendedCameraAngle]
                return (
                  <div
                    key={act.segmentId}
                    className={cn(
                      'rounded-lg border p-2.5 text-xs space-y-1',
                      act.interruptType === 'none'
                        ? 'border-slate-800 bg-slate-900/40'
                        : 'border-amber-500/35 bg-amber-950/15'
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-white">Shot #{act.shotNumber}</span>
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          {act.startSec}s–{act.endSec}s ({act.durationSec}s)
                        </span>
                        {act.isTalkingHead ? (
                          <span className="rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] text-cyan-200">
                            Host / Dialogue
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 text-[10px] text-emerald-200">
                            Visual B-Roll
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {act.recommendedPunchInScale > 1.01 && (
                          <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                            FFmpeg {Math.round(act.recommendedPunchInScale * 100)}% Punch-In (0 cr)
                          </span>
                        )}
                        {act.isTalkingHead && cam && (
                          <span className="inline-flex items-center gap-1 rounded border border-indigo-400/40 bg-indigo-500/15 px-1.5 py-0.5 text-[10px] text-indigo-200">
                            <Camera className="h-2.5 w-2.5" />
                            {cam.shortLabel}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-300">{act.reason}</p>
                    {act.graphicCalloutText && (
                      <div className="text-[11px] text-cyan-300">
                        <strong>Motion Callout:</strong> &ldquo;{act.graphicCalloutText}&rdquo;
                      </div>
                    )}
                    {act.brollSuggestion && (
                      <div className="flex items-center gap-1 text-[11px] text-amber-200">
                        <Film className="h-3 w-3 shrink-0" />
                        <span>{act.brollSuggestion}</span>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* TAB 2: Viral Kinetic Captions */}
        {activeTab === 'captions' && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
            <div className="md:col-span-6 space-y-2">
              {Object.values(KINETIC_CAPTION_PRESETS).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => setCaptionStyle(preset.id)}
                  className={cn(
                    'w-full rounded-lg border p-2.5 text-left transition',
                    captionStyle === preset.id
                      ? 'border-cyan-400 bg-cyan-500/15 text-white'
                      : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                  )}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold">{preset.label}</span>
                    <span className="text-[10px] text-slate-400">{preset.wordsPerCue} words/burst</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-0.5">{preset.description}</p>
                </button>
              ))}
            </div>

            <div className="md:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Live Safe-Zone Preview
                </span>
                <div className="inline-flex rounded-md border border-slate-700 bg-slate-900 p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setPreviewAspect('16:9')}
                    className={cn(
                      'rounded px-2 py-0.5',
                      previewAspect === '16:9' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400'
                    )}
                  >
                    16:9 YouTube
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewAspect('9:16')}
                    className={cn(
                      'rounded px-2 py-0.5',
                      previewAspect === '9:16' ? 'bg-cyan-500 text-slate-950 font-semibold' : 'text-slate-400'
                    )}
                  >
                    9:16 Shorts/TikTok
                  </button>
                </div>
              </div>

              <div className="flex justify-center">
                <div
                  className={cn(
                    'relative overflow-hidden rounded-xl border border-slate-700 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950',
                    previewAspect === '9:16' ? 'w-48 aspect-[9/16]' : 'w-full aspect-video'
                  )}
                >
                  {/* Safe-zone indicator */}
                  <div
                    className="absolute inset-x-0 bottom-0 border-t border-dashed border-rose-500/40 bg-rose-950/20 text-[9px] text-rose-300/80 text-center py-1"
                    style={{ height: previewAspect === '9:16' ? '22%' : '10%' }}
                  >
                    Platform UI Danger Zone (kept clear)
                  </div>
                  <div
                    className="absolute inset-x-3 text-center"
                    style={{
                      top: `${previewAspect === '9:16' ? activeCaptionPreset.yPercent9x16 : activeCaptionPreset.yPercent16x9}%`,
                      transform: 'translateY(-50%)',
                    }}
                  >
                    <span
                      className="inline-block rounded px-2.5 py-1 shadow-lg"
                      style={{
                        backgroundColor:
                          activeCaptionPreset.backgroundOpacity && activeCaptionPreset.backgroundColor
                            ? activeCaptionPreset.backgroundColor
                            : 'transparent',
                        color: activeCaptionPreset.primaryColor,
                        fontWeight: activeCaptionPreset.fontWeight,
                        fontSize: previewAspect === '9:16' ? '12px' : '15px',
                      }}
                    >
                      {sampleCue.text}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={captionCues.length === 0}
                  onClick={() =>
                    downloadFile(
                      exportCaptionCuesToSrt(captionCues),
                      `scene-${sceneId || 'captions'}-${streamLanguage}.srt`,
                      'text/plain;charset=utf-8'
                    )
                  }
                  className="h-8 border-slate-700 text-xs"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Export .SRT
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={captionCues.length === 0}
                  onClick={() =>
                    downloadFile(
                      exportCaptionCuesToAss(captionCues, captionStyle, previewAspect),
                      `scene-${sceneId || 'captions'}-${captionStyle}.ass`,
                      'text/plain;charset=utf-8'
                    )
                  }
                  className="h-8 border-cyan-500/40 bg-cyan-500/10 text-cyan-200 text-xs"
                >
                  <Download className="mr-1.5 h-3.5 w-3.5" />
                  Export Kinetic .ASS
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveMasteringDefaults}
                  className="h-8 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs"
                >
                  Save as Show Default
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: Broadcast Audio Mastering */}
        {activeTab === 'mastering' && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  id: 'web-14lufs' as const,
                  title: '-14 LUFS · YouTube & Streaming',
                  desc: 'EBU R128 web loudness standard (YouTube, TikTok, Reels, Spotify video).',
                },
                {
                  id: 'podcast-16lufs' as const,
                  title: '-16 LUFS · Apple / Spotify Podcast',
                  desc: 'Warm stereo podcast loudness standard with generous vocal headroom.',
                },
                {
                  id: 'broadcast-24lkfs' as const,
                  title: '-24 LKFS · Cinema & TV Broadcast',
                  desc: 'ITU-R BS.1770 broadcast television & festival cinema dynamic range.',
                },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLoudnessTarget(opt.id)}
                  className={cn(
                    'rounded-xl border p-3 text-left transition',
                    loudnessTarget === opt.id
                      ? 'border-emerald-400 bg-emerald-500/15 text-white'
                      : 'border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700'
                  )}
                >
                  <div className="text-xs font-semibold">{opt.title}</div>
                  <p className="text-[11px] text-slate-400 mt-1">{opt.desc}</p>
                </button>
              ))}
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-emerald-200">
                  Real-Time Sidechain Music Ducking (FFmpeg `sidechaincompress`)
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Automatically ducks background music smoothly underneath spoken voice and swells back during natural pauses on Cloud Run FFmpeg renders.
                </p>
              </div>
              <input
                type="checkbox"
                checked={autoDuckMusic}
                onChange={(e) => setAutoDuckMusic(e.target.checked)}
                className="h-4 w-4 accent-emerald-400"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="button"
                size="sm"
                onClick={handleSaveMasteringDefaults}
                className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs"
              >
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                Save Broadcast Mastering Preset
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
