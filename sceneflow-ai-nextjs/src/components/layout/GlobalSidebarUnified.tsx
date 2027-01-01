'use client'

import React, { useMemo, useState, useCallback, useEffect } from 'react'
import { usePathname, useParams } from 'next/navigation'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useCredits } from '@/contexts/CreditsContext'
import { fetchSubscriptionStatusCached } from '@/lib/billing/subscriptionStatusCache'
import { hasProducerTeamAccess } from '@/lib/billing/subscriptionAccess'
import { isAdminEmail } from '@/lib/adminUtils'
import { mainNav } from '../../config/nav/globalNav'
import { 
  getSidebarConfigForPath, 
  getProjectIdFromPath,
  type WorkflowSidebarConfig,
  type WorkflowStepStatus,
  type SectionVisibility,
} from '../../config/nav/sidebarConfig'
import { useStore } from '../../store/useStore'
import { cn } from '@/lib/utils'
import { 
  ChevronUp, 
  ChevronDown, 
  CheckCircle2, 
  Circle,
  Home,
  FolderOpen,
  Sparkles,
  CreditCard,
  Coins,
  Library,
  GraduationCap,
  Briefcase,
  PanelLeftClose,
  PanelLeft,
  // Icons for sections
  GitBranch,
  TrendingUp,
  Zap,
  // Icons for progress items
  Wrench,
  Lightbulb,
  FileText,
  ImageIcon,
  Music,
  Video,
  Film,
  // Icons for quick actions
  Bookmark,
  Play,
  BarChart3,
  Calculator,
  AlertTriangle,
  SlidersHorizontal,
  Settings,
  Save,
  Download,
  Share2,
  MessageSquare,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { ReviewScoresPanel, type ReviewScores, type AudienceReviewDetails } from './ReviewScoresPanel'
import { ProjectStatsPanel, type ProjectStats } from './ProjectStatsPanel'
import { WorkflowGuidePanel } from '../workflow/WorkflowGuidePanel'
import { NavigationWarningDialog } from '../workflow/NavigationWarningDialog'
import { type WorkflowStepStatus as GuideStepStatus } from '@/config/nav/workflowGuideConfig'
import type { SidebarProjectBudgetSummary } from '@/lib/credits/sceneBudgetTypes'

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  CheckCircle2,
  Circle,
  Wrench,
  Lightbulb,
  FileText,
  ImageIcon,
  Music,
  Video,
  Film,
  Bookmark,
  Play,
  BarChart3,
  Calculator,
  AlertTriangle,
  SlidersHorizontal,
  Settings,
  Save,
  Download,
  Share2,
  Sparkles,
  MessageSquare,
  Home,
  FolderOpen,
}

interface GlobalSidebarProps {
  children?: React.ReactNode
}

const SIDEBAR_VISIBILITY_KEY = 'sceneflow-unified-sidebar-visible'

export function GlobalSidebarUnified({ children }: GlobalSidebarProps) {
  const tNav = useTranslations('common.nav')
  const { data: session, status: authStatus } = useSession()
  const pathname = usePathname()
  const params = useParams() as Record<string, string>
  const currentProject = useStore(s => s.currentProject)
  const { credits: creditsData } = useCredits()

  // Producer & Team is only shown to users on plans that include Producer & Team features (Pro/Studio/Enterprise) or verified admins.
  const [canAccessProducerTeam, setCanAccessProducerTeam] = useState(false)

  useEffect(() => {
    if (authStatus !== 'authenticated' || !session?.user) {
      setCanAccessProducerTeam(false)
      return
    }
    if (isAdminEmail(session.user.email)) {
      setCanAccessProducerTeam(true)
      return
    }
    let cancelled = false
    const userKey = session.user.id || session.user.email || '__current__'
    void fetchSubscriptionStatusCached({ userKey }).then((payload) => {
      if (cancelled || !payload?.success) return
      const allowed = hasProducerTeamAccess({
        subscriptionStatus: payload.subscription?.status ?? null,
        tierName: payload.subscription?.tier?.name ?? null,
        collaborationSeats: payload.subscription?.tier?.collaboration_seats ?? null,
        isAdmin: Boolean(payload.isAdmin),
      })
      setCanAccessProducerTeam(allowed)
    })
    return () => {
      cancelled = true
    }
  }, [authStatus, session?.user])
  
  // Read sidebar data from store (populated by workflow pages)
  const sidebarData = useStore(s => s.sidebarData)
  const {
    reviewScores,
    audienceReviewDetails,
    projectStats,
    projectBudgetSummary,
    progressData,
    quickActionHandlers,
    isGeneratingReviews,
  } = sidebarData
  
  // Get sidebar config based on current path
  const config = useMemo(() => getSidebarConfigForPath(pathname), [pathname])
  const isVisionProduction = pathname.includes('/dashboard/workflow/vision/')
  const projectId = useMemo(
    () =>
      getProjectIdFromPath(pathname) ||
      (typeof params?.projectId === 'string' ? params.projectId : undefined) ||
      currentProject?.id ||
      null,
    [pathname, params?.projectId, currentProject?.id]
  )
  
  // Section toggle state - initialize and sync from config defaults across route phases
  const [sectionsOpen, setSectionsOpen] = useState<Record<keyof SectionVisibility, boolean>>({
    workflow: config.sectionDefaults.workflow,
    workflowGuide: config.sectionDefaults.workflowGuide,
    proTips: config.sectionDefaults.proTips,
    progress: config.sectionDefaults.progress,
    quickActions: config.sectionDefaults.quickActions,
    reviewScores: config.sectionDefaults.reviewScores,
    voiceSelector: config.sectionDefaults.voiceSelector ?? false,
    screeningRoom: config.sectionDefaults.screeningRoom,
    projectStats: config.sectionDefaults.projectStats,
    credits: config.sectionDefaults.credits,
  })

  useEffect(() => {
    setSectionsOpen({
      workflow: config.sectionDefaults.workflow,
      workflowGuide: config.sectionDefaults.workflowGuide,
      proTips: config.sectionDefaults.proTips,
      progress: config.sectionDefaults.progress,
      quickActions: config.sectionDefaults.quickActions,
      reviewScores: config.sectionDefaults.reviewScores,
      voiceSelector: config.sectionDefaults.voiceSelector ?? false,
      screeningRoom: config.sectionDefaults.screeningRoom,
      projectStats: config.sectionDefaults.projectStats,
      credits: config.sectionDefaults.credits,
    })
  }, [config.phase])
  
  const toggleSection = useCallback((section: keyof SectionVisibility) => {
    setSectionsOpen(prev => ({ ...prev, [section]: !prev[section] }))
  }, [])

  // Blueprint + Final Cut guide step status - updated via custom events from workflow pages
  const [workflowGuideStatus, setWorkflowGuideStatus] = useState<Record<string, GuideStepStatus>>({})

  // Navigation warning dialog state for backward navigation
  const [showNavigationWarning, setShowNavigationWarning] = useState(false)
  const [navigationTarget, setNavigationTarget] = useState<{ href: string; label: string }>({ href: '', label: '' })

  /** Whole left rail hidden → main uses full width (persisted when user toggles). */
  const [sidebarVisible, setSidebarVisible] = useState(true)

  const persistSidebarVisibility = useCallback((visible: boolean) => {
    setSidebarVisible(visible)
    try {
      localStorage.setItem(SIDEBAR_VISIBILITY_KEY, visible ? '1' : '0')
    } catch {
      /* ignore */
    }
  }, [])

  useEffect(() => {
    try {
      const raw = localStorage.getItem(SIDEBAR_VISIBILITY_KEY)
      if (raw === '1') {
        setSidebarVisible(true)
      } else if (raw === '0') {
        setSidebarVisible(false)
      } else if (pathname.includes('/workflow/vision/')) {
        setSidebarVisible(false)
      } else {
        setSidebarVisible(true)
      }
    } catch {
      /* ignore */
    }
  }, [pathname])

  // Determine if currently in Production phase (Vision page)
  const isInProductionPhase = pathname.includes('/workflow/vision/')

  // Listen for workflow guide status updates (Blueprint, Final Cut, …)
  useEffect(() => {
    const handleStatusUpdate = (e: CustomEvent<Record<string, GuideStepStatus>>) => {
      setWorkflowGuideStatus(prev => ({ ...prev, ...e.detail }))
    }
    window.addEventListener('blueprint:guide-status' as any, handleStatusUpdate)
    window.addEventListener('final-cut:guide-status' as any, handleStatusUpdate)
    window.addEventListener('premiere:guide-status' as any, handleStatusUpdate)
    return () => {
      window.removeEventListener('blueprint:guide-status' as any, handleStatusUpdate)
      window.removeEventListener('final-cut:guide-status' as any, handleStatusUpdate)
      window.removeEventListener('premiere:guide-status' as any, handleStatusUpdate)
    }
  }, [])

  // Lightweight project budget telemetry fallback for non-Vision project pages
  // (Vision/ScriptPanel pushes richer scene-level & calibrated telemetry into Zustand).
  const [fallbackBudgetSummary, setFallbackBudgetSummary] =
    useState<SidebarProjectBudgetSummary | null>(null)

  useEffect(() => {
    if (!projectId) {
      setFallbackBudgetSummary(null)
      return
    }
    if (projectBudgetSummary && projectBudgetSummary.projectId === projectId) {
      return
    }
    let cancelled = false
    const loadBudget = () => {
      void fetch(`/api/projects/${projectId}/budget`)
        .then(async (res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (cancelled || !body?.success) return
          const creditsUsed = Number(body.creditsUsed || 0)
          const creditsBudget = Number(body.creditsBudget || 0)
          if (creditsUsed <= 0 && creditsBudget <= 0) {
            setFallbackBudgetSummary(null)
            return
          }
          const forecastTotal = Math.max(creditsUsed, creditsBudget)
          const varianceCredits = creditsBudget > 0 ? forecastTotal - creditsBudget : 0
          const status: SidebarProjectBudgetSummary['status'] =
            creditsBudget > 0 && creditsUsed > creditsBudget
              ? 'over-budget'
              : creditsBudget > 0 && creditsUsed >= creditsBudget * 0.85
                ? 'near-limit'
                : 'on-track'
          setFallbackBudgetSummary({
            projectId,
            creditsUsed,
            creditsBudget,
            forecastTotal,
            varianceCredits,
            status,
            calibrationAvailable: false,
            completedScenes: 0,
            totalScenes: 0,
            activeScene: null,
          })
        })
        .catch(() => {})
    }
    loadBudget()
    const onProjectUpdated = () => loadBudget()
    window.addEventListener('project-updated', onProjectUpdated)
    return () => {
      cancelled = true
      window.removeEventListener('project-updated', onProjectUpdated)
    }
  }, [projectId, projectBudgetSummary])

  const activeBudgetSummary = useMemo<SidebarProjectBudgetSummary | null>(() => {
    if (!projectId) return null
    if (projectBudgetSummary && projectBudgetSummary.projectId === projectId) {
      return projectBudgetSummary
    }
    if (fallbackBudgetSummary && fallbackBudgetSummary.projectId === projectId) {
      return fallbackBudgetSummary
    }
    return null
  }, [projectId, projectBudgetSummary, fallbackBudgetSummary])

  const handleOpenBudgetManager = useCallback(
    (tab?: 'rollup' | 'savings' | 'plan') => {
      if (quickActionHandlers['open-budget-manager']) {
        quickActionHandlers['open-budget-manager']()
      }
      window.dispatchEvent(
        new CustomEvent('sceneflow:open-budget-manager', {
          detail: { tab: tab ?? 'rollup' },
        })
      )
    },
    [quickActionHandlers]
  )

  // Handle quick action clicks
  const handleQuickAction = useCallback((actionId: string, action: 'navigate' | 'event' | 'callback', eventName?: string, href?: string) => {
    if (action === 'navigate' && href) {
      // Navigation is handled by Link component
      return
    }
    if (action === 'event' && eventName) {
      const event = new CustomEvent(eventName)
      window.dispatchEvent(event)
    }
    // Call registered handler from store if available
    if (quickActionHandlers[actionId]) {
      quickActionHandlers[actionId]()
    }
  }, [quickActionHandlers])

  // Get status classes for workflow step
  const getWorkflowStepClasses = (status: WorkflowStepStatus) => {
    switch (status) {
      case 'completed':
        return {
          container: 'text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800',
          dot: 'bg-green-500',
          dotIcon: 'text-white',
        }
      case 'current':
        return {
          container: 'bg-sf-primary/10 text-sf-primary font-medium',
          dot: 'bg-sf-primary animate-pulse',
          dotIcon: null,
        }
      case 'upcoming':
        return {
          container: 'text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800',
          dot: 'bg-gray-300 dark:bg-gray-600',
          dotIcon: 'text-gray-400 dark:text-gray-500',
        }
      case 'locked':
        return {
          container: 'text-gray-400 dark:text-gray-500 opacity-60 cursor-not-allowed',
          dot: 'bg-gray-300 dark:bg-gray-600',
          dotIcon: 'text-gray-400 dark:text-gray-500',
        }
    }
  }

  // Build progress items with computed completion status for Blueprint
  const progressItems = useMemo(() => {
    if (config.phase === 'blueprint') {
      const meta = currentProject?.metadata as Record<string, unknown> | undefined
      const variants = (meta?.treatmentVariants as unknown[]) ?? []
      const ar = meta?.blueprintAudienceResonance as { analysis?: { overallScore?: number } } | undefined
      const audienceDef = meta?.audienceDefinition as { profile?: { primaryAudience?: string } } | undefined
      const arScore = ar?.analysis?.overallScore ?? null
      const hasBlueprint = variants.length > 0
      const hasAudience = !!(
        audienceDef?.updatedAt ||
        (meta?.blueprintAudienceResonance as { audienceDefinition?: { updatedAt?: string } } | undefined)
          ?.audienceDefinition?.updatedAt
      )
      const hasAR = arScore !== null
      const atTarget = arScore !== null && arScore >= 80
      return [
        { id: 'blueprint-generated', label: 'Blueprint Generated', icon: 'CheckCircle2', isComplete: hasBlueprint },
        { id: 'audience-saved', label: 'Target Audience Saved', icon: 'Users', isComplete: hasAudience },
        { id: 'ar-analyzed', label: 'Audience Resonance', icon: 'Radar', isComplete: hasAR, value: arScore !== null ? `${arScore}/100` : undefined },
        { id: 'ar-target', label: 'Score 80+', icon: 'Target', isComplete: atTarget },
      ]
    }
    if (config.phase === 'production' && progressData) {
      return [
        { id: 'film-treatment', label: 'Film Treatment', icon: 'CheckCircle2', isComplete: progressData.hasFilmTreatment },
        { id: 'screenplay', label: 'Screenplay', icon: 'CheckCircle2', isComplete: progressData.hasScreenplay, value: progressData.sceneCount ? `${progressData.sceneCount} scenes` : undefined },
        { id: 'references', label: 'References', icon: 'ImageIcon', isComplete: (progressData.refLibraryCount || 0) > 0, value: progressData.refLibraryCount },
        { id: 'scene-images', label: 'Scene Images', icon: 'ImageIcon', isComplete: progressData.imageProgress === 100, progress: progressData.imageProgress },
        { id: 'audio', label: 'Audio', icon: 'Music', isComplete: progressData.audioProgress === 100, progress: progressData.audioProgress },
        { id: 'video-export', label: 'Video Export', icon: 'Video', isComplete: false, badge: 'Soon' },
      ]
    }
    if (config.phase === 'final-cut') {
      const meta = currentProject?.metadata as Record<string, unknown> | undefined
      const exported = !!(meta?.exportedVideoUrl as string | undefined)?.trim()
      const finalCut = meta?.finalCut as { perSceneOverrides?: Record<string, unknown> } | undefined
      const hasAssembly = !!finalCut
      const vision = meta?.visionPhase as { production?: { scenes?: unknown[] } } | undefined
      const sceneCount = vision?.production?.scenes?.length ?? 0
      return [
        { id: 'streams-ready', label: 'Streams ready', icon: 'Video', isComplete: sceneCount > 0, value: sceneCount ? `${sceneCount} scenes` : undefined },
        { id: 'assembly', label: 'Assembly configured', icon: 'Film', isComplete: hasAssembly },
        { id: 'export', label: 'Master exported', icon: 'Download', isComplete: exported },
      ]
    }
    if (config.phase === 'premiere') {
      const meta = currentProject?.metadata as Record<string, unknown> | undefined
      const exported = !!(meta?.exportedVideoUrl as string | undefined)?.trim()
      return [
        { id: 'master-ready', label: 'Master ready', icon: 'Film', isComplete: exported },
        { id: 'screenings', label: 'Screenings', icon: 'Play', isComplete: false },
        { id: 'published', label: 'Published', icon: 'Download', isComplete: false },
      ]
    }
    return config.progressItems || []
  }, [config.phase, config.progressItems, currentProject?.metadata, progressData])

  return (
    <div className="flex relative w-full min-h-[calc(100dvh-4rem)] lg:h-[calc(100dvh-4rem)] lg:overflow-hidden">
      <aside
        className={cn(
          'hidden lg:block shrink-0 border-slate-800 bg-slate-950/95 h-full min-h-0 z-30 relative overflow-hidden transition-[width] duration-200 ease-out',
          sidebarVisible ? 'w-64 border-r' : 'w-0 border-transparent'
        )}
        aria-hidden={!sidebarVisible}
      >
        <div
          data-vision-scroll-panel
          className={cn(
            'w-64 h-full min-h-0 overflow-y-auto custom-scrollbar flex flex-col transition-opacity duration-200',
            sidebarVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          )}
        >
          <div className="flex items-center justify-end gap-1 px-2 py-1.5 border-b border-slate-800">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-slate-400 hover:text-white"
              onClick={() => persistSidebarVisibility(false)}
              aria-label={tNav('hideSidebar')}
              title={tNav('hideSidebarTitle')}
            >
              <PanelLeftClose className="h-4 w-4" aria-hidden />
            </Button>
          </div>
          {/* Main Navigation */}
          <div className="p-3 border-b border-slate-800">
            <nav className="space-y-1">
              {mainNav.map(item => (
                <Link
                  key={item.key}
                  href={item.href}
                  onClick={
                    item.key === 'start' && pathname === item.href
                      ? () => window.dispatchEvent(new CustomEvent('blueprint:generate-treatment'))
                      : undefined
                  }
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors',
                    pathname === item.href
                      ? 'bg-cyan-500/15 text-white border border-cyan-500/25'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                  )}
                >
                  {item.key === 'dashboard' && <Home className="w-4 h-4 text-amber-400" />}
                  {item.key === 'projects' && <FolderOpen className="w-4 h-4 text-amber-300" />}
                  {item.key === 'series' && <Library className="w-4 h-4 text-amber-400" />}
                  {item.key === 'start' && <Sparkles className="w-4 h-4 text-cyan-400" />}
                  <span>{tNav(item.labelKey)}</span>
                </Link>
              ))}
              {canAccessProducerTeam && (
                <Link
                  href="/dashboard/producer"
                  className={cn(
                    'flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors',
                    pathname?.startsWith('/dashboard/producer') ||
                      pathname?.startsWith('/dashboard/clients') ||
                      pathname?.startsWith('/dashboard/settings/producer')
                      ? 'bg-cyan-500/15 text-white border border-cyan-500/25'
                      : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                  )}
                >
                  <Briefcase className="w-4 h-4 text-indigo-400" />
                  <span>{tNav.has('producerTeam') ? tNav('producerTeam') : 'Producer & Team'}</span>
                </Link>
              )}
              <Link
                href="/dashboard/help"
                className={cn(
                  'flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors',
                  pathname?.startsWith('/dashboard/help')
                    ? 'bg-cyan-500/15 text-white border border-cyan-500/25'
                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-100 border border-transparent'
                )}
              >
                <GraduationCap className="w-4 h-4 text-emerald-400" />
                <span>{tNav.has('studioAcademy') ? tNav('studioAcademy') : 'Studio Academy'}</span>
              </Link>
            </nav>
          </div>

          {/* Workflow Steps - Vertical Stepper */}
          {config.showWorkflowStepper && config.sectionVisibility.workflow && config.workflowSteps && (
            <div className="p-4 border-b border-slate-800">
              <button
                onClick={() => toggleSection('workflow')}
                className="flex items-center justify-between w-full text-sm font-medium text-slate-400 mb-3 hover:text-slate-200 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <GitBranch className="w-4 h-4 text-cyan-400" />
                  <span>{tNav('workflow')}</span>
                </div>
                {sectionsOpen.workflow ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {sectionsOpen.workflow && (
                <div className="relative">
                  {/* Vertical connector line aligned to 14px dot center inside px-3 (12px + 7px = 19px) */}
                  <div className="absolute start-[18px] top-4 bottom-4 w-0.5 bg-gradient-to-b from-slate-700 via-cyan-500/70 to-slate-700" />
                  <nav className="space-y-0 relative">
                    {config.workflowSteps.map(step => {
                      const status = typeof step.status === 'function' ? step.status(projectId || '') : step.status
                      const href = typeof step.href === 'function' ? step.href(projectId || '') : step.href
                      const classes = getWorkflowStepClasses(status)
                      const stepLabel = step.labelKey ? tNav(step.labelKey) : step.label
                      const stepBadge = step.badgeKey
                        ? tNav(step.badgeKey)
                        : step.badge
                      
                      const stepContent = (
                        <>
                          <div className={cn('w-[14px] h-[14px] rounded-full border-2 border-white dark:border-gray-900 shadow-sm flex items-center justify-center z-10', classes.dot)}>
                            {status === 'completed' && <CheckCircle2 className="w-2.5 h-2.5 text-white" />}
                            {status === 'upcoming' && <Circle className={cn('w-2.5 h-2.5', classes.dotIcon)} />}
                            {status === 'locked' && <Circle className={cn('w-2.5 h-2.5', classes.dotIcon)} />}
                          </div>
                          <span className="group-hover:text-gray-700 dark:group-hover:text-gray-200">{stepLabel}</span>
                          {stepBadge && (
                            <span className="ml-auto text-[10px] bg-sf-primary/20 px-1.5 py-0.5 rounded">{stepBadge}</span>
                          )}
                        </>
                      )
                      
                      if (status === 'locked') {
                        return (
                          <div
                            key={step.id}
                            className={cn('flex items-center gap-3 px-3 py-2 text-sm rounded-lg', classes.container)}
                          >
                            {stepContent}
                          </div>
                        )
                      }

                      // Check if this is backward navigation from Production to Blueprint
                      const isBackwardNavigation = isInProductionPhase && step.id === 'blueprint'
                      
                      if (isBackwardNavigation) {
                        return (
                          <button
                            key={step.id}
                            onClick={() => {
                              setNavigationTarget({ href, label: stepLabel })
                              setShowNavigationWarning(true)
                            }}
                            className={cn('flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors group w-full text-left', classes.container)}
                          >
                            {stepContent}
                          </button>
                        )
                      }
                      
                      return (
                        <Link
                          key={step.id}
                          href={href}
                          prefetch={false}
                          className={cn('flex items-center gap-3 px-3 py-2 text-sm rounded-lg transition-colors group', classes.container)}
                        >
                          {stepContent}
                        </Link>
                      )
                    })}
                  </nav>
                </div>
              )}
            </div>
          )}

          {/* Workflow Guide Section */}
          {config.sectionVisibility.workflowGuide && (
            <WorkflowGuidePanel
              phase={config.phase}
              isOpen={sectionsOpen.workflowGuide}
              onToggle={() => toggleSection('workflowGuide')}
              externalStatus={workflowGuideStatus}
            />
          )}

          {/* Review Scores Section */}
          {config.sectionVisibility.reviewScores && (
            <ReviewScoresPanel
              scores={reviewScores || { director: null, audience: null }}
              reviewDetails={audienceReviewDetails}
              isOpen={sectionsOpen.reviewScores}
              onToggle={() => toggleSection('reviewScores')}
              isGenerating={isGeneratingReviews}
            />
          )}

          {/* Credits Section - Always at bottom, pushed by flex-grow spacer */}
          <div className="flex-grow" />
          {config.sectionVisibility.credits && (
            <div className="p-4 border-t border-gray-200 dark:border-gray-700 mt-auto">
              <button
                onClick={() => toggleSection('credits')}
                className="flex items-center justify-between w-full text-sm font-medium text-gray-600 dark:text-gray-400 mb-3 hover:text-gray-700 dark:hover:text-gray-300 transition-colors"
              >
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-emerald-500" />
                  <span>{tNav('credits')}</span>
                </div>
                {sectionsOpen.credits ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
              {sectionsOpen.credits && (
                <div className="space-y-2.5">
                  {/* Project Cost vs Planned Budget Telemetry (when inside a project) */}
                  {activeBudgetSummary && (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => handleOpenBudgetManager('rollup')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          handleOpenBudgetManager('rollup')
                        }
                      }}
                      title={`Project Spend: ${activeBudgetSummary.creditsUsed.toLocaleString()} cr (~$${(activeBudgetSummary.creditsUsed * 0.01).toFixed(2)}) · Plan: ${(activeBudgetSummary.creditsBudget || activeBudgetSummary.forecastTotal).toLocaleString()} cr (~$${((activeBudgetSummary.creditsBudget || activeBudgetSummary.forecastTotal) * 0.01).toFixed(2)})`}
                      className={cn(
                        'rounded-lg p-3 border transition-colors cursor-pointer space-y-2 text-left',
                        activeBudgetSummary.status === 'over-budget'
                          ? 'bg-rose-500/10 border-rose-500/30 hover:border-rose-400/50'
                          : activeBudgetSummary.status === 'near-limit'
                            ? 'bg-amber-500/10 border-amber-500/30 hover:border-amber-400/50'
                            : 'bg-cyan-500/10 border-cyan-500/25 hover:border-cyan-400/50'
                      )}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Calculator className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
                          <span className="text-[11px] font-semibold text-gray-800 dark:text-gray-200 truncate">
                            Project Budget
                          </span>
                        </div>
                        <span
                          className={cn(
                            'text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0',
                            activeBudgetSummary.status === 'over-budget'
                              ? 'bg-rose-500/20 text-rose-300'
                              : activeBudgetSummary.status === 'near-limit'
                                ? 'bg-amber-500/20 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                          )}
                        >
                          {activeBudgetSummary.status === 'over-budget'
                            ? `+${Math.max(1, activeBudgetSummary.varianceCredits).toLocaleString()} cr`
                            : activeBudgetSummary.status === 'near-limit'
                              ? 'Near Cap'
                              : 'On Track'}
                        </span>
                      </div>

                      {/* 2-segment Spend + Forecast bar */}
                      {(() => {
                        const budgetCap =
                          activeBudgetSummary.creditsBudget > 0
                            ? activeBudgetSummary.creditsBudget
                            : Math.max(1, activeBudgetSummary.forecastTotal)
                        const barMax = Math.max(
                          budgetCap,
                          activeBudgetSummary.forecastTotal,
                          activeBudgetSummary.creditsUsed,
                          1
                        )
                        const actualPct = Math.min(
                          100,
                          Math.round((activeBudgetSummary.creditsUsed / barMax) * 100)
                        )
                        const forecastRemaining = Math.max(
                          0,
                          activeBudgetSummary.forecastTotal - activeBudgetSummary.creditsUsed
                        )
                        const remainingPct = Math.min(
                          100 - actualPct,
                          Math.round((forecastRemaining / barMax) * 100)
                        )
                        const budgetMarkerPct =
                          activeBudgetSummary.creditsBudget > 0 &&
                          activeBudgetSummary.forecastTotal > activeBudgetSummary.creditsBudget
                            ? Math.min(
                                98,
                                Math.round((activeBudgetSummary.creditsBudget / barMax) * 100)
                              )
                            : null

                        return (
                          <div className="space-y-1">
                            <div className="relative h-1.5 w-full rounded-full bg-slate-800/80 overflow-hidden flex">
                              <div
                                className={cn(
                                  'h-full transition-all',
                                  activeBudgetSummary.status === 'over-budget'
                                    ? 'bg-rose-400'
                                    : activeBudgetSummary.status === 'near-limit'
                                      ? 'bg-amber-400'
                                      : 'bg-cyan-400'
                                )}
                                style={{ width: `${actualPct}%` }}
                              />
                              {remainingPct > 0 && (
                                <div
                                  className="h-full bg-cyan-400/25 transition-all"
                                  style={{ width: `${remainingPct}%` }}
                                />
                              )}
                              {budgetMarkerPct !== null && (
                                <div
                                  className="absolute top-0 bottom-0 w-0.5 bg-white/80"
                                  style={{ left: `${budgetMarkerPct}%` }}
                                  title={`Budget cap: ${activeBudgetSummary.creditsBudget.toLocaleString()} cr`}
                                />
                              )}
                            </div>

                            <div className="flex items-baseline justify-between text-[11px] tabular-nums">
                              <span className="text-gray-600 dark:text-gray-300">
                                <span className="font-semibold text-white">
                                  {activeBudgetSummary.creditsUsed.toLocaleString()}
                                </span>
                                <span className="text-gray-400">
                                  {' / '}
                                  {(activeBudgetSummary.creditsBudget > 0
                                    ? activeBudgetSummary.creditsBudget
                                    : activeBudgetSummary.forecastTotal
                                  ).toLocaleString()}{' '}
                                  cr
                                </span>
                              </span>
                              {activeBudgetSummary.forecastTotal > 0 &&
                                activeBudgetSummary.creditsBudget > 0 &&
                                activeBudgetSummary.forecastTotal !== activeBudgetSummary.creditsBudget && (
                                  <span
                                    className={cn(
                                      'text-[10px]',
                                      activeBudgetSummary.varianceCredits > 0
                                        ? 'text-amber-300'
                                        : 'text-gray-400'
                                    )}
                                    title={`Estimated at Completion: ${activeBudgetSummary.forecastTotal.toLocaleString()} cr (~$${(activeBudgetSummary.forecastTotal * 0.01).toFixed(2)})`}
                                  >
                                    EAC {activeBudgetSummary.forecastTotal.toLocaleString()}
                                  </span>
                                )}
                            </div>
                          </div>
                        )
                      })()}

                      {/* Active Scene Sub-Budget Telemetry */}
                      {activeBudgetSummary.activeScene && (
                        <div className="pt-2 border-t border-slate-700/60 space-y-1">
                          <div className="flex items-center justify-between gap-1 text-[10px]">
                            <span className="text-gray-300 font-medium truncate">
                              Scene {activeBudgetSummary.activeScene.sceneNumber} Sub-Budget
                            </span>
                            <span
                              className={cn(
                                'tabular-nums font-semibold shrink-0',
                                activeBudgetSummary.activeScene.status === 'over_budget'
                                  ? 'text-rose-300'
                                  : activeBudgetSummary.activeScene.status === 'near_limit'
                                    ? 'text-amber-300'
                                    : 'text-cyan-300'
                              )}
                            >
                              {activeBudgetSummary.activeScene.actualCredits.toLocaleString()} /{' '}
                              {activeBudgetSummary.activeScene.subBudgetCredits.toLocaleString()} cr
                            </span>
                          </div>
                          {activeBudgetSummary.activeScene.retakeCredits > 0 && (
                            <div className="flex items-center justify-between text-[10px] text-amber-300/90">
                              <span>
                                {activeBudgetSummary.activeScene.retakeCount} retake
                                {activeBudgetSummary.activeScene.retakeCount === 1 ? '' : 's'}
                              </span>
                              <span className="tabular-nums">
                                +{activeBudgetSummary.activeScene.retakeCredits.toLocaleString()} cr
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Calibration CTA when empirical data threshold met */}
                      {activeBudgetSummary.calibrationAvailable && (
                        <div className="pt-1.5 border-t border-slate-700/60 flex items-center justify-between text-[10px] text-cyan-300 font-medium">
                          <span className="flex items-center gap-1">
                            <SlidersHorizontal className="w-3 h-3" />
                            Calibrate ({activeBudgetSummary.completedScenes}/{activeBudgetSummary.totalScenes} scenes)
                          </span>
                          <span>→</span>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Account Wallet Balance (clearly distinct from Project Budget) */}
                  <div
                    className="bg-gradient-to-br from-emerald-500/10 to-emerald-600/5 dark:from-emerald-500/20 dark:to-emerald-600/10 rounded-lg p-3 border border-emerald-200/50 dark:border-emerald-500/20"
                    title={
                      creditsData?.total_credits != null
                        ? `Account credit wallet: ${creditsData.total_credits.toLocaleString()} cr (~$${(creditsData.total_credits * 0.01).toFixed(2)})`
                        : undefined
                    }
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Coins className="w-4 h-4 text-emerald-500" />
                        <span className="text-xs text-emerald-600 dark:text-emerald-400 font-medium">
                          {activeBudgetSummary ? 'Wallet Balance' : tNav('balance')}
                        </span>
                      </div>
                      <span className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {creditsData?.total_credits?.toLocaleString() ?? '—'}
                      </span>
                    </div>
                  </div>
                  <Link
                    href="/dashboard/settings/billing"
                    className="flex items-center gap-2 px-3 py-1.5 text-xs rounded-lg border border-gray-200 dark:border-gray-700 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors w-full justify-center"
                  >
                    <CreditCard className="w-3 h-3" />
                    <span>{tNav('buyCredits')}</span>
                  </Link>
                </div>
              )}
            </div>
          )}
        </div>
      </aside>

      {!sidebarVisible && (
        <button
          type="button"
          onClick={() => persistSidebarVisibility(true)}
          className="hidden lg:flex absolute left-2 top-3 z-[35] h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-white text-gray-600 shadow-md transition-colors hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800"
          aria-label={tNav('showSidebar')}
          title={tNav('showSidebarTitle')}
        >
          <PanelLeft className="h-4 w-4" aria-hidden />
        </button>
      )}

      <main
        id="main-content"
        className={cn(
          'flex-1 min-w-0 relative bg-slate-950',
          isVisionProduction
            ? 'min-h-0 h-full overflow-hidden flex flex-col'
            : 'overflow-y-auto overflow-x-hidden',
          !sidebarVisible && 'w-full'
        )}
      >
        {isVisionProduction ? (
          <div className="flex-1 min-h-0 h-full flex flex-col overflow-hidden">
            {children}
          </div>
        ) : (
          children
        )}
      </main>

      {/* Navigation Warning Dialog for backward navigation */}
      <NavigationWarningDialog
        open={showNavigationWarning}
        onOpenChange={setShowNavigationWarning}
        targetHref={navigationTarget.href}
        targetLabel={navigationTarget.label}
      />
    </div>
  )
}

export default GlobalSidebarUnified
