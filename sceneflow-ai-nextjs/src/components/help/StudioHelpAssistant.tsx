'use client'

import React, { useState, useCallback, useEffect, useRef } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Sparkles,
  Send,
  Loader2,
  Coins,
  Zap,
  RotateCcw,
  BookOpen,
  AlertTriangle,
  MessageCircle,
  Search,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useCredits } from '@/contexts/CreditsContext'
import { TEXT_CREDITS } from '@/lib/credits/creditCosts'
import type { JitContextId } from '@/config/help/helpAcademyConfig'
import type { StudioCoachAction, StudioCoachReply } from '@/lib/help/studioCoachEngine'

export const STUDIO_AI_CHAT_CREDITS = TEXT_CREDITS.STUDIO_COACH_CHAT

interface ChatTurn {
  id: string
  question: string
  modeUsed: 'ai' | 'instant'
  reply?: StudioCoachReply
  error?: string
  insufficientCredits?: {
    required: number
    balance: number
    fallbackReply?: StudioCoachReply
  }
  loading?: boolean
}

const ACADEMY_STARTER_GROUPS: ReadonlyArray<{
  label: string
  prompts: readonly string[]
}> = [
  {
    label: 'Workflow & Production',
    prompts: [
      'How do Smart 4K Express and Documentary Hybrid save credits vs. Full-Motion Omni?',
      'How do I lock character faces across 10+ scenes and avoid face drift?',
      'How does Walk-Away Production Agent handle blocked shots and checkpoints?',
    ],
  },
  {
    label: 'White-Label VSP & Agencies',
    prompts: [
      'How do I launch a white-label client studio with Producer Launchpad & Service-in-a-Box?',
      'How do Blueprint Funnel nudges, Live Production Queue, and 1-Click Draft Purge work?',
      'How do I set up 360° Property Tours with Virtual Staging and iframe embeds?',
    ],
  },
  {
    label: 'Plans, Credits & BYOK',
    prompts: [
      'Compare Creator Express, Creator Studio, Operator Pro & Agency Scale wholesale rates',
      'How does Google Vertex AI BYOK work and what are the orchestration fees?',
    ],
  },
]

function renderFormattedLine(line: string): React.ReactNode {
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      )
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-800/90 border border-slate-700/80 px-1.5 py-0.5 text-[11px] font-mono text-cyan-200"
        >
          {part.slice(1, -1)}
        </code>
      )
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>
  })
}

function FormattedAnswer({ text }: { text: string }) {
  const lines = text.split('\n').filter((line, idx, arr) => {
    if (line.trim() !== '') return true
    return idx > 0 && idx < arr.length - 1 && arr[idx - 1].trim() !== ''
  })

  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] text-slate-200 leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim()
        if (!trimmed) return <div key={i} className="h-1" />
        if (trimmed.startsWith('• ') || trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="text-cyan-400 mt-0.5 shrink-0">•</span>
              <span>{renderFormattedLine(trimmed.slice(2))}</span>
            </div>
          )
        }
        return (
          <p key={i} className="!mb-0">
            {renderFormattedLine(trimmed)}
          </p>
        )
      })}
    </div>
  )
}

export interface StudioHelpAssistantProps {
  contextId: JitContextId
  locale?: string
  variant?: 'page' | 'drawer'
  starterPrompts?: readonly string[]
  queuedQuestion?: { id: number; text: string; mode?: 'ai' | 'instant' } | null
  onAction?: (action: StudioCoachAction) => void
  className?: string
}

export function StudioHelpAssistant({
  contextId,
  locale = 'en',
  variant = 'page',
  starterPrompts,
  queuedQuestion,
  onAction,
  className,
}: StudioHelpAssistantProps) {
  const router = useRouter()
  const { credits, refreshCredits, updateCreditsOptimistic } = useCredits()
  const [chatMode, setChatMode] = useState<'ai' | 'instant'>('ai')
  const [input, setInput] = useState('')
  const [turns, setTurns] = useState<ChatTurn[]>([])
  const [busy, setBusy] = useState(false)
  const lastQueuedIdRef = useRef<number | null>(null)
  const scrollAnchorRef = useRef<HTMLDivElement | null>(null)

  const handleActionClick = useCallback(
    (action: StudioCoachAction) => {
      if (onAction) {
        onAction(action)
        return
      }
      if (action.href) {
        router.push(action.href)
      }
    },
    [onAction, router]
  )

  const submitQuestion = useCallback(
    async (rawQuestion: string, overrideMode?: 'ai' | 'instant') => {
      const question = rawQuestion.trim()
      if (!question || busy) return
      const effectiveMode = overrideMode ?? chatMode
      const turnId = `turn-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`

      const historyPayload = turns
        .filter((t) => t.reply?.answer)
        .slice(-3)
        .flatMap((t) => [
          { role: 'user' as const, content: t.question },
          { role: 'assistant' as const, content: t.reply!.answer },
        ])

      setInput('')
      setBusy(true)
      setTurns((prev) => [
        ...prev,
        { id: turnId, question, modeUsed: effectiveMode, loading: true },
      ])

      try {
        const res = await fetch('/api/help/studio-coach', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            question,
            contextId,
            locale,
            mode: effectiveMode,
            history: historyPayload,
          }),
        })
        const data = await res.json().catch(() => ({}))

        if (res.status === 402 && data.code === 'INSUFFICIENT_CREDITS') {
          setTurns((prev) =>
            prev.map((t) =>
              t.id === turnId
                ? {
                    ...t,
                    loading: false,
                    insufficientCredits: {
                      required: Number(data.required ?? STUDIO_AI_CHAT_CREDITS),
                      balance: Number(data.balance ?? 0),
                      fallbackReply: data.fallbackReply as StudioCoachReply | undefined,
                    },
                  }
                : t
            )
          )
          return
        }

        if (!res.ok || !data.success || !data.reply) {
          throw new Error(data.error || 'Could not reach Studio Help Assistant')
        }

        const charged = Number(data.creditsCharged ?? data.reply?.creditsCharged ?? 0)
        if (charged > 0) {
          updateCreditsOptimistic(-charged)
          void refreshCredits()
        }

        setTurns((prev) =>
          prev.map((t) =>
            t.id === turnId
              ? {
                  ...t,
                  loading: false,
                  reply: {
                    ...(data.reply as StudioCoachReply),
                    creditsCharged: charged,
                  },
                }
              : t
          )
        )
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Studio Help Assistant is temporarily unavailable.'
        setTurns((prev) =>
          prev.map((t) => (t.id === turnId ? { ...t, loading: false, error: msg } : t))
        )
      } finally {
        setBusy(false)
      }
    },
    [busy, chatMode, contextId, locale, refreshCredits, turns, updateCreditsOptimistic]
  )

  useEffect(() => {
    if (queuedQuestion && queuedQuestion.id !== lastQueuedIdRef.current) {
      lastQueuedIdRef.current = queuedQuestion.id
      if (queuedQuestion.mode) {
        setChatMode(queuedQuestion.mode)
      }
      void submitQuestion(queuedQuestion.text, queuedQuestion.mode ?? 'ai')
    }
  }, [queuedQuestion, submitQuestion])

  useEffect(() => {
    if (turns.length > 0 && scrollAnchorRef.current) {
      scrollAnchorRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
    }
  }, [turns])

  const revealFallbackReply = (turnId: string) => {
    setTurns((prev) =>
      prev.map((t) => {
        if (t.id !== turnId || !t.insufficientCredits?.fallbackReply) return t
        return {
          ...t,
          modeUsed: 'instant',
          insufficientCredits: undefined,
          reply: {
            ...t.insufficientCredits.fallbackReply,
            creditsCharged: 0,
          },
        }
      })
    )
  }

  const isDrawer = variant === 'drawer'
  const balance = credits?.total_credits

  return (
    <div
      className={cn(
        'flex flex-col rounded-2xl border border-slate-800 bg-slate-900/85 overflow-hidden',
        isDrawer ? 'min-h-[420px]' : 'min-h-[540px]',
        className
      )}
    >
      {/* Top Bar: Identity + Mode Toggle + Credit Balance */}
      <div className="px-4 py-3.5 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-500/20 to-indigo-500/20 border border-cyan-500/35 flex items-center justify-center shrink-0">
            <Sparkles className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-white truncate">
                SceneFlow AI Help Assistant
              </h2>
              <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                Live Studio Knowledge
              </span>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              Ask about any workflow, VSP tool, credit estimate, plan, or troubleshooting fix.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* AI vs Free Instant Mode Toggle */}
          <div
            role="group"
            aria-label="Help assistant mode"
            className="inline-flex rounded-lg border border-slate-700/80 bg-slate-950 p-0.5 text-[11px]"
          >
            <button
              type="button"
              onClick={() => setChatMode('ai')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors',
                chatMode === 'ai'
                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              )}
            >
              <Sparkles className="w-3 h-3" />
              <span>AI Chat · {STUDIO_AI_CHAT_CREDITS} cr</span>
            </button>
            <button
              type="button"
              onClick={() => setChatMode('instant')}
              className={cn(
                'inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition-colors',
                chatMode === 'instant'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              )}
            >
              <Search className="w-3 h-3" />
              <span>Instant Docs · Free</span>
            </button>
          </div>

          {typeof balance === 'number' && (
            <Link
              href="/dashboard/settings/billing"
              className="inline-flex items-center gap-1 rounded-lg bg-slate-950 border border-slate-800 hover:border-cyan-500/40 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition-colors"
              title="Available SceneFlow credit balance"
            >
              <Coins className="w-3 h-3 text-amber-400" />
              <span className="tabular-nums">{balance.toLocaleString()} cr</span>
            </Link>
          )}
        </div>
      </div>

      {/* Conversation Viewport */}
      <div
        className={cn(
          'flex-1 overflow-y-auto p-4 space-y-4',
          isDrawer ? 'max-h-[430px]' : 'max-h-[520px]'
        )}
      >
        {turns.length === 0 ? (
          <div className="space-y-4 py-1">
            <div className="rounded-xl bg-slate-950/70 border border-slate-800/90 p-4">
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                Ask anything about SceneFlow Studio—from{' '}
                <strong className="text-white">Smart 4K Express &amp; Omni video budgets</strong> to{' '}
                <strong className="text-white">
                  White-Label VSP portals, Agency Ops, 360° Property Tours, and BYOK
                </strong>
                . AI answers synthesize across all live platform docs ({STUDIO_AI_CHAT_CREDITS}{' '}
                credits per question, 0 credits if AI is unavailable).
              </p>
            </div>

            {isDrawer && starterPrompts ? (
              <div className="space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Suggested for this room
                </span>
                <div className="flex flex-wrap gap-2">
                  {starterPrompts.map((promptText) => (
                    <button
                      key={promptText}
                      type="button"
                      disabled={busy}
                      onClick={() => void submitQuestion(promptText)}
                      className="text-left text-xs px-3 py-2 rounded-xl bg-slate-950/80 hover:bg-slate-800/90 border border-slate-800 hover:border-cyan-500/40 text-slate-200 hover:text-cyan-200 transition-colors disabled:opacity-50"
                    >
                      {promptText}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                {ACADEMY_STARTER_GROUPS.map((group) => (
                  <div key={group.label} className="space-y-1.5">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {group.label}
                    </span>
                    <div className="grid grid-cols-1 gap-1.5">
                      {group.prompts.map((promptText) => (
                        <button
                          key={promptText}
                          type="button"
                          disabled={busy}
                          onClick={() => void submitQuestion(promptText)}
                          className="text-left text-xs px-3.5 py-2.5 rounded-xl bg-slate-950/75 hover:bg-slate-800/80 border border-slate-800/90 hover:border-cyan-500/40 text-slate-200 hover:text-cyan-100 transition-colors flex items-center justify-between gap-2 disabled:opacity-50"
                        >
                          <span>{promptText}</span>
                          <Send className="w-3 h-3 text-slate-500 shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                {turns.length} {turns.length === 1 ? 'question' : 'questions'} in this session
              </span>
              <button
                type="button"
                onClick={() => setTurns([])}
                className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
              >
                <RotateCcw className="w-3 h-3" />
                <span>New chat</span>
              </button>
            </div>

            {turns.map((turn) => (
              <div key={turn.id} className="space-y-2.5">
                {/* User Bubble */}
                <div className="flex justify-end">
                  <div className="max-w-[88%] rounded-2xl rounded-tr-sm bg-cyan-500/15 border border-cyan-500/30 px-3.5 py-2.5 text-xs sm:text-[13px] text-cyan-50 font-medium leading-relaxed">
                    {turn.question}
                  </div>
                </div>

                {/* Assistant Bubble */}
                <div className="rounded-2xl rounded-tl-sm bg-slate-950/90 border border-slate-800 p-4 space-y-3">
                  {turn.loading ? (
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                      <span>
                        {turn.modeUsed === 'ai'
                          ? 'Analyzing SceneFlow platform docs & crafting answer…'
                          : 'Searching verified Studio docs…'}
                      </span>
                    </div>
                  ) : turn.insufficientCredits ? (
                    <div className="space-y-3">
                      <div className="flex items-start gap-2.5 text-xs text-amber-200">
                        <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-amber-100">
                            Need {turn.insufficientCredits.required} credits for AI synthesis
                            (Balance: {turn.insufficientCredits.balance.toLocaleString()} cr)
                          </p>
                          <p className="text-slate-400 mt-0.5">
                            Top up credits for multi-turn AI answers, or view a free instant match
                            from our documentation right now.
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {turn.insufficientCredits.fallbackReply && (
                          <button
                            type="button"
                            onClick={() => revealFallbackReply(turn.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 px-3 py-1.5 text-xs font-semibold text-emerald-200 transition-colors"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>View Free Instant Docs Match (0 cr)</span>
                          </button>
                        )}
                        <Link
                          href="/dashboard/settings/billing"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 px-3 py-1.5 text-xs font-bold text-slate-950 transition-colors"
                        >
                          <Coins className="w-3.5 h-3.5" />
                          <span>Top Up Credits</span>
                        </Link>
                      </div>
                    </div>
                  ) : turn.error ? (
                    <div className="space-y-2">
                      <p className="text-xs text-rose-300">{turn.error}</p>
                      <button
                        type="button"
                        onClick={() => void submitQuestion(turn.question, 'instant')}
                        className="text-xs font-semibold text-cyan-400 hover:text-cyan-300"
                      >
                        Try free instant docs lookup instead →
                      </button>
                    </div>
                  ) : turn.reply ? (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-800/80">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-cyan-300">
                          {turn.reply.mode === 'grounded-ai' ? (
                            <>
                              <Sparkles className="w-3 h-3" />
                              <span>Studio AI Assistant</span>
                            </>
                          ) : (
                            <>
                              <BookOpen className="w-3 h-3 text-emerald-400" />
                              <span className="text-emerald-300">Verified Docs Match</span>
                            </>
                          )}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold border',
                            (turn.reply.creditsCharged ?? 0) > 0
                              ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                              : 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                          )}
                        >
                          <Coins className="w-2.5 h-2.5" />
                          {(turn.reply.creditsCharged ?? 0) > 0
                            ? `${turn.reply.creditsCharged} cr used`
                            : 'Free · 0 cr'}
                        </span>
                      </div>

                      {turn.reply.fallbackNotice && (
                        <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-500/25 rounded-lg px-2.5 py-1.5">
                          {turn.reply.fallbackNotice}
                        </p>
                      )}

                      <FormattedAnswer text={turn.reply.answer} />

                      {turn.reply.actions.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-800/80">
                          {turn.reply.actions.map((act, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => handleActionClick(act)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 px-2.5 py-1.5 text-[11px] font-semibold text-cyan-200 transition-colors"
                            >
                              <Zap className="w-3 h-3 text-cyan-400" />
                              <span>{act.label}</span>
                            </button>
                          ))}
                        </div>
                      )}

                      {turn.reply.sources.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-slate-500">
                          <span>Sources:</span>
                          {turn.reply.sources.slice(0, 3).map((src, idx) => (
                            <span
                              key={idx}
                              className="rounded bg-slate-900 border border-slate-800 px-2 py-0.5 text-slate-400"
                            >
                              {src.title}
                            </span>
                          ))}
                        </div>
                      )}
                    </>
                  ) : null}
                </div>
              </div>
            ))}
            <div ref={scrollAnchorRef} />
          </div>
        )}
      </div>

      {/* Input Composer */}
      <div className="p-3.5 bg-slate-900 border-t border-slate-800 space-y-2">
        <form
          onSubmit={(e) => {
            e.preventDefault()
            void submitQuestion(input)
          }}
          className="flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              chatMode === 'ai'
                ? 'Ask any question about SceneFlow workflows, VSP tools, plans, or credits…'
                : 'Look up verified docs instantly (0 credits)…'
            }
            className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-950 border border-slate-700/80 text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className={cn(
              'inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold transition-colors shrink-0 disabled:opacity-40',
              chatMode === 'ai'
                ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
                : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
            )}
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
            <span>{chatMode === 'ai' ? `Ask (${STUDIO_AI_CHAT_CREDITS} cr)` : 'Lookup'}</span>
          </button>
        </form>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 px-1">
          <span>
            {chatMode === 'ai'
              ? `AI Chat charges ${STUDIO_AI_CHAT_CREDITS} credits per answer · 0 credits if AI is unavailable.`
              : 'Instant Docs Lookup searches live guides & FAQs at 0 credits.'}
          </span>
          <a
            href="mailto:support@sceneflowai.studio"
            className="inline-flex items-center gap-1 text-slate-400 hover:text-cyan-300 transition-colors"
          >
            <MessageCircle className="w-3 h-3" />
            <span>Need account support?</span>
          </a>
        </div>
      </div>
    </div>
  )
}
