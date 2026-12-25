'use client'

import React, { useState, useEffect, useMemo } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import {
  Sparkles,
  PlayCircle,
  CheckCircle2,
  Circle,
  Search,
  Zap,
  Coins,
  BookOpen,
  Film,
  Layers,
  Building2,
  Compass,
  Calculator,
  GraduationCap,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
  Lightbulb,
  AlertCircle,
  ExternalLink,
  Home,
  Settings,
  MessageCircle,
  Briefcase,
  ArrowUpRight,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import {
  JIT_CONTEXT_GUIDES,
  JIT_CONTEXT_TO_FEATURE_ROOM,
  SCREEN_MAP_GROUPS,
  INTERACTIVE_TUTORIALS,
  CREATOR_PLAYBOOKS,
  HELP_KNOWLEDGE_ARTICLES,
  getFallbackHrefForContext,
  type JitContextId,
  type PlaybookCalculatorPreset,
} from '@/config/help/helpAcademyConfig'
import { estimateUnifiedProductionBudget } from '@/lib/credits/unifiedBudgetEngine'
import { AnnotatedStudioScreenshot } from '@/components/help/AnnotatedStudioScreenshot'
import { InsetRoomTourPlayer } from '@/components/landing/InsetRoomTourPlayer'
import {
  StudioHelpAssistant,
  STUDIO_AI_CHAT_CREDITS,
} from '@/components/help/StudioHelpAssistant'
import { AcademyCreditCalculator } from '@/components/help/AcademyCreditCalculator'
import { ACADEMY_PROGRESS_STORAGE_KEY } from '@/components/help/JitHelpDrawer'
import type { StudioCoachAction } from '@/lib/help/studioCoachEngine'

type AcademyTab = 'assistant' | 'tutorials' | 'screens' | 'playbooks' | 'calculator'
type GuideFilter = 'all' | 'workflow' | 'vsp' | 'billing'
type PlaybookFilter = 'all' | 'creator' | 'vsp'

const VALID_TABS: readonly AcademyTab[] = [
  'assistant',
  'tutorials',
  'screens',
  'playbooks',
  'calculator',
]

const PLAYBOOK_ICONS = {
  BookOpen,
  Film,
  Layers,
  Building2,
  Compass,
}

const VSP_CATEGORIES = new Set<JitContextId>(['producer', 'agency-ops', 'property-tours'])

export default function HelpPage() {
  const router = useRouter()
  const locale = useLocale()

  const [activeTab, setActiveTab] = useState<AcademyTab>('assistant')
  const [selectedTutorialId, setSelectedTutorialId] = useState<string>(
    INTERACTIVE_TUTORIALS[0].id
  )
  const [activeStepIdx, setActiveStepIdx] = useState<number>(0)
  const [selectedContextId, setSelectedContextId] = useState<JitContextId>('blueprint')
  const [screenVisualMode, setScreenVisualMode] = useState<'map' | 'video'>(() =>
    locale && !locale.toLowerCase().startsWith('en') ? 'video' : 'map'
  )
  const [focusedScreenHotspot, setFocusedScreenHotspot] = useState<number | undefined>(
    undefined
  )
  const [completedStepIds, setCompletedStepIds] = useState<string[]>([])
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [guideFilter, setGuideFilter] = useState<GuideFilter>('all')
  const [expandedArticleId, setExpandedArticleId] = useState<string | null>(
    HELP_KNOWLEDGE_ARTICLES[0]?.id ?? null
  )
  const [playbookFilter, setPlaybookFilter] = useState<PlaybookFilter>('all')
  const [queuedAiQuestion, setQueuedAiQuestion] = useState<{
    id: number
    text: string
    mode?: 'ai' | 'instant'
  } | null>(null)
  const [calculatorPresetRequest, setCalculatorPresetRequest] = useState<{
    id: number
    preset: PlaybookCalculatorPreset
  } | null>(null)
  const [hydratedParams, setHydratedParams] = useState(false)

  // Hydrate deep-link query params (`?tab=&screen=&course=&article=&q=`) + saved tutorial progress
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search)
      const tabParam = params.get('tab') as AcademyTab | null
      const screenParam = params.get('screen') as JitContextId | null
      const courseParam = params.get('course')
      const articleParam = params.get('article')
      const qParam = params.get('q')

      if (tabParam && VALID_TABS.includes(tabParam)) {
        setActiveTab(tabParam)
      }
      if (screenParam && screenParam in JIT_CONTEXT_GUIDES) {
        setSelectedContextId(screenParam)
        if (!tabParam) setActiveTab('screens')
      }
      if (courseParam && INTERACTIVE_TUTORIALS.some((c) => c.id === courseParam)) {
        setSelectedTutorialId(courseParam)
        setActiveStepIdx(0)
        if (!tabParam) setActiveTab('tutorials')
      }
      if (articleParam) {
        const match = HELP_KNOWLEDGE_ARTICLES.find((a) => a.id === articleParam)
        if (match) {
          setExpandedArticleId(match.id)
          if (!tabParam) setActiveTab('assistant')
        }
      }
      if (qParam) {
        setSearchQuery(qParam)
        if (!tabParam) setActiveTab('assistant')
      }

      const saved = localStorage.getItem(ACADEMY_PROGRESS_STORAGE_KEY)
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) setCompletedStepIds(parsed)
      }
    } catch {
      // ignore
    } finally {
      setHydratedParams(true)
    }

    const handleProgressSync = () => {
      try {
        const saved = localStorage.getItem(ACADEMY_PROGRESS_STORAGE_KEY)
        if (saved) {
          const parsed = JSON.parse(saved)
          if (Array.isArray(parsed)) setCompletedStepIds(parsed)
        }
      } catch {
        // ignore
      }
    }
    window.addEventListener('sceneflow:academy-progress-updated', handleProgressSync)
    return () => {
      window.removeEventListener('sceneflow:academy-progress-updated', handleProgressSync)
    }
  }, [])

  // Keep shareable URL query params synced
  useEffect(() => {
    if (!hydratedParams || typeof window === 'undefined') return
    try {
      const params = new URLSearchParams()
      params.set('tab', activeTab)
      if (activeTab === 'screens') params.set('screen', selectedContextId)
      if (activeTab === 'tutorials') params.set('course', selectedTutorialId)
      if (searchQuery.trim()) params.set('q', searchQuery.trim())
      const nextUrl = `${window.location.pathname}?${params.toString()}`
      window.history.replaceState(null, '', nextUrl)
    } catch {
      // ignore
    }
  }, [hydratedParams, activeTab, selectedContextId, selectedTutorialId, searchQuery])

  const toggleStepCompleted = (stepId: string) => {
    setCompletedStepIds((prev) => {
      const next = prev.includes(stepId)
        ? prev.filter((id) => id !== stepId)
        : [...prev, stepId]
      try {
        localStorage.setItem(ACADEMY_PROGRESS_STORAGE_KEY, JSON.stringify(next))
        window.dispatchEvent(new CustomEvent('sceneflow:academy-progress-updated'))
      } catch {
        // ignore
      }
      return next
    })
  }

  const totalAvailableSteps = useMemo(
    () => INTERACTIVE_TUTORIALS.reduce((acc, c) => acc + c.steps.length, 0),
    []
  )
  const masteryPct = Math.min(
    100,
    Math.round((completedStepIds.length / Math.max(1, totalAvailableSteps)) * 100)
  )

  const activeTutorial =
    INTERACTIVE_TUTORIALS.find((t) => t.id === selectedTutorialId) ||
    INTERACTIVE_TUTORIALS[0]
  const currentStep = activeTutorial.steps[activeStepIdx] || activeTutorial.steps[0]
  const activeGuide = JIT_CONTEXT_GUIDES[selectedContextId] || JIT_CONTEXT_GUIDES.blueprint

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return HELP_KNOWLEDGE_ARTICLES.filter((a) => {
      if (guideFilter === 'vsp' && !VSP_CATEGORIES.has(a.category)) return false
      if (guideFilter === 'billing' && a.category !== 'billing') return false
      if (
        guideFilter === 'workflow' &&
        (VSP_CATEGORIES.has(a.category) || a.category === 'billing')
      ) {
        return false
      }
      if (!q) return true
      return (
        a.title.toLowerCase().includes(q) ||
        a.summary.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)) ||
        a.bullets.some((b) => b.toLowerCase().includes(q))
      )
    })
  }, [searchQuery, guideFilter])

  const instantMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    if (!q) return null

    const hotspots: Array<{
      contextId: JitContextId
      contextTitle: string
      hotspotNumber: number
      label: string
      summary: string
    }> = []
    const faqs: Array<{
      contextId: JitContextId
      contextTitle: string
      question: string
      answer: string
    }> = []
    const tutorials: Array<{
      courseId: string
      courseTitle: string
      stepIndex: number
      stepTitle: string
    }> = []

    Object.values(JIT_CONTEXT_GUIDES).forEach((guide) => {
      guide.hotspots.forEach((h) => {
        if (
          h.label.toLowerCase().includes(q) ||
          h.summary.toLowerCase().includes(q) ||
          (h.proTip || '').toLowerCase().includes(q)
        ) {
          hotspots.push({
            contextId: guide.id,
            contextTitle: guide.shortTitle,
            hotspotNumber: h.number,
            label: h.label,
            summary: h.summary,
          })
        }
      })
      guide.troubleshooting.forEach((faq) => {
        if (
          faq.question.toLowerCase().includes(q) ||
          faq.answer.toLowerCase().includes(q)
        ) {
          faqs.push({
            contextId: guide.id,
            contextTitle: guide.shortTitle,
            question: faq.question,
            answer: faq.answer,
          })
        }
      })
    })

    INTERACTIVE_TUTORIALS.forEach((course) => {
      course.steps.forEach((step, idx) => {
        if (
          course.title.toLowerCase().includes(q) ||
          step.title.toLowerCase().includes(q) ||
          step.objective.toLowerCase().includes(q)
        ) {
          tutorials.push({
            courseId: course.id,
            courseTitle: course.title,
            stepIndex: idx,
            stepTitle: step.title,
          })
        }
      })
    })

    return {
      hotspots: hotspots.slice(0, 4),
      faqs: faqs.slice(0, 4),
      tutorials: tutorials.slice(0, 4),
      total: hotspots.length + faqs.length + tutorials.length + filteredArticles.length,
    }
  }, [searchQuery, filteredArticles])

  const filteredPlaybooks = useMemo(() => {
    if (playbookFilter === 'all') return CREATOR_PLAYBOOKS
    return CREATOR_PLAYBOOKS.filter((pb) => pb.track === playbookFilter)
  }, [playbookFilter])

  const handleAssistantAction = (action: StudioCoachAction) => {
    if (action.href) {
      if (action.href.startsWith('/dashboard/help?tab=calculator')) {
        setActiveTab('calculator')
        return
      }
      if (action.href.startsWith('/dashboard/help?tab=playbooks')) {
        setActiveTab('playbooks')
        return
      }
      if (action.href.startsWith('/dashboard/help?tab=tutorials')) {
        const matchCourse = new URLSearchParams(action.href.split('?')[1] || '').get('course')
        if (matchCourse && INTERACTIVE_TUTORIALS.some((c) => c.id === matchCourse)) {
          setSelectedTutorialId(matchCourse)
          setActiveStepIdx(0)
        }
        setActiveTab('tutorials')
        return
      }
      router.push(action.href)
      return
    }
    if (action.contextId) {
      setSelectedContextId(action.contextId)
      setFocusedScreenHotspot(action.hotspotNumber)
      setActiveTab('screens')
    }
  }

  const openPlaybookInCalculator = (preset: PlaybookCalculatorPreset) => {
    setCalculatorPresetRequest({ id: Date.now(), preset })
    setActiveTab('calculator')
  }

  const NAV_TABS: ReadonlyArray<{
    id: AcademyTab
    label: string
    icon: React.ComponentType<{ className?: string }>
    badge?: string
  }> = [
    { id: 'assistant', label: 'Ask AI & Guides', icon: Sparkles },
    { id: 'tutorials', label: 'Interactive Tutorials', icon: PlayCircle },
    { id: 'screens', label: 'Visual Screen Maps', icon: Compass },
    { id: 'playbooks', label: 'Creator & VSP Playbooks', icon: Briefcase },
    { id: 'calculator', label: 'Credit Calculator', icon: Calculator },
  ]

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* =================================================================== */}
      {/* STREAMLINED STUDIO ACADEMY HEADER                                   */}
      {/* =================================================================== */}
      <div className="border-b border-slate-800/90 bg-gradient-to-b from-slate-900/90 to-slate-950">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-7 pb-5">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400 mb-2">
                <GraduationCap className="w-4 h-4" />
                <span>SceneFlow Studio Academy</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                Help Center, Tutorials &amp; Production Estimator
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1.5 max-w-2xl">
                Ask the AI Help Assistant any question, explore visual screen maps and hands-on
                tutorials, or plan Creator &amp; VSP budgets. Press{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300 border border-slate-700 text-[11px]">
                  ?
                </kbd>{' '}
                inside any Studio room for contextual workflow help.
              </p>
            </div>

            {/* Compact Progress Pill + Primary Studio CTA */}
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('tutorials')}
                className="inline-flex items-center gap-3 rounded-xl bg-slate-900 border border-slate-800 hover:border-slate-700 px-3.5 py-2 text-left transition-colors"
                title="View your Interactive Tutorial progress"
              >
                <div>
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Tutorials
                  </span>
                  <span className="text-xs font-bold text-white tabular-nums">
                    {completedStepIds.length}/{totalAvailableSteps} steps
                  </span>
                </div>
                <div className="w-16 h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${masteryPct}%` }}
                  />
                </div>
              </button>

              <Link
                href="/dashboard/studio/new-project"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
              >
                <span>Open Studio</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Clean 5-Tab Navigation Bar */}
          <nav
            aria-label="Studio Academy sections"
            className="mt-6 flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
          >
            {NAV_TABS.map((tab) => {
              const Icon = tab.icon
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all border',
                    active
                      ? 'bg-cyan-500/15 text-cyan-200 border-cyan-500/45 shadow-sm'
                      : 'bg-transparent text-slate-400 border-transparent hover:bg-slate-900 hover:text-slate-200'
                  )}
                >
                  <Icon className={cn('w-4 h-4', active ? 'text-cyan-300' : 'text-slate-500')} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </nav>
        </div>
      </div>

      {/* =================================================================== */}
      {/* MAIN CONTENT AREA                                                   */}
      {/* =================================================================== */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7">
        {/* ================================================================= */}
        {/* TAB 1: ASK AI ASSISTANT & SEARCHABLE GUIDES / FAQS                */}
        {/* ================================================================= */}
        {activeTab === 'assistant' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left 7 Columns: Intelligent Credit-Metered Studio AI Chat */}
            <div className="lg:col-span-7">
              <StudioHelpAssistant
                contextId={selectedContextId}
                locale={locale}
                variant="page"
                queuedQuestion={queuedAiQuestion}
                onAction={handleAssistantAction}
              />
            </div>

            {/* Right 5 Columns: Free Instant Search + Expandable Reference Guides */}
            <div className="lg:col-span-5 space-y-4">
              <div className="rounded-2xl border border-slate-800 bg-slate-900/75 p-4 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-emerald-400" />
                    <span>Reference Guides &amp; FAQs</span>
                  </h2>
                  <span className="text-[11px] font-semibold text-emerald-300 bg-emerald-500/10 border border-emerald-500/25 rounded-full px-2 py-0.5">
                    Free Search · 0 cr
                  </span>
                </div>

                {/* Instant Free Search */}
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter guides, FAQs, tools, BYOK, VSP, 360° tours…"
                    className="w-full pl-9 pr-16 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
                  />
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-slate-400 hover:text-white"
                    >
                      Clear
                    </button>
                  )}
                </div>

                {/* Direct Handoff from Search to AI Chat */}
                {searchQuery.trim().length >= 3 && (
                  <button
                    type="button"
                    onClick={() =>
                      setQueuedAiQuestion({
                        id: Date.now(),
                        text: searchQuery.trim(),
                        mode: 'ai',
                      })
                    }
                    className="w-full flex items-center justify-between gap-2 rounded-xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 px-3 py-2 text-xs font-semibold text-cyan-200 transition-colors"
                  >
                    <span className="flex items-center gap-1.5 truncate">
                      <Sparkles className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                      <span className="truncate">
                        Ask AI about &ldquo;{searchQuery.trim()}&rdquo;
                      </span>
                    </span>
                    <span className="text-[10px] font-bold text-amber-300 shrink-0">
                      {STUDIO_AI_CHAT_CREDITS} cr →
                    </span>
                  </button>
                )}

                {/* Quick Cross-Section Matches when Searching */}
                {instantMatches &&
                  (instantMatches.hotspots.length > 0 ||
                    instantMatches.faqs.length > 0 ||
                    instantMatches.tutorials.length > 0) && (
                    <div className="space-y-2 pt-1 border-t border-slate-800/80">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Jump to Matching Tools &amp; FAQs
                      </span>
                      <div className="space-y-1.5">
                        {instantMatches.hotspots.slice(0, 2).map((h, i) => (
                          <button
                            key={`hs-${i}`}
                            type="button"
                            onClick={() => {
                              setSelectedContextId(h.contextId)
                              setFocusedScreenHotspot(h.hotspotNumber)
                              setActiveTab('screens')
                            }}
                            className="w-full text-left rounded-lg bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <span className="text-[10px] text-cyan-400 font-semibold block">
                                Screen Map · {h.contextTitle}
                              </span>
                              <span className="text-xs font-semibold text-white truncate block">
                                #{h.hotspotNumber} {h.label}
                              </span>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          </button>
                        ))}
                        {instantMatches.tutorials.slice(0, 2).map((t, i) => (
                          <button
                            key={`tut-${i}`}
                            type="button"
                            onClick={() => {
                              setSelectedTutorialId(t.courseId)
                              setActiveStepIdx(t.stepIndex)
                              setActiveTab('tutorials')
                            }}
                            className="w-full text-left rounded-lg bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <span className="text-[10px] text-purple-300 font-semibold block">
                                Tutorial · {t.courseTitle}
                              </span>
                              <span className="text-xs font-semibold text-white truncate block">
                                {t.stepTitle}
                              </span>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          </button>
                        ))}
                        {instantMatches.faqs.slice(0, 2).map((faq, i) => (
                          <button
                            key={`faq-${i}`}
                            type="button"
                            onClick={() => {
                              setSelectedContextId(faq.contextId)
                              setFocusedScreenHotspot(undefined)
                              setActiveTab('screens')
                            }}
                            className="w-full text-left rounded-lg bg-slate-950/80 hover:bg-slate-800/80 border border-slate-800 px-3 py-2 flex items-center justify-between gap-2 transition-colors"
                          >
                            <div className="min-w-0">
                              <span className="text-[10px] text-amber-300 font-semibold block">
                                FAQ · {faq.contextTitle}
                              </span>
                              <span className="text-xs font-semibold text-white truncate block">
                                {faq.question}
                              </span>
                            </div>
                            <ChevronRight className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Category Filter Pills */}
                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'All' },
                      { id: 'workflow', label: 'Studio Workflow' },
                      { id: 'vsp', label: 'VSP & 360° Tours' },
                      { id: 'billing', label: 'Credits & Plans' },
                    ] as const
                  ).map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      onClick={() => setGuideFilter(pill.id)}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors',
                        guideFilter === pill.id
                          ? 'bg-slate-800 text-white border border-slate-700'
                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                      )}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>

                {/* Expandable Accordion Reference Guides */}
                <div className="space-y-2 max-h-[430px] overflow-y-auto pr-1">
                  {filteredArticles.length === 0 ? (
                    <div className="rounded-xl bg-slate-950/70 border border-slate-800 p-4 text-center space-y-2">
                      <p className="text-xs font-semibold text-slate-200">
                        No reference guides matched &ldquo;{searchQuery.trim()}&rdquo;.
                      </p>
                      <button
                        type="button"
                        onClick={() =>
                          setQueuedAiQuestion({
                            id: Date.now(),
                            text: searchQuery.trim(),
                            mode: 'ai',
                          })
                        }
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Ask the AI Assistant instead ({STUDIO_AI_CHAT_CREDITS} cr)</span>
                      </button>
                    </div>
                  ) : (
                    filteredArticles.map((article) => {
                      const isExpanded = expandedArticleId === article.id
                      return (
                        <div
                          key={article.id}
                          className={cn(
                            'rounded-xl border transition-colors overflow-hidden',
                            isExpanded
                              ? 'bg-slate-950/90 border-cyan-500/35'
                              : 'bg-slate-950/50 border-slate-800/80 hover:border-slate-700'
                          )}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedArticleId(isExpanded ? null : article.id)
                            }
                            className="w-full px-3.5 py-3 text-left flex items-start justify-between gap-2"
                          >
                            <div className="min-w-0">
                              <span className="text-[10px] font-semibold uppercase tracking-wider text-cyan-400">
                                {JIT_CONTEXT_GUIDES[article.category]?.shortTitle ||
                                  article.category}{' '}
                                · {article.readTime}
                              </span>
                              <h3 className="text-xs sm:text-[13px] font-bold text-white leading-snug mt-0.5">
                                {article.title}
                              </h3>
                            </div>
                            <ChevronDown
                              className={cn(
                                'w-4 h-4 text-slate-500 shrink-0 mt-1 transition-transform',
                                isExpanded && 'rotate-180 text-cyan-400'
                              )}
                            />
                          </button>

                          {isExpanded && (
                            <div className="px-3.5 pb-3.5 pt-1 border-t border-slate-800/80 space-y-2.5">
                              <p className="text-xs text-slate-300 leading-relaxed">
                                {article.summary}
                              </p>
                              <ul className="space-y-1.5">
                                {article.bullets.map((bullet, idx) => (
                                  <li
                                    key={idx}
                                    className="text-xs text-slate-400 flex items-start gap-2 leading-relaxed"
                                  >
                                    <span className="text-cyan-400 mt-0.5 shrink-0">•</span>
                                    <span>{bullet}</span>
                                  </li>
                                ))}
                              </ul>
                              <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/20 px-3 py-2 text-[11px] text-emerald-200">
                                <strong className="text-emerald-300">Pro Tip: </strong>
                                {article.proTip}
                              </div>
                            </div>
                          )}
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: INTERACTIVE TUTORIALS (6 UPDATED COURSES)                  */}
        {/* ================================================================= */}
        {activeTab === 'tutorials' && (
          <div className="space-y-6">
            {/* Balanced 3×2 Course Selector Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
              {INTERACTIVE_TUTORIALS.map((course) => {
                const isSelected = course.id === activeTutorial.id
                const doneCount = course.steps.filter((s) =>
                  completedStepIds.includes(s.id)
                ).length
                return (
                  <button
                    key={course.id}
                    type="button"
                    onClick={() => {
                      setSelectedTutorialId(course.id)
                      setActiveStepIdx(0)
                    }}
                    className={cn(
                      'p-4 rounded-2xl border text-left transition-all flex flex-col justify-between',
                      isSelected
                        ? 'bg-gradient-to-br from-cyan-950/60 via-slate-900 to-slate-900 border-cyan-400/80 shadow-md'
                        : 'bg-slate-900/65 border-slate-800 hover:border-slate-700'
                    )}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-800 text-cyan-300">
                          {course.level} · {course.totalDuration}
                        </span>
                        <span className="text-[11px] font-bold text-emerald-400 tabular-nums">
                          {doneCount}/{course.steps.length} done
                        </span>
                      </div>
                      <h3 className="text-sm sm:text-[15px] font-bold text-white leading-snug">
                        {course.title}
                      </h3>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                        {course.subtitle}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>

            {/* Active Course Stepper + Interactive Stage */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 4 Columns: Course Outline */}
              <div className="lg:col-span-4 rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                    Active Course · {activeTutorial.totalDuration}
                  </span>
                  <h2 className="text-base sm:text-lg font-bold text-white mt-0.5">
                    {activeTutorial.title}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    {activeTutorial.outcome}
                  </p>
                </div>

                <div className="space-y-2">
                  {activeTutorial.steps.map((step, idx) => {
                    const isCurrent = idx === activeStepIdx
                    const isDone = completedStepIds.includes(step.id)
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => setActiveStepIdx(idx)}
                        className={cn(
                          'w-full p-3 rounded-xl border text-left transition-all flex items-start gap-3',
                          isCurrent
                            ? 'bg-cyan-500/15 border-cyan-500/45 text-white'
                            : 'bg-slate-950/60 border-slate-800/80 text-slate-400 hover:text-slate-200 hover:border-slate-700'
                        )}
                      >
                        <span
                          className={cn(
                            'w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5',
                            isDone
                              ? 'bg-emerald-500 text-slate-950'
                              : isCurrent
                                ? 'bg-cyan-400 text-slate-950'
                                : 'bg-slate-800 text-slate-400'
                          )}
                        >
                          {isDone ? '✓' : step.stepNumber}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <span className="text-xs font-bold text-white leading-snug">
                              {step.title}
                            </span>
                            <span className="text-[10px] text-slate-500 shrink-0">
                              {step.duration}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5 line-clamp-2">
                            {step.objective}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Right 8 Columns: Active Step Viewer */}
              <div className="lg:col-span-8 rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-cyan-400">
                      Step {currentStep.stepNumber} of {activeTutorial.steps.length} ·{' '}
                      {currentStep.duration}
                    </div>
                    <h3 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                      {currentStep.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-300 mt-1">
                      {currentStep.objective}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => toggleStepCompleted(currentStep.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all shrink-0',
                      completedStepIds.includes(currentStep.id)
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
                    )}
                  >
                    {completedStepIds.includes(currentStep.id) ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span>Completed</span>
                      </>
                    ) : (
                      <>
                        <Circle className="w-4 h-4" />
                        <span>Mark Complete</span>
                      </>
                    )}
                  </button>
                </div>

                <AnnotatedStudioScreenshot
                  screenshotSrc={currentStep.screenshotSrc}
                  screenshotAlt={currentStep.title}
                  hotspots={JIT_CONTEXT_GUIDES[currentStep.contextId]?.hotspots || []}
                  initialHotspotNumber={currentStep.focusHotspotNumber}
                  onActionEvent={() =>
                    router.push(getFallbackHrefForContext(currentStep.contextId))
                  }
                />

                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                    Step-by-Step Instructions
                  </h4>
                  <div className="space-y-2">
                    {currentStep.instructions.map((inst, idx) => (
                      <div
                        key={idx}
                        className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/75 border border-slate-800/90"
                      >
                        <span className="w-5 h-5 rounded-full bg-cyan-500/15 border border-cyan-500/35 text-cyan-300 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                          {idx + 1}
                        </span>
                        <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                          {inst}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl bg-indigo-500/10 border border-indigo-500/25 p-3.5 flex items-start gap-2.5">
                  <Lightbulb className="w-4 h-4 text-indigo-300 shrink-0 mt-0.5" />
                  <p className="text-xs sm:text-sm text-indigo-100 leading-relaxed">
                    <strong className="text-indigo-300">Key Takeaway: </strong>
                    {currentStep.keyTakeaway}
                  </p>
                </div>

                <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={activeStepIdx === 0}
                    onClick={() => setActiveStepIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 text-slate-200 hover:bg-slate-700 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    <span>Previous</span>
                  </button>

                  <div className="flex flex-wrap items-center gap-2">
                    {(currentStep.tryActionHref || currentStep.tryActionEvent) && (
                      <Link
                        href={
                          currentStep.tryActionHref ||
                          getFallbackHrefForContext(currentStep.contextId)
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-cyan-500/30"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{currentStep.tryActionLabel}</span>
                      </Link>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (!completedStepIds.includes(currentStep.id)) {
                          toggleStepCompleted(currentStep.id)
                        }
                        if (activeStepIdx < activeTutorial.steps.length - 1) {
                          setActiveStepIdx((i) => i + 1)
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                    >
                      <span>
                        {activeStepIdx < activeTutorial.steps.length - 1
                          ? 'Complete & Next Step'
                          : 'Complete Course'}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: VISUAL SCREEN MAPS (CLEAN WORKFLOW REFERENCE — NO "JIT")   */}
        {/* ================================================================= */}
        {activeTab === 'screens' && (
          <div className="space-y-6">
            {/* Grouped Room Selector */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/65 p-4 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {SCREEN_MAP_GROUPS.map((group) => (
                  <div key={group.id} className="space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {group.label}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {group.contextIds.map((ctxId) => {
                        const guide = JIT_CONTEXT_GUIDES[ctxId]
                        if (!guide) return null
                        const isSelected = ctxId === selectedContextId
                        return (
                          <button
                            key={ctxId}
                            type="button"
                            onClick={() => {
                              setSelectedContextId(ctxId)
                              setFocusedScreenHotspot(undefined)
                            }}
                            className={cn(
                              'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all',
                              isSelected
                                ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/70'
                                : 'bg-slate-950/70 text-slate-400 border-slate-800 hover:text-white hover:border-slate-700'
                            )}
                          >
                            {guide.shortTitle}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left 8 Columns: Interactive Visual Screen Map or 7-Lang Video */}
              <div className="lg:col-span-8 rounded-2xl bg-slate-900/80 border border-slate-800 p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold text-cyan-400 uppercase tracking-wider">
                      {activeGuide.badge} · {activeGuide.estimatedTime}
                    </span>
                    <h2 className="text-lg sm:text-xl font-extrabold text-white mt-0.5">
                      {activeGuide.title}
                    </h2>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {JIT_CONTEXT_TO_FEATURE_ROOM[activeGuide.id] && (
                      <div className="inline-flex rounded-lg border border-slate-700 bg-slate-950 p-0.5 text-xs">
                        <button
                          type="button"
                          onClick={() => setScreenVisualMode('map')}
                          className={cn(
                            'px-2.5 py-1 rounded-md font-semibold transition-colors',
                            screenVisualMode === 'map'
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : 'text-slate-400 hover:text-white'
                          )}
                        >
                          Screen Map
                        </button>
                        <button
                          type="button"
                          onClick={() => setScreenVisualMode('video')}
                          className={cn(
                            'inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-semibold transition-colors',
                            screenVisualMode === 'video'
                              ? 'bg-cyan-500/20 text-cyan-300'
                              : 'text-slate-400 hover:text-white'
                          )}
                        >
                          <Film className="w-3.5 h-3.5" />
                          <span>7-Lang Video Tour</span>
                        </button>
                      </div>
                    )}
                    <Link
                      href={getFallbackHrefForContext(activeGuide.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-cyan-300 border border-slate-700 transition-colors"
                    >
                      <span>Open Room</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                  {activeGuide.summary}
                </p>

                {JIT_CONTEXT_TO_FEATURE_ROOM[activeGuide.id] &&
                screenVisualMode === 'video' ? (
                  <InsetRoomTourPlayer
                    roomId={JIT_CONTEXT_TO_FEATURE_ROOM[activeGuide.id]!}
                    roomLabel={activeGuide.shortTitle}
                    initialLocale={locale}
                  />
                ) : (
                  <AnnotatedStudioScreenshot
                    key={`${activeGuide.id}-${focusedScreenHotspot ?? 'default'}`}
                    screenshotSrc={activeGuide.screenshotSrc}
                    screenshotAlt={activeGuide.screenshotAlt}
                    hotspots={activeGuide.hotspots}
                    initialHotspotNumber={focusedScreenHotspot}
                    onActionEvent={() =>
                      router.push(getFallbackHrefForContext(activeGuide.id))
                    }
                  />
                )}
              </div>

              {/* Right 4 Columns: 60s Action Checklist + Credit Guardrail + Quick Fixes */}
              <div className="lg:col-span-4 space-y-4">
                <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-3">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                    <Zap className="w-3.5 h-3.5 text-cyan-400" />
                    <span>60-Second Action Checklist</span>
                  </h3>
                  <div className="space-y-2">
                    {activeGuide.quickSteps.map((step) => (
                      <div
                        key={step.id}
                        className="p-3 rounded-xl bg-slate-950/75 border border-slate-800/90"
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <span className="text-xs font-bold text-white">
                            {step.stepNumber}. {step.title}
                          </span>
                          {step.creditBadge && (
                            <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-semibold shrink-0">
                              {step.creditBadge}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400 leading-relaxed">
                          {step.description}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-emerald-950/25 border border-emerald-500/30 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-emerald-300 text-[11px] font-bold uppercase tracking-wider">
                    <Coins className="w-3.5 h-3.5" />
                    <span>{activeGuide.creditGuardrail.title}</span>
                  </div>
                  <p className="text-xs font-semibold text-white">
                    {activeGuide.creditGuardrail.typicalCost}
                  </p>
                  <p className="text-xs text-emerald-200/80 leading-relaxed">
                    {activeGuide.creditGuardrail.proSavingsRule}
                  </p>
                </div>

                <div className="rounded-2xl bg-slate-900/80 border border-slate-800 p-4 space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300 flex items-center gap-2">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                    <span>Common Questions</span>
                  </h3>
                  <div className="space-y-2">
                    {activeGuide.troubleshooting.map((t, i) => (
                      <div
                        key={i}
                        className="p-3 rounded-xl bg-slate-950/75 border border-slate-800/90"
                      >
                        <p className="text-xs font-bold text-slate-100 mb-1">{t.question}</p>
                        <p className="text-xs text-slate-400 leading-relaxed">{t.answer}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 4: CREATOR & VSP PLAYBOOKS (WITH VSP TOOLS + CALCULATOR LINK) */}
        {/* ================================================================= */}
        {activeTab === 'playbooks' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">
                  Creator &amp; White-Label VSP Playbooks
                </h2>
                <p className="text-xs sm:text-sm text-slate-400 mt-1">
                  Proven blueprints connecting SceneFlow’s Studio rooms, VSP management tools, and
                  live Unified Credit Calculator presets.
                </p>
              </div>

              <div
                role="group"
                aria-label="Filter playbooks"
                className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-1 self-start sm:self-auto"
              >
                {(
                  [
                    { id: 'all', label: `All (${CREATOR_PLAYBOOKS.length})` },
                    { id: 'creator', label: 'Creators' },
                    { id: 'vsp', label: 'White-Label VSP' },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setPlaybookFilter(item.id)}
                    className={cn(
                      'px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors',
                      playbookFilter === item.id
                        ? 'bg-cyan-500 text-slate-950'
                        : 'text-slate-400 hover:text-white'
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {filteredPlaybooks.map((playbook) => {
                const IconComp = PLAYBOOK_ICONS[playbook.iconName] || BookOpen
                const liveEstimate =
                  playbook.calculatorPreset.mode === 'production' &&
                  playbook.calculatorPreset.durationMinutes
                    ? estimateUnifiedProductionBudget({
                        durationMinutes: playbook.calculatorPreset.durationMinutes,
                        pipeline: playbook.calculatorPreset.pipeline ?? 'smart_4k_express',
                        pacingPreset: playbook.calculatorPreset.pacingPreset ?? 'standard_doc',
                        languages: playbook.calculatorPreset.languages ?? 1,
                        tierName: playbook.calculatorPreset.tierName ?? 'starter',
                      })
                    : null

                return (
                  <div
                    key={playbook.id}
                    className="rounded-2xl bg-slate-900/80 border border-slate-800 p-5 sm:p-6 flex flex-col justify-between space-y-5"
                  >
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <div
                            className={cn(
                              'w-10 h-10 rounded-xl border flex items-center justify-center shrink-0',
                              playbook.track === 'vsp'
                                ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                                : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                            )}
                          >
                            <IconComp className="w-5 h-5" />
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={cn(
                                  'text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md border',
                                  playbook.track === 'vsp'
                                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                                    : 'bg-cyan-500/10 text-cyan-300 border-cyan-500/30'
                                )}
                              >
                                {playbook.track === 'vsp' ? 'White-Label VSP' : 'Creator Track'}
                              </span>
                            </div>
                            <h3 className="text-base sm:text-lg font-bold text-white mt-1">
                              {playbook.persona}
                            </h3>
                            <span className="text-xs text-emerald-400 font-semibold">
                              {playbook.recommendedPlan}
                            </span>
                          </div>
                        </div>
                      </div>

                      <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                        {playbook.workflowSummary}
                      </p>

                      {/* Live Economics Badge Strip */}
                      {liveEstimate && (
                        <div className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-950/80 border border-slate-800 px-3.5 py-2.5 text-xs">
                          <span className="text-slate-400">Sample Scope:</span>
                          <span className="font-bold text-white tabular-nums">
                            {playbook.calculatorPreset.durationMinutes} min ·{' '}
                            {liveEstimate.totalCredits.toLocaleString()} cr (~$
                            {Math.round(liveEstimate.totalUsd)})
                          </span>
                          {playbook.calculatorPreset.clientRetailUsd && (
                            <span className="ml-auto text-emerald-300 font-bold tabular-nums">
                              Retail ${playbook.calculatorPreset.clientRetailUsd}
                            </span>
                          )}
                        </div>
                      )}

                      {/* VSP / Studio Management Tools Shortcut Strip */}
                      {playbook.managementTools && playbook.managementTools.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                            {playbook.track === 'vsp'
                              ? 'VSP Management Tools Used'
                              : 'Key Studio Workspaces'}
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {playbook.managementTools.map((tool) => (
                              <Link
                                key={tool.href + tool.label}
                                href={tool.href}
                                className="inline-flex items-center gap-1 rounded-lg bg-slate-950 hover:bg-slate-800 border border-slate-800 hover:border-cyan-500/40 px-2.5 py-1 text-[11px] font-semibold text-slate-300 hover:text-cyan-200 transition-colors"
                              >
                                <span>{tool.label}</span>
                                <ArrowUpRight className="w-3 h-3 text-slate-500" />
                              </Link>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Milestones */}
                      <div className="space-y-2.5">
                        {playbook.milestones.map((m, i) => (
                          <div
                            key={i}
                            className="p-3 rounded-xl bg-slate-950/75 border border-slate-800/90"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                              <span className="text-xs font-bold text-cyan-300">{m.phase}</span>
                              <span className="text-[11px] text-emerald-300 font-medium">
                                {m.creditTip}
                              </span>
                            </div>
                            <p className="text-xs text-slate-300 leading-relaxed">{m.action}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Footer Actions: Load in Credit Calculator + Launch Real Workspace */}
                    <div className="pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => openPlaybookInCalculator(playbook.calculatorPreset)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-cyan-200 border border-slate-700 transition-colors"
                      >
                        <Calculator className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Estimate in Calculator</span>
                      </button>

                      <Link
                        href={playbook.launchHref}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-cyan-500 hover:bg-cyan-400 text-slate-950 transition-colors"
                      >
                        <span>{playbook.launchLabel}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 5: UNIFIED CREDIT & MARGIN CALCULATOR                         */}
        {/* ================================================================= */}
        {activeTab === 'calculator' && (
          <AcademyCreditCalculator presetRequest={calculatorPresetRequest} />
        )}

        {/* ================================================================= */}
        {/* COMPACT FOOTER NAVIGATION                                         */}
        {/* ================================================================= */}
        <div className="mt-12 pt-6 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 hover:text-cyan-300 transition-colors"
            >
              <Home className="w-4 h-4" />
              <span>Command Center</span>
            </Link>
            <Link
              href="/dashboard/producer"
              className="inline-flex items-center gap-1.5 hover:text-cyan-300 transition-colors"
            >
              <Briefcase className="w-4 h-4" />
              <span>Producer &amp; Team</span>
            </Link>
            <Link
              href="/dashboard/settings/billing"
              className="inline-flex items-center gap-1.5 hover:text-cyan-300 transition-colors"
            >
              <Coins className="w-4 h-4" />
              <span>Plans &amp; Credit Vault</span>
            </Link>
            <Link
              href="/dashboard/settings/byok"
              className="inline-flex items-center gap-1.5 hover:text-cyan-300 transition-colors"
            >
              <Settings className="w-4 h-4" />
              <span>Vertex AI BYOK</span>
            </Link>
          </div>
          <a
            href="mailto:support@sceneflowai.studio"
            className="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 font-semibold"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Email Support</span>
          </a>
        </div>
      </div>
    </div>
  )
}
