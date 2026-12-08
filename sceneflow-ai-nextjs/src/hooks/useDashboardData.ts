'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { computeDashboardProjectStats } from '@/lib/dashboardStats'
import { normalizeWorkflowStep, WORKFLOW_STEP_LABELS } from '@/constants/workflowSteps'
import { fetchSubscriptionStatusCached } from '@/lib/billing/subscriptionStatusCache'
import {
  getActiveWorkspaceOwnerId,
  subscribeActiveWorkspace,
} from '@/lib/producer/activeWorkspaceClient'
import { isDemoProjectId } from '@/lib/demo/demoProjectIds'

// Types for dashboard data
export interface DashboardCredits {
  total_credits: number
  addon_credits: number
  subscription_credits: number
  subscription_expires_at: string | null
}

export interface DashboardSubscription {
  tier: {
    id: string
    name: string
    display_name: string
    included_credits_monthly: number
  } | null
  status: string | null
  monthlyCredits: number
}

export interface DashboardProject {
  id: string
  title: string
  description: string
  currentStep: string
  progress: number
  status: string
  createdAt: string
  updatedAt: string
  completedSteps: string[]
  metadata: Record<string, any>
  genre?: string
}

export interface DashboardSeries {
  id: string
  title: string
  logline?: string
  genre?: string
  status: 'draft' | 'active' | 'completed' | 'archived'
  episodeCount: number
  maxEpisodes?: number
  startedCount: number
  completedCount: number
  updatedAt: string
  metadata?: Record<string, any>
}

export interface DashboardStats {
  totalProjects: number
  activeProjects: number
  archivedProjects: number
  completedProjects: number
  inProduction: number
  totalSeries: number
  byPhase: Record<string, number>
}

export interface DashboardData {
  credits: DashboardCredits | null
  subscription: DashboardSubscription | null
  userFirstName: string | null
  projects: DashboardProject[]
  recentProjects: DashboardProject[]
  pinnedProject: DashboardProject | null
  recentSeries: DashboardSeries[]
  stats: DashboardStats | null
  isLoading: boolean
  error: string | null
  refresh: () => Promise<void>
}

export function useDashboardData(options?: { pinnedProjectId?: string | null }): DashboardData {
  const pinnedProjectId = options?.pinnedProjectId || null
  const { data: session, status: authStatus } = useSession()
  const [credits, setCredits] = useState<DashboardCredits | null>(null)
  const [subscription, setSubscription] = useState<DashboardSubscription | null>(null)
  const [userFirstName, setUserFirstName] = useState<string | null>(null)
  const [projects, setProjects] = useState<DashboardProject[]>([])
  const [recentProjects, setRecentProjects] = useState<DashboardProject[]>([])
  const [pinnedProject, setPinnedProject] = useState<DashboardProject | null>(null)
  const [recentSeries, setRecentSeries] = useState<DashboardSeries[]>([])
  const [stats, setStats] = useState<DashboardStats | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [activeWorkspaceOwnerId, setActiveWorkspaceOwnerId] = useState<string>(() =>
    getActiveWorkspaceOwnerId()
  )
  const summaryBackfillTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const summaryBackfillRetriesRef = useRef(0)

  useEffect(() => {
    return () => {
      if (summaryBackfillTimerRef.current) {
        clearTimeout(summaryBackfillTimerRef.current)
      }
    }
  }, [])

  useEffect(() => {
    setActiveWorkspaceOwnerId(getActiveWorkspaceOwnerId())
    return subscribeActiveWorkspace((nextScope) => {
      setActiveWorkspaceOwnerId(nextScope)
    })
  }, [])

  const fetchDashboardData = useCallback(async (forceSubscriptionRefresh = false) => {
    if (authStatus !== 'authenticated' || !session?.user?.id) {
      setIsLoading(false)
      return
    }

    try {
      setError(null)
      
      // Fetch dashboard resources in parallel while reusing the deduplicated
      // /api/subscription/status cache (which already returns both subscription
      // and credit breakdown, avoiding duplicate /api/user/credits + /api/subscription/status hits).
      const userId = session.user.id
      const projectParams = new URLSearchParams({
        userId,
        pageSize: '24',
        summary: '1',
        status: 'all',
      })
      const seriesParams = new URLSearchParams({
        userId,
        pageSize: '6',
        summary: '1',
      })
      if (activeWorkspaceOwnerId && activeWorkspaceOwnerId !== 'all') {
        projectParams.set('workspaceOwnerId', activeWorkspaceOwnerId)
        seriesParams.set('workspaceOwnerId', activeWorkspaceOwnerId)
      }

      const projectsUrl = `/api/projects?${projectParams.toString()}`
      const [subStatusData, initialProjectsRes, seriesRes] = await Promise.all([
        fetchSubscriptionStatusCached({
          userKey: userId,
          force: forceSubscriptionRefresh,
        }),
        fetch(projectsUrl),
        fetch(`/api/series?${seriesParams.toString()}`),
      ])

      // Auto-retry projects once on transient 503 (e.g. cold Cloud SQL handshake)
      let projectsRes = initialProjectsRes
      if (projectsRes.status === 503) {
        await new Promise((resolve) => setTimeout(resolve, 2500))
        projectsRes = await fetch(projectsUrl)
      }

      // Parse subscription & credits from the single cached status payload
      if (subStatusData?.success) {
        if (subStatusData.profile?.first_name?.trim()) {
          setUserFirstName(subStatusData.profile.first_name.trim())
        }
        if (subStatusData.credits) {
          setCredits({
            total_credits: subStatusData.credits.total_credits || 0,
            addon_credits: subStatusData.credits.addon_credits || 0,
            subscription_credits: subStatusData.credits.subscription_credits || 0,
            subscription_expires_at: subStatusData.credits.subscription_expires_at || null,
          })
        }
        setSubscription({
          tier: subStatusData.subscription?.tier || null,
          status: subStatusData.subscription?.status || null,
          monthlyCredits:
            subStatusData.subscription?.monthlyCredits ||
            subStatusData.subscription?.tier?.included_credits_monthly ||
            0,
        })
      }

      let totalSeries = 0
      if (seriesRes.ok) {
        const seriesData = await seriesRes.json()
        if (seriesData.success) {
          if (typeof seriesData.total === 'number') {
            totalSeries = seriesData.total
          }
          if (Array.isArray(seriesData.series)) {
            const activeSeries = (seriesData.series as DashboardSeries[])
              .filter((s) => s.status !== 'archived')
              .sort(
                (a, b) =>
                  new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
              )
            setRecentSeries(activeSeries.slice(0, 5))
          }
        }
      }

      // Parse projects
      if (projectsRes.ok) {
        const data = await projectsRes.json()
        if (data.success && Array.isArray(data.projects)) {
          // Defensively exclude any sandbox UUIDs so Dashboard only tracks real production projects
          const allProjects = (data.projects as DashboardProject[]).filter(
            (p) => !isDemoProjectId(p.id)
          )
          const sorted = [...allProjects].sort(
            (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
          )
          const activeSorted = sorted.filter((p) => p.status !== 'archived')
          const projectStats = computeDashboardProjectStats(allProjects, data.total)

          setProjects(activeSorted)
          setRecentProjects(activeSorted.slice(0, 6))
          setStats({
            totalProjects: projectStats.total,
            activeProjects: projectStats.active,
            archivedProjects: projectStats.archived,
            completedProjects: projectStats.completed,
            inProduction: projectStats.inProduction,
            totalSeries,
            byPhase: projectStats.byPhase,
          })

          // If the user pinned a project outside the top-24 most recently updated
          // projects, fetch its lightweight summary so Dashboard always honors the pin.
          if (pinnedProjectId && !isDemoProjectId(pinnedProjectId)) {
            const inTop = activeSorted.find((p) => p.id === pinnedProjectId)
            if (inTop) {
              setPinnedProject(inTop)
            } else {
              try {
                const pinnedRes = await fetch(
                  `/api/projects?id=${encodeURIComponent(pinnedProjectId)}&summary=1`
                )
                if (pinnedRes.ok) {
                  const pinnedData = await pinnedRes.json()
                  if (
                    pinnedData?.success &&
                    pinnedData?.project &&
                    pinnedData.project.status !== 'archived' &&
                    !isDemoProjectId(pinnedData.project.id)
                  ) {
                    setPinnedProject(pinnedData.project as DashboardProject)
                  } else {
                    setPinnedProject(null)
                  }
                } else {
                  setPinnedProject(null)
                }
              } catch {
                setPinnedProject(null)
              }
            }
          } else {
            setPinnedProject(null)
          }

          if (summaryBackfillTimerRef.current) {
            clearTimeout(summaryBackfillTimerRef.current)
            summaryBackfillTimerRef.current = null
          }
          if (data.summariesPending && summaryBackfillRetriesRef.current < 5) {
            summaryBackfillRetriesRef.current += 1
            summaryBackfillTimerRef.current = setTimeout(() => {
              void fetchDashboardData()
            }, 2000)
          } else if (!data.summariesPending) {
            summaryBackfillRetriesRef.current = 0
          }
        } else {
          setError(data.error || 'Unable to load projects')
        }
      } else {
        const errBody = await projectsRes.json().catch(() => null)
        setError(errBody?.error || 'Unable to load projects right now')
        setStats((prev) =>
          prev
            ? { ...prev, totalSeries }
            : {
                totalProjects: 0,
                activeProjects: 0,
                archivedProjects: 0,
                completedProjects: 0,
                inProduction: 0,
                totalSeries,
                byPhase: {},
              }
        )
      }
    } catch (err: any) {
      console.error('[useDashboardData] Error:', err)
      setError(err.message || 'Failed to load dashboard data')
    } finally {
      setIsLoading(false)
    }
  }, [session?.user?.id, authStatus, activeWorkspaceOwnerId, pinnedProjectId])

  // Initial fetch
  useEffect(() => {
    if (authStatus === 'authenticated') {
      fetchDashboardData()
    } else if (authStatus === 'unauthenticated') {
      setIsLoading(false)
    }
  }, [authStatus, fetchDashboardData])

  // Poll every 60 seconds when tab is visible
  useEffect(() => {
    if (authStatus !== 'authenticated') return
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        fetchDashboardData()
      }
    }, 60000)
    return () => clearInterval(interval)
  }, [authStatus, fetchDashboardData])

  return {
    credits,
    subscription,
    userFirstName,
    projects,
    recentProjects,
    pinnedProject,
    recentSeries,
    stats,
    isLoading,
    error,
    refresh: fetchDashboardData,
  }
}

// Helper to format relative time
export function formatRelativeTime(dateString: string): string {
  const now = new Date()
  const date = new Date(dateString)
  const diffMs = now.getTime() - date.getTime()
  const diffMins = Math.floor(diffMs / 60000)
  const diffHours = Math.floor(diffMins / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffMins < 1) return 'Just now'
  if (diffMins < 60) return `${diffMins}m ago`
  if (diffHours < 24) return `${diffHours}h ago`
  if (diffDays < 7) return `${diffDays}d ago`
  if (diffDays < 30) return `${Math.floor(diffDays / 7)}w ago`
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// Helper to map project step to phase name (canonical workflow labels)
export function getPhaseDisplayName(currentStep: string): string {
  const step = normalizeWorkflowStep(currentStep)
  return WORKFLOW_STEP_LABELS[step] || currentStep
}

export function getStepNumber(currentStep: string): number {
  const normalized = normalizeWorkflowStep(currentStep)
  return normalized === 'blueprint' ? 1 : 2
}

export function getTotalSteps(): number {
  return 2
}
