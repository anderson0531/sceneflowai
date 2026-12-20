'use client'

import React, { useState } from 'react'
import { CheckCircle2, DollarSign, Loader2, ShieldCheck, Sparkles, Wand2, X } from 'lucide-react'
import {
  getPlayerGlobalExtras,
  isRtlPropertyLanguage,
} from '@/lib/propertyTours/playerI18n'
import type { PropertyLanguageCode } from '@/lib/propertyTours/types'

const QUICK_VISION_CHIPS = [
  'Warm Scandinavian home library with oak shelving & linen sofa',
  'Minimalist Japanese Zen lounge with low travertine table & soft plants',
  'Executive remote-work suite with walnut desk & ergonomic lighting',
  'Coastal modern family entertaining room with bright woven textures',
] as const

export interface BuyerDesignMyRoomModalProps {
  open: boolean
  onClose: () => void
  slug: string
  roomId: string
  roomName: string
  language: PropertyLanguageCode
  brandColor?: string
  sessionId: string
}

export function BuyerDesignMyRoomModal({
  open,
  onClose,
  slug,
  roomId,
  roomName,
  language,
  brandColor = '#06b6d4',
  sessionId,
}: BuyerDesignMyRoomModalProps) {
  const [buyerName, setBuyerName] = useState('')
  const [buyerEmail, setBuyerEmail] = useState('')
  const [buyerPhone, setBuyerPhone] = useState('')
  const [prompt, setPrompt] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{
    originalImageUrl: string
    generatedImageUrl: string | null
    budgetRangeLocalized: string
    disclosureLabel: string
    fallbackReason?: string | null
  } | null>(null)

  if (!open) return null

  const extras = getPlayerGlobalExtras(language)
  const isRtl = isRtlPropertyLanguage(language)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (submitting) return
    setError(null)
    setSubmitting(true)
    try {
      const res = await fetch(`/api/tour/${encodeURIComponent(slug)}/design-my-room`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          roomId,
          buyerName,
          buyerEmail,
          buyerPhone,
          prompt,
          language,
          sessionId,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data?.error || 'Could not generate your custom room vision')
      }
      setResult({
        originalImageUrl: data.originalImageUrl || '',
        generatedImageUrl: data.generatedImageUrl || null,
        budgetRangeLocalized: data.budgetRangeLocalized || '',
        disclosureLabel: data.disclosureLabel || 'Custom AI Visualization',
        fallbackReason: data.fallbackReason || null,
      })
    } catch (err: any) {
      setError(err?.message || 'Unable to generate custom visualization')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      data-testid="buyer-design-room-modal"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-white/15 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 shrink-0 text-violet-400" />
              <h3 className="truncate text-sm sm:text-base font-bold text-white">
                {extras.designMyRoomTitle}
              </h3>
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              {roomName} · {extras.designMyRoomSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Design My Room"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {result ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/30 bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-200">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
                  <span>Custom Room Vision Ready</span>
                </div>
                <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-100">
                  <DollarSign className="h-3 w-3" />
                  <span>
                    {extras.designMyRoomBudgetLabel}: {result.budgetRangeLocalized}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {result.originalImageUrl && (
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-slate-900">
                    <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-300 border-b border-white/10">
                      Original Room (As-Is)
                    </div>
                    <img
                      src={result.originalImageUrl}
                      alt={`${roomName} Original`}
                      className="aspect-video w-full object-cover"
                    />
                  </div>
                )}
                {result.generatedImageUrl && (
                  <div className="overflow-hidden rounded-xl border border-violet-400/40 bg-slate-900">
                    <div className="px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-violet-300 border-b border-violet-400/20">
                      Your Custom AI Vision
                    </div>
                    <img
                      src={result.generatedImageUrl}
                      alt={`${roomName} Custom Vision`}
                      className="aspect-video w-full object-cover"
                    />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-400">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span>
                  {result.disclosureLabel}
                  {result.fallbackReason ? ` · ${result.fallbackReason}` : ''}
                </span>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResult(null)}
                  className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-white hover:bg-white/10"
                >
                  Try Another Vision
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl px-4 py-2 text-xs font-bold text-slate-950"
                  style={{ backgroundColor: brandColor }}
                >
                  Back to 360° Tour
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1.5">
                  Quick Inspiration Presets
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_VISION_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => setPrompt(chip)}
                      className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2.5 py-1 text-[11px] font-medium text-violet-200 hover:bg-violet-500/20 transition-colors text-left"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-200 mb-1">
                  Describe Your Room Style
                </label>
                <textarea
                  data-testid="design-room-prompt-input"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  rows={3}
                  required
                  placeholder={extras.designMyRoomPromptPlaceholder}
                  className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-violet-400 focus:outline-none"
                />
              </div>

              <div className="rounded-xl border border-white/10 bg-slate-900/60 p-3.5 space-y-2.5">
                <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-cyan-400 shrink-0" />
                  <span>{extras.designMyRoomLeadHint}</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Your Name *"
                    className="rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="email"
                    required
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    placeholder="Email Address *"
                    className="rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                  <input
                    type="tel"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
                    placeholder="WhatsApp / Phone (Optional)"
                    className="rounded-lg border border-white/15 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
                  />
                </div>
              </div>

              {error && (
                <div className="rounded-lg border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  data-testid="design-room-submit-btn"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-500 to-cyan-400 px-4 py-2 text-xs font-bold text-slate-950 hover:opacity-95 disabled:opacity-60"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      <span>{extras.designMyRoomGenerating}</span>
                    </>
                  ) : (
                    <>
                      <Wand2 className="h-3.5 w-3.5" />
                      <span>{extras.designMyRoomSubmit}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
