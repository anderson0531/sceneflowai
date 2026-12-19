'use client'

import React, { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import {
  AlertTriangle,
  Archive,
  BarChart3,
  Bot,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Loader2,
  Mail,
  Play,
  PlusCircle,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react'
import { ProductPageHeader, ProductPageShell, ProductEmptyState } from '@/components/product'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import {
  getActiveWorkspaceOwnerId,
  subscribeActiveWorkspace,
} from '@/lib/producer/activeWorkspaceClient'
import {
  formatStorageBytes,
  type BlueprintFunnelItem,
  type BlueprintFunnelSummary,
  type ClientCrmRecord,
  type PmScorecardRow,
} from '@/lib/producer/agencyOps'
import { toast } from 'sonner'

export const dynamic = 'force-dynamic'

interface StorageProjectRow {
  id: string
  title: string
  status: string
  stage: string
  storageBytes: number
  purgeableDraftCount: number
  estimatedReclaimableBytes: number
  clientUploadsBytes: number
  storagePurgedAt: string | null
  updatedAt: string | null
}

interface AgencyOpsPayload {
  tierName: string
  totalProjects: number
  slaSummary: {
    overdueCount: number
    dueSoonCount: number
    waitingStaleCount: number
    deliveredCount: number
    totalRevenueUsd: number
    totalCreditsUsed: number
  }
  clients: ClientCrmRecord[]
  blueprintFunnel?: BlueprintFunnelSummary
  pmScorecard: PmScorecardRow[]
  unassignedActiveCount: number
  storageSummary: {
    totalStorageBytes: number
    tierStorageCapBytes: number
    storageUtilizationPct: number
    totalReclaimableBytes: number
    projects: StorageProjectRow[]
  }
}

interface ProductionQueueItem {
  jobId: string
  projectId: string
  projectTitle: string
  customerName: string | null
  status: string
  progress: number
  stage: string | null
  lastSubtitle: string | null
  awaitingCheckpoint: {
    type: string
    title: string
    description: string
    budgetCapCredits?: number
  } | null
  qaFlaggedCount: number
  creditsUsed: number
  creditBudgetCap: number | null
  budgetUtilizationPct: number | null
  updatedAt: string
}

export default function AgencyClientsOpsPage() {
  const { status: authStatus } = useSession()
  const [activeTab, setActiveTab] = useState<
    'clients' | 'funnel' | 'queue' | 'scorecard' | 'storage'
  >('clients')
  const [workspaceOwnerId, setWorkspaceOwnerId] = useState<string>('all')
  const [data, setData] = useState<AgencyOpsPayload | null>(null)
  const [loading, setLoading] = useState(true)
  const [queueItems, setQueueItems] = useState<ProductionQueueItem[]>([])
  const [queueSummary, setQueueSummary] = useState({
    activeCount: 0,
    awaitingCheckpointCount: 0,
    qaExceptionsTotal: 0,
  })
  const [queueActionJobId, setQueueActionJobId] = useState<string | null>(null)
  const [clientSearch, setClientSearch] = useState('')
  const [expandedClientKey, setExpandedClientKey] = useState<string | null>(null)
  const [purgingProjectId, setPurgingProjectId] = useState<string | null>(null)
  const [funnelActionProjectId, setFunnelActionProjectId] = useState<string | null>(null)

  useEffect(() => {
    setWorkspaceOwnerId(getActiveWorkspaceOwnerId())
    return subscribeActiveWorkspace((next) => setWorkspaceOwnerId(next))
  }, [])

  const loadOps = useCallback(async () => {
    setLoading(true)
    try {
      const qs = new URLSearchParams()
      if (workspaceOwnerId && workspaceOwnerId !== 'all') {
        qs.set('workspaceOwnerId', workspaceOwnerId)
      }
      const url = qs.toString() ? `/api/producer/ops?${qs}` : '/api/producer/ops'
      const queueUrl = qs.toString()
        ? `/api/producer/production-queue?${qs}`
        : '/api/producer/production-queue'
      const [res, queueRes] = await Promise.all([fetch(url), fetch(queueUrl).catch(() => null)])
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to load agency operations')
      }
      setData(json as AgencyOpsPayload)
      if (queueRes && queueRes.ok) {
        const qJson = await queueRes.json().catch(() => null)
        if (qJson?.success) {
          setQueueItems(Array.isArray(qJson.items) ? qJson.items : [])
          if (qJson.summary) setQueueSummary(qJson.summary)
        }
      }
    } catch (err) {
      console.error('[AgencyClientsOpsPage] load error:', err)
      toast.error(err instanceof Error ? err.message : 'Failed to load Agency Ops')
    } finally {
      setLoading(false)
    }
  }, [workspaceOwnerId])

  useEffect(() => {
    if (authStatus === 'authenticated') {
      void loadOps()
    } else if (authStatus === 'unauthenticated') {
      setLoading(false)
    }
  }, [authStatus, loadOps])

  const filteredClients = useMemo(() => {
    const list = data?.clients || []
    const q = clientSearch.trim().toLowerCase()
    if (!q) return list
    return list.filter(
      (c) =>
        c.displayName.toLowerCase().includes(q) ||
        (c.email && c.email.toLowerCase().includes(q)) ||
        c.primaryLocale.toLowerCase().includes(q) ||
        c.verticals.some((v) => v.toLowerCase().includes(q))
    )
  }, [data?.clients, clientSearch])

  const handlePurgeDrafts = async (project: StorageProjectRow, archiveProject: boolean) => {
    setPurgingProjectId(project.id)
    try {
      const res = await fetch(`/api/projects/${encodeURIComponent(project.id)}/purge-drafts`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          archiveProject,
          purgeRawClientUploads: project.clientUploadsBytes > 0,
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Purge failed')
      }
      const reclaimedLabel = formatStorageBytes(json.estimatedBytesReclaimed || 0)
      toast.success(
        archiveProject
          ? `Archived "${project.title}" & purged ${json.removedTakeCount} draft take(s) (~${reclaimedLabel} reclaimed)`
          : `Purged ${json.removedTakeCount} draft take(s) on "${project.title}" (~${reclaimedLabel} reclaimed)`
      )
      await loadOps()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not purge draft intermediates')
    } finally {
      setPurgingProjectId(null)
    }
  }

  const handleFunnelAction = async (
    item: BlueprintFunnelItem,
    action: 'send_nudge' | 'grant_iteration_pack'
  ) => {
    setFunnelActionProjectId(item.projectId)
    try {
      const res = await fetch('/api/producer/ops/blueprint-nudge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectId: item.projectId, action }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Action failed')
      }
      if (action === 'grant_iteration_pack') {
        toast.success(`Granted +3 Blueprint iterations to ${item.customerName}`)
      } else {
        toast.success(`Follow-up reminder sent to ${item.customerEmail || item.customerName}`)
      }
      await loadOps()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to process Blueprint action')
    } finally {
      setFunnelActionProjectId(null)
    }
  }

  return (
    <ProductPageShell>
      <ProductPageHeader
        icon={<BarChart3 className="h-6 w-6" />}
        title="Clients & Agency Operations"
        subtitle="Client CRM directory, PM workload & margin scorecard, SLA aging alerts, and Continuity Vault storage hygiene."
        accent="product"
        primaryAction={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/dashboard/projects">
              <Button variant="secondary" className="border border-gray-700 flex items-center gap-2">
                <FolderOpen className="w-4 h-4 text-cyan-400" />
                Projects &amp; Kanban
              </Button>
            </Link>
            <Link href="/dashboard/producer">
              <Button variant="primary" className="flex items-center gap-2">
                <Briefcase className="w-4 h-4" />
                Producer &amp; Team
              </Button>
            </Link>
          </div>
        }
      />

      {/* Top Agency KPI Strip */}
      {data && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-6">
          <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-gray-400">Clients</div>
            <div className="mt-1 text-2xl font-bold text-white tabular-nums">
              {data.clients.length}
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              {data.totalProjects} total projects
            </div>
          </div>

          <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-gray-400">SLA Alerts</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span
                className={`text-2xl font-bold tabular-nums ${
                  data.slaSummary.overdueCount > 0 ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {data.slaSummary.overdueCount}
              </span>
              <span className="text-xs text-gray-400">overdue</span>
            </div>
            <div className="text-[11px] text-amber-300/90 mt-0.5">
              {data.slaSummary.waitingStaleCount} client idle &gt;48h · {data.slaSummary.dueSoonCount}{' '}
              due soon
            </div>
          </div>

          <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-gray-400">Client Revenue</div>
            <div className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
              ${data.slaSummary.totalRevenueUsd.toLocaleString()}
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              {data.slaSummary.totalCreditsUsed.toLocaleString()} credits burned
            </div>
          </div>

          <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-4">
            <div className="text-[11px] uppercase tracking-wider text-gray-400">Active PM Team</div>
            <div className="mt-1 text-2xl font-bold text-indigo-300 tabular-nums">
              {data.pmScorecard.length}
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              {data.unassignedActiveCount} unassigned active
            </div>
          </div>

          <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-4 col-span-2 lg:col-span-1">
            <div className="text-[11px] uppercase tracking-wider text-gray-400">Vault Storage</div>
            <div className="mt-1 text-xl font-bold text-cyan-300 tabular-nums">
              {formatStorageBytes(data.storageSummary.totalStorageBytes)}
            </div>
            <div className="text-[11px] text-gray-500 mt-0.5">
              of {formatStorageBytes(data.storageSummary.tierStorageCapBytes)} (
              {data.storageSummary.storageUtilizationPct}%)
            </div>
          </div>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="mb-5 inline-flex flex-wrap items-center gap-1.5 rounded-xl border border-gray-800 bg-gray-900/80 p-1">
        <button
          type="button"
          onClick={() => setActiveTab('clients')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all ${
            activeTab === 'clients'
              ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/35'
              : 'text-gray-400 hover:text-gray-200 border border-transparent'
          }`}
        >
          <Briefcase className="w-3.5 h-3.5" />
          Client CRM Directory
          {data && (
            <span className="rounded-full bg-gray-800 px-1.5 py-0.5 text-[10px]">
              {data.clients.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('funnel')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all ${
            activeTab === 'funnel'
              ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35'
              : 'text-gray-400 hover:text-gray-200 border border-transparent'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          Blueprint Funnel
          {data?.blueprintFunnel && (
            <span className="rounded-full bg-gray-800 px-1.5 py-0.5 text-[10px]">
              {data.blueprintFunnel.totalSelfServeCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('queue')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all ${
            activeTab === 'queue'
              ? 'bg-purple-500/20 text-purple-200 border border-purple-500/35'
              : 'text-gray-400 hover:text-gray-200 border border-transparent'
          }`}
        >
          <Bot className="w-3.5 h-3.5" />
          Production Queue
          {(queueSummary.activeCount > 0 || queueSummary.awaitingCheckpointCount > 0) && (
            <span className="rounded-full bg-purple-500/30 text-purple-100 px-1.5 py-0.5 text-[10px]">
              {queueSummary.awaitingCheckpointCount > 0
                ? `${queueSummary.awaitingCheckpointCount} paused`
                : `${queueSummary.activeCount} live`}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('scorecard')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all ${
            activeTab === 'scorecard'
              ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/35'
              : 'text-gray-400 hover:text-gray-200 border border-transparent'
          }`}
        >
          <TrendingUp className="w-3.5 h-3.5" />
          PM Workload &amp; Margin Scorecard
          {data && (
            <span className="rounded-full bg-gray-800 px-1.5 py-0.5 text-[10px]">
              {data.pmScorecard.length}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('storage')}
          className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition-all ${
            activeTab === 'storage'
              ? 'bg-purple-500/20 text-purple-200 border border-purple-500/35'
              : 'text-gray-400 hover:text-gray-200 border border-transparent'
          }`}
        >
          <HardDrive className="w-3.5 h-3.5" />
          Storage Hygiene &amp; Draft Purge
        </button>
      </div>

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-24 rounded-xl border border-gray-800 bg-gray-900/60 animate-pulse"
            />
          ))}
        </div>
      ) : !data ? (
        <ProductEmptyState
          icon={<Briefcase className="w-8 h-8 text-gray-400" />}
          title="Sign in to view Agency Operations"
          description="Manage client orders, PM margins, SLA aging alerts, and vault storage."
          actionLabel="Go to Projects"
          onAction={() => {
            window.location.href = '/dashboard/projects'
          }}
        />
      ) : activeTab === 'clients' ? (
        /* TAB 1: CLIENT CRM DIRECTORY */
        <div className="space-y-4">
          <div className="relative max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" />
            <Input
              value={clientSearch}
              onChange={(e) => setClientSearch(e.target.value)}
              placeholder="Search clients by name, email, locale, or vertical…"
              className="pl-10 bg-gray-900 border-gray-800 text-white"
            />
          </div>

          {filteredClients.length === 0 ? (
            <ProductEmptyState
              icon={<Users className="w-8 h-8 text-gray-400" />}
              title="No client records yet"
              description="Create a white-label Client Intake link in Producer Hub to start tracking clients, revenue, and repeat orders here."
              actionLabel="Open Producer Hub"
              onAction={() => {
                window.location.href = '/dashboard/producer'
              }}
            />
          ) : (
            <div className="space-y-3">
              {filteredClients.map((client) => {
                const expanded = expandedClientKey === client.clientKey
                return (
                  <div
                    key={client.clientKey}
                    className="rounded-xl border border-gray-800 bg-gray-900/70 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedClientKey(expanded ? null : client.clientKey)
                      }
                      className="w-full px-5 py-4 text-left flex flex-wrap items-center justify-between gap-4 hover:bg-gray-800/40 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            {client.displayName}
                          </span>
                          <span className="rounded bg-gray-800 px-1.5 py-0.5 text-[10px] text-cyan-300 uppercase">
                            {client.primaryLocale}
                          </span>
                          {client.overdueProjects > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-950/60 border border-red-500/40 px-2 py-0.5 text-[10px] text-red-300">
                              <AlertTriangle className="w-3 h-3" />
                              {client.overdueProjects} overdue
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-gray-400 mt-0.5">
                          {client.email || 'No email captured'} · {client.activeProjects} active ·{' '}
                          {client.completedProjects} delivered
                          {client.verticals.length > 0
                            ? ` · ${client.verticals.join(', ')}`
                            : ''}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-5 text-xs tabular-nums">
                        <div className="text-right">
                          <div className="text-gray-400 text-[10px] uppercase">Revenue</div>
                          <div className="font-semibold text-emerald-300">
                            ${client.totalRevenueUsd.toLocaleString()}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-gray-400 text-[10px] uppercase">Credits</div>
                          <div className="font-semibold text-gray-200">
                            {client.totalCreditsUsed.toLocaleString()}
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-gray-400 text-[10px] uppercase">Est. Margin</div>
                          <div className="font-semibold text-cyan-300">
                            {client.grossMarginPct !== null ? `${client.grossMarginPct}%` : '—'}
                          </div>
                        </div>
                      </div>
                    </button>

                    {expanded && (
                      <div className="border-t border-gray-800 bg-gray-950/60 px-5 py-3 space-y-2">
                        {client.projects.map((p) => (
                          <div
                            key={p.id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-800/80 bg-gray-900/60 px-3 py-2 text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <Link
                                href={`/dashboard/studio/${p.id}`}
                                className="font-medium text-white hover:text-cyan-300 truncate"
                              >
                                {p.title}
                              </Link>
                              <span className="rounded bg-gray-800 px-1.5 py-0.5 text-[10px] text-gray-300 capitalize">
                                {p.stage.replace('_', ' ')}
                              </span>
                              <span
                                className={`rounded-full px-2 py-0.5 text-[10px] ${
                                  p.slaLevel === 'overdue'
                                    ? 'bg-red-950/60 text-red-300'
                                    : p.slaLevel === 'delivered'
                                      ? 'bg-emerald-950/60 text-emerald-300'
                                      : 'bg-gray-800 text-gray-300'
                                }`}
                              >
                                {p.slaBadgeLabel}
                              </span>
                            </div>
                            <div className="flex items-center gap-3 text-[11px] text-gray-400">
                              {p.clientPriceUsd > 0 && (
                                <span className="text-emerald-300">
                                  ${p.clientPriceUsd.toLocaleString()}
                                </span>
                              )}
                              <span>{p.creditsUsed.toLocaleString()} cr</span>
                              {p.screeningRoomUrl && (
                                <a
                                  href={p.screeningRoomUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 text-cyan-400 hover:text-cyan-300"
                                >
                                  Vault Link
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      ) : activeTab === 'funnel' ? (
        /* TAB 2: SELF-SERVE BLUEPRINT PASS CONVERSION FUNNEL */
        <div className="space-y-4">
          {data.blueprintFunnel && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-4">
                <div className="text-[11px] uppercase tracking-wider text-emerald-300">
                  Approved — Ready to Quote
                </div>
                <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                  {data.blueprintFunnel.approvedReadyToQuoteCount}
                </div>
                <div className="text-[11px] text-emerald-200/80 mt-0.5">
                  PM auto-routed on approval
                </div>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-4">
                <div className="text-[11px] uppercase tracking-wider text-amber-300">
                  Rounds Exhausted
                </div>
                <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                  {data.blueprintFunnel.roundsExhaustedCount}
                </div>
                <div className="text-[11px] text-amber-200/80 mt-0.5">
                  High-intent upsell / close
                </div>
              </div>
              <div className="rounded-xl border border-red-500/30 bg-red-950/20 p-4">
                <div className="text-[11px] uppercase tracking-wider text-red-300">
                  Unapproved Stale
                </div>
                <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                  {data.blueprintFunnel.stale48hCount + data.blueprintFunnel.stale7dCount}
                </div>
                <div className="text-[11px] text-red-200/80 mt-0.5">
                  {data.blueprintFunnel.stale7dCount} idle 7d+ · {data.blueprintFunnel.stale48hCount}{' '}
                  idle 48h+
                </div>
              </div>
              <div className="rounded-xl border border-cyan-500/30 bg-cyan-950/20 p-4">
                <div className="text-[11px] uppercase tracking-wider text-cyan-300">
                  Active Self-Serve
                </div>
                <div className="mt-1 text-2xl font-bold text-white tabular-nums">
                  {data.blueprintFunnel.iteratingCount + data.blueprintFunnel.intakeIncompleteCount}
                </div>
                <div className="text-[11px] text-cyan-200/80 mt-0.5">
                  Zero human PM hours used
                </div>
              </div>
              <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-4 col-span-2 lg:col-span-1">
                <div className="text-[11px] uppercase tracking-wider text-purple-300">
                  Automated Pass Revenue
                </div>
                <div className="mt-1 text-2xl font-bold text-emerald-300 tabular-nums">
                  ${data.blueprintFunnel.automatedBlueprintRevenueUsd.toLocaleString()}
                </div>
                <div className="text-[11px] text-purple-200/80 mt-0.5">
                  Blueprint Passes + Iteration Packs
                </div>
              </div>
            </div>
          )}

          {!data.blueprintFunnel || data.blueprintFunnel.items.length === 0 ? (
            <ProductEmptyState
              icon={<Sparkles className="w-8 h-8 text-gray-400" />}
              title="No active Blueprint Pass leads yet"
              description="Share a white-label Intake link to start capturing self-serve Blueprint Pass revenue and monitoring unapproved Blueprints here."
              actionLabel="Open Producer Hub"
              onAction={() => {
                window.location.href = '/dashboard/producer'
              }}
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-gray-800 bg-gray-900/70">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-gray-800 bg-gray-950/70 text-[11px] uppercase tracking-wider text-gray-400">
                  <tr>
                    <th className="px-4 py-3">Client / Project</th>
                    <th className="px-4 py-3">Funnel Status</th>
                    <th className="px-4 py-3">Iterations &amp; Family Notes</th>
                    <th className="px-4 py-3">Auto Revenue</th>
                    <th className="px-4 py-3 text-right">Conversion Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/80">
                  {data.blueprintFunnel.items.map((item) => {
                    const busy = funnelActionProjectId === item.projectId
                    const badgeClass =
                      item.bucket === 'approved_ready_to_quote'
                        ? 'bg-emerald-950/70 border border-emerald-500/40 text-emerald-300'
                        : item.bucket === 'rounds_exhausted'
                          ? 'bg-amber-950/70 border border-amber-500/40 text-amber-300'
                          : item.bucket === 'stale_7d'
                            ? 'bg-red-950/70 border border-red-500/40 text-red-300'
                            : item.bucket === 'stale_48h'
                              ? 'bg-orange-950/70 border border-orange-500/40 text-orange-300'
                              : 'bg-cyan-950/60 border border-cyan-500/30 text-cyan-200'
                    return (
                      <tr key={item.projectId} className="hover:bg-gray-800/40">
                        <td className="px-4 py-3">
                          <Link
                            href={`/dashboard/studio/${item.projectId}`}
                            className="font-semibold text-white hover:text-cyan-300 block"
                          >
                            {item.title}
                          </Link>
                          <div className="text-[11px] text-gray-400 mt-0.5">
                            {item.customerName}
                            {item.customerEmail ? ` · ${item.customerEmail}` : ''} ·{' '}
                            <span className="uppercase text-cyan-300">{item.locale}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}>
                            {item.bucketLabel}
                          </span>
                          {item.lastNudgeSentAt && (
                            <div className="text-[10px] text-gray-500 mt-1">
                              Nudged {new Date(item.lastNudgeSentAt).toLocaleDateString()}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-gray-200">
                          <div>
                            {item.roundsUsed} / {item.maxBlueprintRevisions} revisions
                            {item.extraIterationPacksPurchased > 0 && (
                              <span className="ml-1.5 text-[10px] text-amber-300">
                                (+{item.extraIterationPacksPurchased} pack)
                              </span>
                            )}
                          </div>
                          {item.guestFeedbackCount > 0 && (
                            <div className="text-[11px] text-purple-300 mt-0.5">
                              {item.guestFeedbackCount} family/team note(s)
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums font-semibold text-emerald-300">
                          ${item.blueprintPassRevenueUsd.toLocaleString()}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex flex-wrap items-center justify-end gap-2">
                            {item.blueprintShareUrl && item.customerEmail && item.bucket !== 'approved_ready_to_quote' && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleFunnelAction(item, 'send_nudge')}
                                className="h-7 px-2.5 text-[11px] border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/20"
                              >
                                <Mail className="w-3 h-3 mr-1" />
                                Send Nudge
                              </Button>
                            )}
                            {item.blueprintShareToken && item.bucket !== 'approved_ready_to_quote' && (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={busy}
                                onClick={() => void handleFunnelAction(item, 'grant_iteration_pack')}
                                className="h-7 px-2.5 text-[11px] border-amber-500/40 text-amber-200 hover:bg-amber-500/20"
                              >
                                <PlusCircle className="w-3 h-3 mr-1" />
                                +3 Iterations
                              </Button>
                            )}
                            <Link href={`/dashboard/studio/${item.projectId}`}>
                              <Button
                                size="sm"
                                variant="secondary"
                                className="h-7 px-2.5 text-[11px] border border-gray-700"
                              >
                                Open Studio
                              </Button>
                            </Link>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : activeTab === 'scorecard' ? (
        /* TAB 2: PM WORKLOAD & MARGIN SCORECARD */
        <div className="space-y-4">
          {data.unassignedActiveCount > 0 && (
            <div className="rounded-xl border border-amber-500/35 bg-amber-950/25 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
              <span className="inline-flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <strong>{data.unassignedActiveCount}</strong> active project(s) currently have no
                assigned Project Manager.
              </span>
              <Link
                href="/dashboard/projects"
                className="text-amber-100 underline underline-offset-2 hover:text-white"
              >
                Assign PMs on Projects Board →
              </Link>
            </div>
          )}

          {data.pmScorecard.length === 0 ? (
            <ProductEmptyState
              icon={<Users className="w-8 h-8 text-gray-400" />}
              title="No team members yet"
              description="Invite Project Managers or QA Reviewers in Producer Hub to monitor workload, turnaround times, credit utilization, and gross margins."
              actionLabel="Invite Team Members"
              onAction={() => {
                window.location.href = '/dashboard/producer'
              }}
            />
          ) : (
            <div className="overflow-x-auto rounded-xl border border-gray-800 bg-gray-900/70">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-gray-800 bg-gray-950/70 text-[11px] uppercase tracking-wider text-gray-400">
                  <tr>
                    <th className="px-4 py-3">Team Member</th>
                    <th className="px-4 py-3">Active / Done</th>
                    <th className="px-4 py-3">SLA &amp; Action</th>
                    <th className="px-4 py-3">Monthly Credit Burn</th>
                    <th className="px-4 py-3">Revenue / Est. Margin</th>
                    <th className="px-4 py-3">Avg Turnaround</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/80">
                  {data.pmScorecard.map((pm) => (
                    <tr key={pm.memberId} className="hover:bg-gray-800/40">
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">{pm.memberEmail}</div>
                        <div className="text-[11px] text-gray-400 capitalize">
                          {pm.role.replace('_', ' ')} · {pm.status}
                        </div>
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span className="text-cyan-300 font-semibold">{pm.activeProjectCount}</span>{' '}
                        active ·{' '}
                        <span className="text-emerald-300 font-semibold">
                          {pm.completedProjectCount}
                        </span>{' '}
                        done
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {pm.overdueProjectCount > 0 ? (
                          <span className="text-red-400 font-semibold">
                            {pm.overdueProjectCount} overdue
                          </span>
                        ) : (
                          <span className="text-emerald-400">0 overdue</span>
                        )}
                        {pm.actionRequiredCount > 0 && (
                          <span className="ml-2 text-amber-300">
                            · {pm.actionRequiredCount} action req
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="tabular-nums text-gray-200">
                          {pm.creditsUsedMonth.toLocaleString()}
                          {pm.monthlyCreditLimit
                            ? ` / ${pm.monthlyCreditLimit.toLocaleString()} cr`
                            : ' cr (No cap)'}
                        </div>
                        {pm.creditUtilizationPct !== null && (
                          <div className="mt-1 w-32 h-1.5 rounded-full bg-gray-800 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                pm.creditUtilizationPct >= 85
                                  ? 'bg-red-500'
                                  : pm.creditUtilizationPct >= 65
                                    ? 'bg-amber-400'
                                    : 'bg-cyan-400'
                              }`}
                              style={{ width: `${pm.creditUtilizationPct}%` }}
                            />
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        <span className="text-emerald-300 font-semibold">
                          ${pm.assignedRevenueUsd.toLocaleString()}
                        </span>
                        <span className="ml-2 text-gray-400">
                          {pm.estimatedMarginPct !== null ? `(${pm.estimatedMarginPct}% GM)` : ''}
                        </span>
                      </td>
                      <td className="px-4 py-3 tabular-nums text-gray-200">
                        {pm.avgTurnaroundDays !== null ? `${pm.avgTurnaroundDays} days` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        /* TAB 3: STORAGE HYGIENE & 1-CLICK DRAFT PURGE */
        <div className="space-y-4">
          <div className="rounded-xl border border-purple-500/30 bg-purple-950/20 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <HardDrive className="w-4 h-4 text-purple-400" />
                  Continuity Vault Storage Footprint ({data.tierName.toUpperCase()} Plan)
                </h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  Archive &amp; Purge keeps your final rendered masters, active takes, Blueprint
                  JSON, and Continuity Bible while reclaiming superseded candidate video takes and
                  raw client staging uploads.
                </p>
              </div>
              <div className="text-right tabular-nums">
                <div className="text-lg font-bold text-white">
                  {formatStorageBytes(data.storageSummary.totalStorageBytes)} /{' '}
                  {formatStorageBytes(data.storageSummary.tierStorageCapBytes)}
                </div>
                <div className="text-xs text-purple-300">
                  ~{formatStorageBytes(data.storageSummary.totalReclaimableBytes)} reclaimable from
                  draft intermediates
                </div>
              </div>
            </div>
            <div className="w-full h-2.5 rounded-full bg-gray-900 overflow-hidden border border-gray-800">
              <div
                className={`h-full rounded-full transition-all ${
                  data.storageSummary.storageUtilizationPct >= 85
                    ? 'bg-red-500'
                    : data.storageSummary.storageUtilizationPct >= 65
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-cyan-400 to-purple-500'
                }`}
                style={{ width: `${Math.max(2, data.storageSummary.storageUtilizationPct)}%` }}
              />
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-gray-800 bg-gray-900/70">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-gray-800 bg-gray-950/70 text-[11px] uppercase tracking-wider text-gray-400">
                <tr>
                  <th className="px-4 py-3">Project</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Estimated Footprint</th>
                  <th className="px-4 py-3">Purgeable Intermediates</th>
                  <th className="px-4 py-3 text-right">Storage Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/80">
                {data.storageSummary.projects.map((p) => {
                  const busy = purgingProjectId === p.id
                  const canPurge =
                    p.purgeableDraftCount > 0 || p.clientUploadsBytes > 0 || p.status !== 'archived'
                  return (
                    <tr key={p.id} className="hover:bg-gray-800/40">
                      <td className="px-4 py-3">
                        <Link
                          href={`/dashboard/studio/${p.id}`}
                          className="font-medium text-white hover:text-cyan-300"
                        >
                          {p.title}
                        </Link>
                        {p.storagePurgedAt && (
                          <div className="text-[10px] text-emerald-400 mt-0.5 inline-flex items-center gap-1 ml-2">
                            <CheckCircle2 className="w-3 h-3" />
                            Purged {new Date(p.storagePurgedAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 capitalize text-gray-300">
                        {p.status.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 tabular-nums font-semibold text-gray-200">
                        {formatStorageBytes(p.storageBytes)}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {p.purgeableDraftCount > 0 || p.clientUploadsBytes > 0 ? (
                          <span className="text-amber-300">
                            {p.purgeableDraftCount} draft take(s)
                            {p.clientUploadsBytes > 0
                              ? ` + ${formatStorageBytes(p.clientUploadsBytes)} raw uploads`
                              : ''}{' '}
                            (~{formatStorageBytes(p.estimatedReclaimableBytes)})
                          </span>
                        ) : (
                          <span className="text-gray-500">Clean (masters only)</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {(p.purgeableDraftCount > 0 || p.clientUploadsBytes > 0) && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void handlePurgeDrafts(p, false)}
                              className="h-7 px-2.5 text-[11px] border-purple-500/40 text-purple-200 hover:bg-purple-500/20"
                            >
                              <Trash2 className="w-3 h-3 mr-1" />
                              Purge Drafts
                            </Button>
                          )}
                          {canPurge && p.status !== 'archived' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy}
                              onClick={() => void handlePurgeDrafts(p, true)}
                              className="h-7 px-2.5 text-[11px] border-amber-500/40 text-amber-200 hover:bg-amber-500/20"
                            >
                              <Archive className="w-3 h-3 mr-1" />
                              {busy ? 'Purging…' : 'Archive & Purge'}
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB: PRODUCTION QUEUE (Portfolio-wide server-durable Production Agent runs) */}
      {!loading && activeTab === 'queue' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Agency Production Agent Queue
              </h2>
              <p className="text-xs text-gray-400">
                Monitor all server-durable Production Agent runs across your portfolio, inspect QA exceptions, and approve or stop checkpoints in 1 click.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full border border-cyan-500/35 bg-cyan-500/15 px-2.5 py-1 text-cyan-200">
                {queueSummary.activeCount} active
              </span>
              {queueSummary.awaitingCheckpointCount > 0 && (
                <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-amber-200">
                  {queueSummary.awaitingCheckpointCount} awaiting checkpoint
                </span>
              )}
              {queueSummary.qaExceptionsTotal > 0 && (
                <span className="rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-rose-200">
                  {queueSummary.qaExceptionsTotal} QA exceptions
                </span>
              )}
            </div>
          </div>

          {queueItems.length === 0 ? (
            <ProductEmptyState
              icon={Bot}
              title="No Production Agent runs yet"
              description="Launch the server-durable Production Agent inside any project Studio to monitor progress, budgets, and checkpoints here."
            />
          ) : (
            <div className="rounded-xl border border-gray-800 bg-gray-900/70 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-gray-800 text-[11px] uppercase tracking-wider text-gray-400">
                  <tr>
                    <th className="px-4 py-3">Project / Client</th>
                    <th className="px-4 py-3">Stage &amp; Status</th>
                    <th className="px-4 py-3">Budget Burn</th>
                    <th className="px-4 py-3">QA / Checkpoint</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-800/70">
                  {queueItems.map((item) => {
                    const busy = queueActionJobId === item.jobId
                    const isActive = item.status === 'queued' || item.status === 'processing'
                    return (
                      <tr key={item.jobId} className="hover:bg-gray-800/30">
                        <td className="px-4 py-3">
                          <div className="font-semibold text-white">{item.projectTitle}</div>
                          {item.customerName && (
                            <div className="text-[11px] text-gray-400">{item.customerName}</div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            {isActive && !item.awaitingCheckpoint && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-400" />
                            )}
                            <span className="capitalize font-medium text-gray-200">
                              {item.stage || item.status} ({item.progress}%)
                            </span>
                          </div>
                          {item.lastSubtitle && (
                            <div className="text-[11px] text-gray-400 max-w-xs truncate">
                              {item.lastSubtitle}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 tabular-nums">
                          <div className="font-medium text-gray-200">
                            {item.creditsUsed.toLocaleString()} cr
                            {item.creditBudgetCap
                              ? ` / ${item.creditBudgetCap.toLocaleString()} cr`
                              : ''}
                          </div>
                          {item.budgetUtilizationPct !== null && (
                            <div
                              className={`text-[11px] ${
                                item.budgetUtilizationPct >= 90
                                  ? 'text-rose-300'
                                  : item.budgetUtilizationPct >= 75
                                    ? 'text-amber-300'
                                    : 'text-emerald-300'
                              }`}
                            >
                              {item.budgetUtilizationPct}% of cap
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {item.awaitingCheckpoint && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                                ⏸ {item.awaitingCheckpoint.title}
                              </span>
                            )}
                            {item.qaFlaggedCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                                <ShieldCheck className="w-3 h-3" />
                                {item.qaFlaggedCount} QA flagged
                              </span>
                            )}
                            {!item.awaitingCheckpoint && item.qaFlaggedCount === 0 && (
                              <span className="text-gray-500">Healthy</span>
                            )}
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {item.awaitingCheckpoint && (
                              <>
                                <Button
                                  size="sm"
                                  disabled={busy}
                                  onClick={async () => {
                                    setQueueActionJobId(item.jobId)
                                    try {
                                      const res = await fetch(
                                        `/api/production/agent/${encodeURIComponent(item.jobId)}/checkpoint`,
                                        {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({ decision: 'approve' }),
                                        }
                                      )
                                      if (!res.ok) throw new Error('Failed to approve checkpoint')
                                      toast.success('Checkpoint approved — Production Agent resumed')
                                      await loadOps()
                                    } catch {
                                      toast.error('Could not approve checkpoint')
                                    } finally {
                                      setQueueActionJobId(null)
                                    }
                                  }}
                                  className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-500 text-white"
                                >
                                  <Play className="w-3 h-3 mr-1" />
                                  Approve
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={busy}
                                  onClick={async () => {
                                    setQueueActionJobId(item.jobId)
                                    try {
                                      await fetch(
                                        `/api/production/agent/${encodeURIComponent(item.jobId)}/checkpoint`,
                                        {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({ decision: 'stop' }),
                                        }
                                      )
                                      toast.info('Production Agent stopped at checkpoint')
                                      await loadOps()
                                    } finally {
                                      setQueueActionJobId(null)
                                    }
                                  }}
                                  className="h-7 px-2.5 text-[11px] border-gray-700 text-gray-300"
                                >
                                  <Square className="w-3 h-3 mr-1" />
                                  Stop
                                </Button>
                              </>
                            )}
                            <Link
                              href={`/dashboard/workflow/vision/${item.projectId}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-gray-700 bg-gray-800/80 hover:bg-gray-700 px-2.5 py-1.5 text-[11px] font-medium text-gray-200"
                            >
                              <span>Studio</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </ProductPageShell>
  )
}
