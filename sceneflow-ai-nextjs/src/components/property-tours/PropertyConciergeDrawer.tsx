'use client'

import React, { useState } from 'react'
import { Calendar, Loader2, MessageSquare, Send, ShieldCheck, Sparkles, X } from 'lucide-react'
import {
  getPlayerGlobalExtras,
  isRtlPropertyLanguage,
} from '@/lib/propertyTours/playerI18n'
import type { PropertyLanguageCode } from '@/lib/propertyTours/types'

interface ConciergeMessage {
  id: string
  role: 'user' | 'assistant'
  text: string
  citations?: string[]
}

export interface PropertyConciergeDrawerProps {
  open: boolean
  onClose: () => void
  slug: string
  activeRoomId: string
  language: PropertyLanguageCode
  brandColor?: string
  sessionId: string
  onOpenScheduleShowing: () => void
}

export function PropertyConciergeDrawer({
  open,
  onClose,
  slug,
  activeRoomId,
  language,
  brandColor = '#06b6d4',
  sessionId,
  onOpenScheduleShowing,
}: PropertyConciergeDrawerProps) {
  const [messages, setMessages] = useState<ConciergeMessage[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)

  if (!open) return null

  const extras = getPlayerGlobalExtras(language)
  const isRtl = isRtlPropertyLanguage(language)

  const askQuestion = async (rawQ: string) => {
    const q = rawQ.trim()
    if (!q || loading) return
    const userMsg: ConciergeMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: q,
    }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLoading(true)
    try {
      const res = await fetch(`/api/tour/${encodeURIComponent(slug)}/concierge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: q,
          language,
          activeRoomId,
          sessionId,
        }),
      })
      const data = await res.json().catch(() => ({}))
      const answerText =
        typeof data?.answer === 'string' && data.answer.trim()
          ? data.answer.trim()
          : data?.error || 'Please reach out to the listing agent for additional property details.'
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: answerText,
          citations: Array.isArray(data?.citations) ? data.citations : ['Listing Specs'],
        },
      ])
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: 'Unable to reach the property concierge right now. You can request a private showing with the listing specialist below.',
          citations: ['Listing Specs'],
        },
      ])
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      data-testid="property-concierge-drawer"
      dir={isRtl ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-end bg-black/65 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="flex h-[82vh] sm:h-full w-full sm:max-w-md flex-col border-t sm:border-t-0 sm:border-l border-white/15 bg-slate-950 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/15"
              style={{ backgroundColor: `${brandColor}22`, color: brandColor }}
            >
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-white">{extras.conciergeTitle}</h3>
              <p className="truncate text-[11px] text-slate-400">{extras.conciergeSubtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close concierge"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Messages / Starter Prompts */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
          {messages.length === 0 ? (
            <div className="space-y-3">
              <div className="rounded-xl border border-cyan-500/25 bg-cyan-950/20 p-3.5 text-xs text-slate-200 leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-cyan-300 mb-1">
                  <MessageSquare className="h-3.5 w-3.5" />
                  <span>{extras.conciergeTitle}</span>
                </div>
                <p>{extras.conciergeSubtitle}</p>
              </div>
              <div className="space-y-2">
                {extras.conciergeStarterQuestions.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`concierge-starter-${idx}`}
                    onClick={() => askQuestion(q)}
                    className="w-full rounded-xl border border-white/10 bg-slate-900/90 px-3.5 py-2.5 text-left text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:bg-slate-900 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-cyan-500/20 border border-cyan-400/40 text-white'
                      : 'bg-slate-900 border border-white/10 text-slate-100'
                  }`}
                >
                  <p data-testid={m.role === 'assistant' ? 'concierge-reply-text' : undefined}>
                    {m.text}
                  </p>
                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {m.citations.map((c) => (
                        <span
                          key={c}
                          className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300"
                        >
                          <ShieldCheck className="h-2.5 w-2.5" />
                          <span>{c}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
          {loading && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs text-slate-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-400" />
              <span>Searching verified listing facts...</span>
            </div>
          )}
        </div>

        {/* Input + Showing Handoff */}
        <div className="border-t border-white/10 bg-slate-950 p-3.5 space-y-2.5">
          <form
            onSubmit={(e) => {
              e.preventDefault()
              askQuestion(input)
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              data-testid="concierge-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={extras.conciergePlaceholder}
              className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="submit"
              data-testid="concierge-send-btn"
              disabled={loading || !input.trim()}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold text-slate-950 disabled:opacity-50 transition-opacity"
              style={{ backgroundColor: brandColor }}
            >
              <Send className="h-3.5 w-3.5" />
              <span>{extras.conciergeSend}</span>
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              onClose()
              onOpenScheduleShowing()
            }}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-2 text-xs font-semibold text-cyan-200 hover:bg-white/10 transition-colors"
          >
            <Calendar className="h-3.5 w-3.5" />
            <span>{extras.conciergeBookShowingCta}</span>
          </button>

          <p className="text-center text-[10px] text-slate-500">{extras.conciergeDisclaimer}</p>
        </div>
      </div>
    </div>
  )
}
