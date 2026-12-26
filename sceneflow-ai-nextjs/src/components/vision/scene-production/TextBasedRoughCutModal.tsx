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
  CheckCircle2,
  Loader2,
  RotateCcw,
  Scissors,
  Sparkles,
  Wand2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import {
  applyBroadcastPolish,
  computeKeepRanges,
  computeRoughCutStats,
  DEFAULT_BROADCAST_POLISH_OPTIONS,
  spliceAudioBufferToCleanWavBlob,
  type RoughCutToken,
} from '@/lib/creator/roughCutEngine'

export interface TextBasedRoughCutModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  audioUrl: string
  projectId?: string
  language?: string
  onApplyPolishedAudio: (result: {
    audioUrl: string
    durationSec: number
    cleanedTranscript: string
    savedSec: number
  }) => void
}

export function TextBasedRoughCutModal({
  open,
  onOpenChange,
  audioUrl,
  projectId,
  language = 'en',
  onApplyPolishedAudio,
}: TextBasedRoughCutModalProps) {
  const [tokens, setTokens] = useState<RoughCutToken[]>([])
  const [transcribing, setTranscribing] = useState(false)
  const [rendering, setRendering] = useState(false)
  const [minSilenceSec, setMinSilenceSec] = useState<number>(
    DEFAULT_BROADCAST_POLISH_OPTIONS.minSilenceSec
  )
  const [removeFillers, setRemoveFillers] = useState(true)
  const [removeSilences, setRemoveSilences] = useState(true)
  const [removeRetakes, setRemoveRetakes] = useState(true)
  const [polishedPreviewUrl, setPolishedPreviewUrl] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const runTranscribe = useCallback(async () => {
    if (!audioUrl) return
    setTranscribing(true)
    setErrorMsg(null)
    try {
      const res = await fetch('/api/creator/rough-cut/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          audioUrl,
          language,
          minSilenceSec,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !Array.isArray(data?.tokens)) {
        throw new Error(data?.error || 'Audio transcription failed')
      }
      setTokens(data.tokens)
      if (data.tokens.length === 0) {
        setErrorMsg('No speech detected in this audio track.')
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Transcription failed'
      setErrorMsg(msg)
      toast.error(msg)
    } finally {
      setTranscribing(false)
    }
  }, [audioUrl, projectId, language, minSilenceSec])

  useEffect(() => {
    if (open && audioUrl && tokens.length === 0 && !transcribing) {
      void runTranscribe()
    }
  }, [open, audioUrl, tokens.length, transcribing, runTranscribe])

  useEffect(() => {
    if (!open && polishedPreviewUrl) {
      URL.revokeObjectURL(polishedPreviewUrl)
      setPolishedPreviewUrl(null)
    }
  }, [open, polishedPreviewUrl])

  const stats = useMemo(() => computeRoughCutStats(tokens), [tokens])

  const handleBroadcastPolish = () => {
    const next = applyBroadcastPolish(tokens, {
      removeFillers,
      removeSilences,
      removeRetakes,
      minSilenceSec,
    })
    setTokens(next)
    const nextStats = computeRoughCutStats(next)
    toast.success(
      nextStats.savedSec > 0
        ? `Marked ${nextStats.removedCount} cuts — saving ${nextStats.savedSec}s!`
        : 'Audio is already tight and clean!'
    )
  }

  const toggleToken = (id: string) => {
    setTokens((prev) => prev.map((t) => (t.id === id ? { ...t, removed: !t.removed } : t)))
  }

  const handleReset = () => {
    setTokens((prev) => prev.map((t) => ({ ...t, removed: false })))
  }

  const handleSpliceAndApply = async () => {
    const keepRanges = computeKeepRanges(tokens, 0.03)
    if (keepRanges.length === 0) {
      toast.error('At least one spoken word must remain kept')
      return
    }
    setRendering(true)
    try {
      const resp = await fetch(audioUrl)
      if (!resp.ok) throw new Error('Could not fetch audio for lossless splicing')
      const arrBuf = await resp.arrayBuffer()
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      const ctx = new AudioCtx()
      let spliced: { blob: Blob; durationSec: number }
      try {
        const decoded = await ctx.decodeAudioData(arrBuf.slice(0))
        spliced = spliceAudioBufferToCleanWavBlob(decoded, keepRanges, 12)
      } finally {
        await ctx.close().catch(() => {})
      }

      if (polishedPreviewUrl) URL.revokeObjectURL(polishedPreviewUrl)
      setPolishedPreviewUrl(URL.createObjectURL(spliced.blob))

      const file = new File([spliced.blob], `rough-cut-polished-${Date.now()}.wav`, {
        type: 'audio/wav',
      })
      const fd = new FormData()
      fd.append('file', file)
      fd.append('projectId', projectId || 'default')
      const upRes = await fetch('/api/upload/audio', { method: 'POST', body: fd })
      const upData = await upRes.json().catch(() => ({}))
      const uploadedUrl = upData?.url || upData?.audioUrl
      if (!upRes.ok || !uploadedUrl) {
        throw new Error(upData?.error || 'Failed to upload polished audio')
      }

      const cleanedTranscript = tokens
        .filter((t) => !t.removed && t.kind !== 'silence')
        .map((t) => t.text)
        .join(' ')

      onApplyPolishedAudio({
        audioUrl: uploadedUrl,
        durationSec: spliced.durationSec,
        cleanedTranscript,
        savedSec: stats.savedSec,
      })
      toast.success(
        `Broadcast-polished 48 kHz WAV applied (${spliced.durationSec}s · cut ${stats.savedSec}s)`
      )
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to splice polished audio')
    } finally {
      setRendering(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[88vh] overflow-y-auto border-slate-700 bg-slate-950 text-slate-100">
        <DialogHeader className="border-b border-slate-800 pb-2.5">
          <DialogTitle className="flex items-center gap-2 text-base font-semibold text-white">
            <Scissors className="h-4 w-4 text-emerald-400" />
            Text-Based Rough-Cut Editor (Broadcast Polish)
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400">
            Click words to cut or keep, or run 1-Click Broadcast Polish to strip dead pauses, filler words (&ldquo;um/uh&rdquo;), and repeated false starts with 12ms lossless crossfades.
          </DialogDescription>
        </DialogHeader>

        {/* Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={removeSilences}
                onChange={(e) => setRemoveSilences(e.target.checked)}
              />
              Silences (&ge;{minSilenceSec}s)
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={removeFillers}
                onChange={(e) => setRemoveFillers(e.target.checked)}
              />
              Fillers ({stats.fillerCount})
            </label>
            <label className="inline-flex items-center gap-1.5 text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={removeRetakes}
                onChange={(e) => setRemoveRetakes(e.target.checked)}
              />
              False-Start Retakes ({stats.retakeCount})
            </label>
            <select
              value={minSilenceSec}
              onChange={(e) => setMinSilenceSec(Number(e.target.value))}
              className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-[11px] text-slate-200"
            >
              <option value={0.35}>Tight (0.35s)</option>
              <option value={0.45}>Broadcast (0.45s)</option>
              <option value={0.7}>Natural (0.70s)</option>
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              disabled={transcribing || tokens.length === 0}
              onClick={handleBroadcastPolish}
              className="h-7 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-[11px]"
            >
              <Wand2 className="mr-1 h-3.5 w-3.5" />
              1-Click Broadcast Polish
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={tokens.length === 0}
              onClick={handleReset}
              className="h-7 border-slate-700 text-[11px] text-slate-300"
            >
              <RotateCcw className="mr-1 h-3 w-3" />
              Restore All
            </Button>
          </div>
        </div>

        {/* Transcript Canvas */}
        <div className="min-h-[180px] max-h-[300px] overflow-y-auto rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
          {transcribing ? (
            <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-400">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-400" />
              <p className="text-xs">Transcribing audio &amp; detecting fillers, silences, and false starts…</p>
            </div>
          ) : errorMsg ? (
            <div className="py-8 text-center space-y-2">
              <p className="text-xs text-rose-300">{errorMsg}</p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void runTranscribe()}
                className="h-7 text-xs"
              >
                Retry Transcription
              </Button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-1.5 leading-relaxed">
              {tokens.map((tok) => (
                <button
                  key={tok.id}
                  type="button"
                  onClick={() => toggleToken(tok.id)}
                  title={`${tok.startSec.toFixed(2)}s–${tok.endSec.toFixed(2)}s · ${tok.kind} (click to ${tok.removed ? 'restore' : 'cut'})`}
                  className={cn(
                    'rounded px-1.5 py-0.5 text-xs transition border',
                    tok.removed
                      ? 'border-rose-500/30 bg-rose-950/40 text-slate-500 line-through opacity-70'
                      : tok.kind === 'filler'
                        ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                        : tok.kind === 'silence'
                          ? 'border-slate-700 bg-slate-800/80 text-slate-400 text-[10px]'
                          : tok.kind === 'retake'
                            ? 'border-purple-500/40 bg-purple-500/15 text-purple-200'
                            : 'border-transparent bg-slate-800/50 text-slate-100 hover:border-slate-600'
                  )}
                >
                  {tok.text}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Legend & Savings Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-3 text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" /> Filler
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-purple-400" /> False-Start Retake
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-slate-500" /> Dead Silence
            </span>
          </div>
          <div className="font-medium text-emerald-300 tabular-nums">
            {stats.originalDurationSec}s &rarr; {stats.cleanedDurationSec}s{' '}
            {stats.savedSec > 0 ? `(saved ${stats.savedSec}s)` : ''}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="border-slate-700 text-slate-300"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={rendering || transcribing || tokens.length === 0}
            onClick={() => void handleSpliceAndApply()}
            className="bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-semibold"
          >
            {rendering ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                Splicing 48 kHz WAV…
              </>
            ) : (
              <>
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
                Apply Broadcast-Polished Audio
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
