'use client'

import React, { useCallback, useEffect, useState } from 'react'
import QRCode from 'qrcode'
import {
  AlertTriangle,
  AtSign,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  Mic,
  QrCode,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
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
  AvatarBiometricStatus,
  HostEnrollmentReadiness,
  HostGroomingPrepItem,
} from '@/lib/continuity/hostEnrollmentService'
import { normalizeAvatarHandle } from '@/lib/avatar/avatarHandlePolicy'

export interface HostEnrollmentQrModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  projectId: string
  characterId?: string
  characterName?: string
  initialHandle?: string | null
  locale?: string
  onVerifiedOrDeleted?: () => void
}

interface HostEnrollmentQrResponse {
  success: boolean
  token: string
  sessionId: string
  shareUrl: string
  qrPayloadUrl: string
  characterId: string
  characterName: string
  avatarHandle?: string | null
  libraryAssetId?: string | null
  voiceConsentId?: string | null
  verificationCode?: string | null
  biometricStatus?: AvatarBiometricStatus
  livenessConsentScript?: {
    languageCode: string
    verificationCode: string
    chirp3ConsentLine: string
    livenessLine: string
    fullScript: string
  }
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
 * QR-Mandatory Verified @handle Biometric Enrollment & Management Modal.
 *
 * Enforces high-resolution mobile camera capture (>=720p) for 3 face angles + neutral
 * full-body wardrobe + spoken liveness/consent audio, runs fail-closed minor & public-figure
 * verification, and provides permanent on-demand biometric erasure.
 */
export function HostEnrollmentQrModal({
  open,
  onOpenChange,
  projectId,
  characterId,
  characterName,
  initialHandle,
  locale = 'en',
  onVerifiedOrDeleted,
}: HostEnrollmentQrModalProps) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sessionData, setSessionData] = useState<HostEnrollmentQrResponse | null>(null)
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [handleInput, setHandleInput] = useState<string>(initialHandle || '@me')
  const [attestedAdult18Plus, setAttestedAdult18Plus] = useState(false)
  const [attestedAuthorizedLikeness, setAttestedAuthorizedLikeness] = useState(false)
  const [verifying, setVerifying] = useState(false)
  const [verifyFeedback, setVerifyFeedback] = useState<{
    ok: boolean
    message: string
  } | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [deletingBiometrics, setDeletingBiometrics] = useState(false)
  const [checkedPrep, setCheckedPrep] = useState<Record<string, boolean>>({
    groomingConfirmed: false,
    lightingConfirmed: false,
    quietRoomConfirmed: false,
  })

  useEffect(() => {
    if (initialHandle) {
      setHandleInput(initialHandle)
    }
  }, [initialHandle])

  const fetchEnrollmentSession = useCallback(
    async (explicitHandle?: string) => {
      if (!projectId) return
      setLoading(true)
      setError(null)
      try {
        const targetHandle = explicitHandle ?? handleInput
        const res = await fetch('/api/creator/host-enrollment/qr', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            projectId,
            characterId: characterId || undefined,
            characterName: characterName || undefined,
            avatarHandle: targetHandle || undefined,
            locale,
          }),
        })
        const data = (await res.json()) as HostEnrollmentQrResponse
        if (!res.ok || !data.success) {
          throw new Error(data.error || `Failed to generate QR enrollment link (${res.status})`)
        }
        setSessionData(data)
        if (data.avatarHandle) {
          setHandleInput(data.avatarHandle)
        }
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
    },
    [projectId, characterId, characterName, handleInput, locale]
  )

  useEffect(() => {
    if (open) {
      setVerifyFeedback(null)
      setConfirmDeleteOpen(false)
      void fetchEnrollmentSession(initialHandle || undefined)
    }
  }, [open, initialHandle]) // eslint-disable-line react-hooks/exhaustive-deps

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

  const handleRunBiometricVerification = useCallback(async () => {
    if (!sessionData) return
    if (!attestedAdult18Plus || !attestedAuthorizedLikeness) {
      toast.error('Please confirm 18+ age and authorized likeness consent first.')
      return
    }
    const normalized = normalizeAvatarHandle(handleInput) || sessionData.avatarHandle || '@me'
    setVerifying(true)
    setVerifyFeedback(null)
    try {
      const res = await fetch('/api/continuity/avatar-handles/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId,
          characterId: sessionData.characterId,
          characterName: sessionData.characterName,
          avatarHandle: normalized,
          voiceConsentId: sessionData.voiceConsentId || undefined,
          verificationCode: sessionData.verificationCode || undefined,
          consentPhrase: sessionData.livenessConsentScript?.fullScript || undefined,
          attestedAdult18Plus,
          attestedAuthorizedLikeness,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.verified) {
        const msg = data.error || 'Biometric verification failed. Check captured angles and consent audio.'
        setVerifyFeedback({ ok: false, message: msg })
        toast.error(msg)
        return
      }
      setVerifyFeedback({
        ok: true,
        message: `${data.avatarHandle || normalized} is now Verified in your shared Continuity Library.`,
      })
      toast.success(`Verified ${data.avatarHandle || normalized} avatar activated!`)
      await fetchEnrollmentSession(data.avatarHandle || normalized)
      onVerifiedOrDeleted?.()
      window.dispatchEvent(new CustomEvent('project-updated'))
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to verify biometrics'
      setVerifyFeedback({ ok: false, message: msg })
      toast.error(msg)
    } finally {
      setVerifying(false)
    }
  }, [
    sessionData,
    attestedAdult18Plus,
    attestedAuthorizedLikeness,
    handleInput,
    projectId,
    fetchEnrollmentSession,
    onVerifiedOrDeleted,
  ])

  const handlePermanentDeleteBiometrics = useCallback(async () => {
    if (!sessionData) return
    setDeletingBiometrics(true)
    try {
      const assetPath = encodeURIComponent(sessionData.libraryAssetId || 'project-char')
      const qs = new URLSearchParams()
      qs.set('projectId', projectId)
      qs.set('characterId', sessionData.characterId)
      const res = await fetch(`/api/continuity/avatar-handles/${assetPath}?${qs.toString()}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to delete biometric data')
      }
      toast.success(
        `Permanently deleted ${data.deletedBlobUrls?.length ?? 0} biometric file(s) and revoked voice bindings.`
      )
      setConfirmDeleteOpen(false)
      onVerifiedOrDeleted?.()
      window.dispatchEvent(new CustomEvent('project-updated'))
      onOpenChange(false)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Biometric deletion failed')
    } finally {
      setDeletingBiometrics(false)
    }
  }, [sessionData, projectId, onVerifiedOrDeleted, onOpenChange])

  const allPrepChecked =
    checkedPrep.groomingConfirmed &&
    checkedPrep.lightingConfirmed &&
    checkedPrep.quietRoomConfirmed

  const isVerified = Boolean(sessionData?.readiness?.isVerifiedHandle)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto border-slate-700/80 bg-slate-950 text-slate-100 p-5">
        <DialogHeader className="pb-3 border-b border-slate-800/80">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-base sm:text-lg font-semibold text-white">
            <QrCode className="h-5 w-5 text-cyan-400" />
            QR Verified Avatar Enrollment
            {sessionData?.avatarHandle && (
              <span
                className={cn(
                  'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold',
                  isVerified
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                )}
              >
                {sessionData.avatarHandle} {isVerified ? '✓ Verified' : ''}
              </span>
            )}
            {sessionData?.characterName && (
              <span className="text-xs font-normal text-slate-400">
                ({sessionData.characterName})
              </span>
            )}
          </DialogTitle>
          <DialogDescription className="text-xs text-slate-400 mt-1">
            Mobile QR capture is required to guarantee ≥720p likeness sharpness across 3 facial angles + neutral full-body wardrobe + spoken liveness consent. Stored in your shared Continuity Library for cross-project reuse.
          </DialogDescription>
        </DialogHeader>

        {loading && !sessionData ? (
          <div className="flex flex-col items-center justify-center py-12 gap-3 text-slate-300">
            <Loader2 className="h-7 w-7 animate-spin text-cyan-400" />
            <p className="text-xs">Creating secure mobile QR biometric enrollment session…</p>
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
            {/* LEFT: @handle Assignment + QR Code + Readiness + Permanent Erasure */}
            <div className="md:col-span-5 space-y-4">
              {/* Reusable @handle Picker */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-2">
                <label className="text-[11px] font-semibold text-slate-200 flex items-center gap-1.5">
                  <AtSign className="h-3.5 w-3.5 text-cyan-400" />
                  Continuity Library Handle
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={handleInput}
                    onChange={(e) => setHandleInput(e.target.value)}
                    placeholder="@me or @cohost"
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-white focus:border-cyan-500 focus:outline-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void fetchEnrollmentSession(handleInput)}
                    disabled={loading}
                    className="h-8 text-[11px] border-slate-700 bg-slate-900 text-slate-200 hover:bg-slate-800"
                  >
                    Apply
                  </Button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['@me', '@cohost', '@host'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => {
                        setHandleInput(preset)
                        void fetchEnrollmentSession(preset)
                      }}
                      className={cn(
                        'rounded-full border px-2 py-0.5 text-[10px] font-mono transition-colors',
                        handleInput === preset
                          ? 'border-cyan-500/50 bg-cyan-500/20 text-cyan-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400 hover:text-white'
                      )}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-4 flex flex-col items-center text-center gap-3">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-cyan-300">
                  <Smartphone className="h-3.5 w-3.5" />
                  Scan with Mobile Camera (Required ≥720p)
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
                    onClick={() =>
                      window.open(
                        sessionData.qrPayloadUrl || sessionData.shareUrl,
                        '_blank',
                        'noopener,noreferrer'
                      )
                    }
                    className="h-8 text-xs border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20"
                  >
                    <ExternalLink className="mr-1.5 h-3.5 w-3.5" />
                    Open Portal
                  </Button>
                </div>
              </div>

              {/* Readiness & Verification Status */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-200 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-400" />
                    Avatar Bundle Readiness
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
                    3 Face Angles
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] border',
                      sessionData.readiness.hasFullBodyWardrobe
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-slate-800/80 text-slate-400'
                    )}
                  >
                    Full-Body Wardrobe
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] border',
                      sessionData.readiness.isReadyForVoiceClone
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-slate-700 bg-slate-800/80 text-slate-400'
                    )}
                  >
                    Voice & Consent
                  </span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[10px] border',
                      isVerified
                        ? 'border-emerald-500/40 bg-emerald-500/20 text-emerald-200 font-semibold'
                        : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                    )}
                  >
                    {isVerified ? 'Verified @handle' : 'Unverified'}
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

              {/* On-Demand Permanent Biometric Deletion (GDPR / BIPA Compliance) */}
              <div className="rounded-xl border border-rose-500/25 bg-rose-950/15 p-3 space-y-2">
                {!confirmDeleteOpen ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(true)}
                    className="w-full inline-flex items-center justify-center gap-1.5 text-[11px] font-medium text-rose-300 hover:text-rose-200 transition-colors"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Permanently Delete Stored Face & Voice Biometrics
                  </button>
                ) : (
                  <div className="space-y-2 text-[11px] text-rose-200">
                    <p className="font-medium flex items-center gap-1.5">
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                      Irreversible Biometric Erasure
                    </p>
                    <p className="text-[10px] text-rose-200/80 leading-relaxed">
                      Permanently deletes all face angles, wardrobe stills, voice WAVs, consent recordings, and cloned voices across all projects.
                    </p>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={deletingBiometrics}
                        onClick={() => void handlePermanentDeleteBiometrics()}
                        className="h-7 flex-1 bg-rose-600 hover:bg-rose-500 text-white text-[11px]"
                      >
                        {deletingBiometrics ? (
                          <Loader2 className="h-3 w-3 animate-spin mr-1" />
                        ) : (
                          <Trash2 className="h-3 w-3 mr-1" />
                        )}
                        Confirm Permanent Delete
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={deletingBiometrics}
                        onClick={() => setConfirmDeleteOpen(false)}
                        className="h-7 text-[11px] border-slate-700 text-slate-300"
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT: Prep Checklist + 4 Visual + Voice Slots + Liveness Verification Gate */}
            <div className="md:col-span-7 space-y-4">
              {/* Step 1: Mandatory Groom-Once Prep */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3.5 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-semibold text-amber-200 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                    Step 1 · Camera-Ready &ldquo;Groom Once&rdquo; Prep
                  </h4>
                  <span className="text-[10px] text-slate-400">
                    Noise ≤ {sessionData.ambientNoiseMaxDbfs} dBFS
                  </span>
                </div>
                <div className="space-y-1.5">
                  {sessionData.prepChecklist.map((item) => {
                    const isChecked = Boolean(checkedPrep[item.id])
                    return (
                      <label
                        key={item.id}
                        className="flex items-start gap-2.5 rounded-lg border border-slate-800/80 bg-slate-900/70 p-2 cursor-pointer hover:border-slate-700"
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
                          <p className="text-[10px] text-slate-400 leading-relaxed">
                            {item.guidance}
                          </p>
                        </div>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* Step 2: 4 Guided Mobile Captures + Voice */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5 space-y-2">
                <h4 className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
                  <Camera className="h-3.5 w-3.5 text-cyan-400" />
                  Step 2 · High-Res Mobile Capture Slots (3 Face Angles + Wardrobe + Voice)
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

              {/* Step 3: Mandatory Liveness + Spoken Biometric Consent Script */}
              <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/20 p-3.5 space-y-2.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-indigo-200 flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-indigo-400" />
                    Step 3 · Mandatory Spoken Liveness & Consent Phrase
                  </h4>
                  {sessionData.verificationCode && (
                    <span className="rounded-md border border-indigo-400/40 bg-indigo-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-indigo-100">
                      Code: {sessionData.verificationCode}
                    </span>
                  )}
                </div>
                <blockquote className="rounded-lg border-l-2 border-indigo-400 bg-slate-950/80 px-3 py-2 text-slate-200 italic leading-relaxed">
                  &ldquo;
                  {sessionData.livenessConsentScript?.fullScript ||
                    sessionData.calibrationScript.script}
                  &rdquo;
                </blockquote>

                {/* Mandatory Adult 18+ & Anti-Impersonation Attestations */}
                <div className="space-y-1.5 pt-1">
                  <label className="flex items-start gap-2 cursor-pointer text-[11px] text-slate-200">
                    <input
                      type="checkbox"
                      checked={attestedAdult18Plus}
                      onChange={(e) => setAttestedAdult18Plus(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-cyan-500"
                    />
                    <span>
                      I confirm the enrolled individual is <strong>18 years or older</strong> (SceneFlow strictly blocks minors).
                    </span>
                  </label>
                  <label className="flex items-start gap-2 cursor-pointer text-[11px] text-slate-200">
                    <input
                      type="checkbox"
                      checked={attestedAuthorizedLikeness}
                      onChange={(e) => setAttestedAuthorizedLikeness(e.target.checked)}
                      className="mt-0.5 h-3.5 w-3.5 rounded border-slate-600 bg-slate-950 text-cyan-500"
                    />
                    <span>
                      This is my own likeness/voice (or consenting private talent with written release) and <strong>not a public figure or celebrity</strong>.
                    </span>
                  </label>
                </div>

                <Button
                  type="button"
                  size="sm"
                  disabled={
                    verifying || !attestedAdult18Plus || !attestedAuthorizedLikeness
                  }
                  onClick={() => void handleRunBiometricVerification()}
                  className="w-full bg-gradient-to-r from-cyan-600 to-emerald-600 hover:from-cyan-500 hover:to-emerald-500 text-white text-xs font-medium"
                >
                  {verifying ? (
                    <>
                      <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                      Running Liveness, Age & Anti-Impersonation Check…
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="mr-1.5 h-3.5 w-3.5" />
                      Verify Biometrics & Activate {handleInput || '@me'}
                    </>
                  )}
                </Button>

                {verifyFeedback && (
                  <div
                    className={cn(
                      'rounded-lg border px-3 py-2 text-[11px] flex items-start gap-2',
                      verifyFeedback.ok
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                    )}
                  >
                    {verifyFeedback.ok ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                    ) : (
                      <ShieldAlert className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
                    )}
                    <span>{verifyFeedback.message}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  )
}
