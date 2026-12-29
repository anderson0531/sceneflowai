'use client'

import React, { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mic,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/Button'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import type {
  HostEnrollmentReadiness,
  HostGroomingPrepItem,
} from '@/lib/continuity/hostEnrollmentService'

export interface HostEnrollmentQrModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  characterId?: string
  characterName?: string
  locale?: string
}

interface HostEnrollmentQrResponse {
  success: boolean
  token: string
  sessionId: string
  shareUrl: string
  qrPayloadUrl: string
  characterId: string
  characterName: string
  locale: string
  readiness: HostEnrollmentReadiness
  prepChecklist: HostGroomingPrepItem[]
  ambientNoiseMaxDbfs: number
  consentScript: { languageCode: string; script: string }
  calibrationScript: { languageCode: string; script: string; coachingTip: string }
  slots: Array<{
    slotId: string
    slotType: string
    name: string
    description: string
    referenceImageUrl?: string | null
    hasVoiceProfile?: boolean
  }>
  error?: string
}

/**
 * Phase 2B — QR "Groom Once" Mobile Enrollment Dialog:
 * Generates an ephemeral mobile QR handoff session for capturing Front (0°), Left (-45°),
 * Right (+45°) host headshots plus spoken Chirp 3 consent & warm podcast calibration WAV.
 */
export function HostEnrollmentQrModal({
  open,
  onOpenChange,
  projectId,
  characterId,
  characterName,
  locale = 'en',
}: HostEnrollmentQrModalProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sessionData, setSessionData] = useState<HostEnrollmentQrResponse | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [checkedPrep, setCheckedPrep] = useState<Record<string, boolean>>({
    groomingConfirmed: false,
    lightingConfirmed: false,
    quietRoomConfirmed: false,
  })

  const fetchEnrollmentSession = useCallback(async () => {
    if (!projectId) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch('/api/creator/host-enrollment/qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          characterId: characterId || undefined,
          characterName: characterName || undefined,
          locale,
        }),
      })
      const data = (await res.json()) as HostEnrollmentQrResponse
      if (!res.ok || !data.success) {
        throw new Error(data.error || `Failed to generate QR enrollment link (${res.status})`)
      }
      setSessionData(data)
      const dataUrl = await QRCode.toDataURL(data.qrPayloadUrl || data.shareUrl, {
        width: 240,
        margin: 2,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      })
      setQrDataUrl(dataUrl)
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to start QR host enrollment'
      setError(message)
    } finally {
      setLoading(false)
    }
  }, [projectId, characterId, characterName, locale])

  useEffect(() => {
    if (open) {
      void fetchEnrollmentSession()
    }
  }, [open, fetchEnrollmentSession])

  const handleCopyUrl = useCallback(async () => {
    const target = sessionData?.qrPayloadUrl || sessionData?.shareUrl
    if (!target) return
    try {
      await navigator.clipboard.writeText(target)
      setCopied(true)
      toast.success('Mobile host enrollment link copied')
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error('Could not copy link to clipboard')
    }
  }, [sessionData])

  const allPrepChecked =
    checkedPrep.groomingConfirmed &&
    checkedPrep.lightingConfirmed &&
    checkedPrep.quietRoomConfirmed

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto border-slate-700/80 bg-slate-950 text-slate-100 p-5">
        <DialogHeader className="pb-3 border-b border-slate-800/80">
          <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-semibold text-white">
            <QrCode className="h-5 w-5 text-cyan-400" />
            QR &ldquo;Groom Once&rdquo; Host Enrollment
            {sessionData?.characterName && (
              <span className="rounded-full border border-cyan-500/40 bg-cyan-500/15 px-2.5 py-0.5 text-[11px] font-medium text-cyan-200">
                {sessionData.characterName}
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400 mt-1">
            Groom once, film an entire season. Scan with your phone to capture Front (0°), Left (-45°), and Right (+45°) host plates plus warm voice calibration—powering Multi-Cam Studio today and native Vertex Avatar conditioning tomorrow.
          </DialogDescription>
        </DialogHeader>

        {loading && !sessionData ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-300">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
            <p className="text-xs">Creating secure mobile QR enrollment session…</p>
          </div>
        ) : error ? (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-4 text-xs text-rose-200 space-y-3">
            <p>{error}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void fetchEnrollmentSession()}
              className="border-rose-400/50 text-rose-100 hover:bg-rose-500/20"
            >
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        ) : sessionData ? (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-5 pt-2">
            {/* LEFT: QR Code + Readiness */}
            <div className="md:col-span-5 space-y-4">
              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col items-center text-center gap-3">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
                  <Smartphone className="h-3.5 w-3.5" />
                  Scan with Phone Camera
                </div>

                {qrDataUrl ? (
                  <div
                    className={cn(
                      'rounded-xl bg-white p-2.5 shadow-lg transition-opacity',
                      allPrepChecked ? 'opacity-100' : 'opacity-90'
                    )}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="Host Enrollment QR Code"
                      className="h-44 w-44 object-contain"
                    />
                  </div>
                ) : (
                  <div className="h-44 w-44 rounded-xl bg-slate-800 animate-pulse" />
                )}

                <div className="flex flex-wrap items-center justify-center gap-2 w-full">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleCopyUrl()}
                    className="h-8 text-xs border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  >
                    {copied ? (
                      <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="mr-1.5 h-3.5 w-3.5" />
                    )}
                    {copied ? 'Copied' : 'Copy Link'}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => window.open(sessionData.qrPayloadUrl || sessionData.shareUrl, '_blank', 'noopener,noreferrer')}
                    className="h-8 text-xs border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                  >
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                    Open Portal
                  </Button>
                </div>
              </div>

              {/* Host Enrollment Readiness Meter */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    Host Bundle Readiness
                  </span>
                  <span className="font-semibold text-cyan-300">
                    {sessionData.readiness.scorePct}%
                  </span>
                </div>
                <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-emerald-400 transition-all"
                    style={{ width: `${Math.max(4, sessionData.readiness.scorePct)}%` }}
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] border',
                      sessionData.readiness.isReadyForMultiCam
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-slate-800/80 text-slate-400'
                    )}
                  >
                    3-Angle Multi-Cam
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] border',
                      sessionData.readiness.isReadyForVoiceClone
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-slate-800/80 text-slate-400'
                    )}
                  >
                    Voice Clone
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] border',
                      sessionData.readiness.isReadyForNativeAvatar
                        ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                        : 'border-slate-700 bg-slate-800/80 text-slate-400'
                    )}
                  >
                    Avatar EAP Ready
                  </span>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => void fetchEnrollmentSession()}
                  disabled={loading}
                  className="w-full h-7 text-[11px] text-slate-300 hover:text-white hover:bg-slate-800"
                >
                  <RefreshCw className={cn('mr-1.5 h-3 w-3', loading && 'animate-spin')} />
                  Refresh Enrollment Status
                </Button>
              </div>
            </div>

            {/* RIGHT: Camera-Ready Prep Checklist + 4 Capture Slots + Voice Scripts */}
            <div className="md:col-span-7 space-y-4">
              {/* Step 1: Mandatory Groom-Once Prep */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Step 1 · Camera-Ready &ldquo;Groom Once&rdquo; Prep Checklist
                  </h4>
                  <span className="text-[10px] text-slate-400">
                    Noise ceiling ≤ {sessionData.ambientNoiseMaxDbfs} dBFS
                  </span>
                </div>
                <div className="space-y-2">
                  {sessionData.prepChecklist.map((item) => {
                    const isChecked = Boolean(checkedPrep[item.id])
                    return (
                      <label
                        key={item.id}
                        className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-900/70 p-2.5 cursor-pointer hover:border-slate-700"
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) =>
                            setCheckedPrep((prev) => ({ ...prev, [item.id]: e.target.checked }))
                          }
                          className="mt-0.5 h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-cyan-500 focus:ring-cyan-500"
                        />
                        <div className="space-y-0.5 text-[11px]">
                          <p className="font-medium text-slate-100">{item.title}</p>
                          <p className="text-slate-400 leading-relaxed">{item.guidance}</p>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* Step 2: 4 Guided Mobile Captures */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-cyan-400" />
                  Step 2 · 3-Angle Visual + Voice Capture Slots
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {sessionData.slots.map((slot) => {
                    const done =
                      slot.slotType === 'character_voice'
                        ? Boolean(slot.hasVoiceProfile)
                        : Boolean(slot.referenceImageUrl)
                    return (
                      <div
                        key={slot.slotId}
                        className={cn(
                          'rounded-lg border p-2.5 text-[11px] flex items-start gap-2',
                          done
                            ? 'border-emerald-500/40 bg-emerald-500/10'
                            : 'border-slate-800 bg-slate-950/60'
                        )}
                      >
                        {done ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                        ) : slot.slotType === 'character_voice' ? (
                          <Mic className="h-4 w-4 text-indigo-400 shrink-0 mt-0.5" />
                        ) : (
                          <Camera className="h-4 w-4 text-cyan-400 shrink-0 mt-0.5" />
                        )}
                        <div>
                          <p className="font-medium text-slate-100">{slot.name}</p>
                          <p className="text-[10px] text-slate-400 mt-0.5 line-clamp-2">
                            {slot.description}
                          </p>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Step 3: Warm Calibration Script Preview */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2 text-[11px]">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Mic className="h-3.5 w-3.5 text-indigo-400" />
                  Step 3 · Warm Podcast Voice Calibration Script ({sessionData.calibrationScript.languageCode})
                </h4>
                <blockquote className="rounded-lg border-l-2 border-cyan-500 bg-slate-950/70 px-3 py-2 text-slate-200 italic leading-relaxed">
                  &ldquo;{sessionData.calibrationScript.script}&rdquo;
                </blockquote>
                <p className="text-[10px] text-slate-400">
                  Tip: {sessionData.calibrationScript.coachingTip}
                </p>
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
