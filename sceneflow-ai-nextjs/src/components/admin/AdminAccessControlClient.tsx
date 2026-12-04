'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Coins,
  Copy,
  CreditCard,
  ExternalLink,
  Loader,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
  Zap,
} from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import {
  getDefaultCreditsForTier,
  getDefaultDurationDaysForTier,
  PRELAUNCH_TIER_PRESETS,
} from '@/lib/billing/prelaunchAccess'
import type {
  AdminManagedUserSummary,
  PrelaunchAccessRequestRecord,
} from '@/lib/admin/accessControlService'
import type { AccessRiskLevel } from '@/lib/admin/accessScreening'

interface DashboardStats {
  pendingRequests: number
  invitedRequests: number
  approvedRequests: number
  activeUsers: number
  totalUsers: number
  totalActiveCredits: number
}

interface RequestDraft {
  tierName: string
  credits: string
  creditMode: 'set' | 'add'
  durationDays: string
  inviteDiscountPercent: string
  adminNotes: string
}

interface UserDraft {
  tierName: string
  creditsInput: string
}

export function AdminAccessControlClient({ adminEmail }: { adminEmail: string }) {
  const [activeTab, setActiveTab] = useState<'requests' | 'users'>('requests')
  const [requestStatusFilter, setRequestStatusFilter] = useState<string>('pending')
  const [riskFilter, setRiskFilter] = useState<'all' | AccessRiskLevel>('all')
  const [userFilter, setUserFilter] = useState<string>('all')
  const [searchQuery, setSearchQuery] = useState<string>('')
  const [debouncedSearch, setDebouncedSearch] = useState<string>('')

  const [loading, setLoading] = useState(true)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [stats, setStats] = useState<DashboardStats>({
    pendingRequests: 0,
    invitedRequests: 0,
    approvedRequests: 0,
    activeUsers: 0,
    totalUsers: 0,
    totalActiveCredits: 0,
  })
  const [requests, setRequests] = useState<PrelaunchAccessRequestRecord[]>([])
  const [users, setUsers] = useState<AdminManagedUserSummary[]>([])

  // Per-row inline edit state
  const [requestDrafts, setRequestDrafts] = useState<Record<string, RequestDraft>>({})
  const [userDrafts, setUserDrafts] = useState<Record<string, UserDraft>>({})

  // Quick Grant / Pre-Approve Bar state
  const [quickEmail, setQuickEmail] = useState('')
  const [quickTier, setQuickTier] = useState('starter')
  const [quickCredits, setQuickCredits] = useState('4500')
  const [quickMode, setQuickMode] = useState<'set' | 'add'>('set')
  const [quickDuration, setQuickDuration] = useState('30')
  const [quickInviteDiscount, setQuickInviteDiscount] = useState('100')
  const [quickNotes, setQuickNotes] = useState('')

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim())
    }, 250)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const fetchData = useCallback(async () => {
    try {
      setLoading(true)
      const params = new URLSearchParams({
        status: requestStatusFilter,
        userFilter,
        q: debouncedSearch,
        limit: '150',
      })
      const res = await fetch(`/api/admin/access?${params.toString()}`)
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Failed to load admin console')
      }

      setStats(
        data.stats || {
          pendingRequests: 0,
          invitedRequests: 0,
          approvedRequests: 0,
          activeUsers: 0,
          totalUsers: 0,
          totalActiveCredits: 0,
        }
      )

      const fetchedRequests: PrelaunchAccessRequestRecord[] = Array.isArray(data.requests)
        ? data.requests
        : []
      const fetchedUsers: AdminManagedUserSummary[] = Array.isArray(data.users)
        ? data.users
        : []

      setRequests(fetchedRequests)
      setUsers(fetchedUsers)

      // Seed default drafts for any request row not yet edited
      setRequestDrafts((prev) => {
        const next = { ...prev }
        for (const r of fetchedRequests) {
          if (!next[r.id]) {
            const isTopUp = r.request_type === 'additional_credits'
            const defaultTier = isTopUp
              ? 'keep'
              : r.granted_tier || r.invite_tier || r.requested_tier || 'explorer'
            const defaultCredits =
              r.granted_credits ??
              r.requested_credits ??
              (isTopUp ? 2500 : getDefaultCreditsForTier(defaultTier))
            const defaultDuration =
              r.granted_duration_days ??
              (defaultTier === 'keep' ? 30 : getDefaultDurationDaysForTier(defaultTier))
            next[r.id] = {
              tierName: defaultTier,
              credits: String(defaultCredits),
              creditMode: isTopUp ? 'add' : 'set',
              durationDays: String(defaultDuration),
              inviteDiscountPercent: String(r.invite_discount_percent ?? 100),
              adminNotes: r.admin_notes || '',
            }
          }
        }
        return next
      })

      setUserDrafts((prev) => {
        const next = { ...prev }
        for (const u of fetchedUsers) {
          if (!next[u.id]) {
            next[u.id] = {
              tierName: u.tier_name || 'explorer',
              creditsInput: String(u.credits ?? 0),
            }
          }
        }
        return next
      })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to load admin console')
    } finally {
      setLoading(false)
    }
  }, [requestStatusFilter, userFilter, debouncedSearch])

  useEffect(() => {
    void fetchData()
  }, [fetchData])

  const runAdminAction = async (key: string, payload: Record<string, unknown>) => {
    setBusyKey(key)
    try {
      const res = await fetch('/api/admin/access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.message || data.error || 'Action failed')
      }
      if (payload.action === 'notify-waitlist') {
        const sent = Number(data.sentCount || 0)
        const skipped = Number(data.skippedCount || 0)
        const failed = Number(data.failedCount || 0)
        if (failed > 0 && sent === 0) {
          toast.error(data.errors?.[0]?.error || 'January waitlist notice failed to send')
        } else if (sent === 0 && skipped === 0 && failed === 0) {
          toast.message('No eligible un-notified pending requests found.')
        } else {
          const parts = [`Sent ${sent} Jan notice${sent === 1 ? '' : 's'}`]
          if (skipped > 0) parts.push(`${skipped} high-risk held`)
          if (failed > 0) parts.push(`${failed} failed`)
          toast.success(parts.join(' · '))
        }
      } else {
        toast.success(data.message || 'Updated successfully')
      }
      await fetchData()
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Admin action failed')
      return false
    } finally {
      setBusyKey(null)
    }
  }

  const handleQuickGrant = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickEmail.trim()) return
    const ok = await runAdminAction('quick-grant', {
      action: 'grant',
      targetEmailOrUserId: quickEmail.trim(),
      tierName: quickTier,
      credits: Number(quickCredits || 0),
      creditMode: quickMode,
      durationDays: Number(quickDuration || 30),
      adminNotes: quickNotes.trim() || null,
    })
    if (ok) {
      setQuickEmail('')
      setQuickNotes('')
    }
  }

  const handleQuickWhopInvite = async () => {
    if (!quickEmail.trim()) {
      toast.error('Please enter a user email address first.')
      return
    }
    const ok = await runAdminAction('quick-whop-invite', {
      action: 'invite-whop',
      targetEmailOrUserId: quickEmail.trim(),
      tierName: quickTier === 'keep' ? 'starter' : quickTier,
      discountPercent: Number(quickInviteDiscount || 100),
      durationMonths: 1,
      expiresInDays: 14,
      adminNotes: quickNotes.trim() || null,
      sendEmailNotice: true,
    })
    if (ok) {
      setQuickEmail('')
      setQuickNotes('')
    }
  }

  const updateRequestDraft = (id: string, patch: Partial<RequestDraft>) => {
    setRequestDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || {
          tierName: 'explorer',
          credits: '750',
          creditMode: 'set',
          durationDays: '30',
          inviteDiscountPercent: '100',
          adminNotes: '',
        }),
        ...patch,
      },
    }))
  }

  const updateUserDraft = (id: string, patch: Partial<UserDraft>) => {
    setUserDrafts((prev) => ({
      ...prev,
      [id]: {
        ...(prev[id] || { tierName: 'explorer', creditsInput: '750' }),
        ...patch,
      },
    }))
  }

  const screeningCounts = requests.reduce(
    (acc, req) => {
      const level = req.screening?.riskLevel || 'review'
      acc[level] += 1
      return acc
    },
    { trusted: 0, review: 0, high_risk: 0 }
  )

  const visibleRequests =
    riskFilter === 'all'
      ? requests
      : requests.filter((req) => (req.screening?.riskLevel || 'review') === riskFilter)

  const pendingUnnotifiedVettedCount = requests.filter(
    (req) =>
      req.status === 'pending' &&
      req.request_type === 'initial_access' &&
      !req.notified_at &&
      req.screening?.riskLevel !== 'high_risk'
  ).length

  return (
    <div className="min-h-screen bg-gray-950 text-white px-4 sm:px-6 lg:px-8 py-8">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-gray-800 pb-5">
          <div>
            <div className="flex items-center gap-3 text-xs text-gray-400 mb-2">
              <Link
                href="/admin"
                className="inline-flex items-center gap-1 hover:text-white transition-colors"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Admin Home
              </Link>
              <span>•</span>
              <Link href="/dashboard" className="hover:text-white transition-colors">
                Studio Dashboard
              </Link>
              <span>•</span>
              <span className="text-cyan-400 font-medium">Signed in as {adminEmail}</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold flex items-center gap-2.5">
              <ShieldCheck className="w-7 h-7 text-emerald-400 shrink-0" />
              <span>Pre-Launch Access &amp; Credits Control</span>
            </h1>
            <p className="text-sm text-gray-400 mt-1">
              Whop self-serve payments are blocked. Review access requests, pre-approve invites, control Studio access, and set exact credit balances per user.
            </p>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() => void fetchData()}
            disabled={loading}
            className="border-gray-700 text-gray-200 hover:bg-gray-800 shrink-0"
          >
            {loading ? (
              <Loader className="w-4 h-4 animate-spin mr-2" />
            ) : (
              <RefreshCw className="w-4 h-4 mr-2" />
            )}
            Refresh Data
          </Button>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-3.5">
          <div className="rounded-xl border border-amber-500/35 bg-amber-950/20 p-4">
            <div className="text-xs text-amber-300 font-medium flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5" /> Pending Requests
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {stats.pendingRequests.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/40 bg-cyan-950/25 p-4">
            <div className="text-xs text-cyan-200 font-medium flex items-center gap-1.5">
              <Ticket className="w-3.5 h-3.5" /> Invited (Whop Code)
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {stats.invitedRequests.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/20 p-4">
            <div className="text-xs text-emerald-300 font-medium flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5" /> Approved / Fulfilled
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {stats.approvedRequests.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-cyan-500/35 bg-cyan-950/20 p-4">
            <div className="text-xs text-cyan-300 font-medium flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5" /> Active Studio Users
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {stats.activeUsers.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-gray-800 bg-gray-900/70 p-4">
            <div className="text-xs text-gray-400 font-medium flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5" /> Total Accounts
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {stats.totalUsers.toLocaleString()}
            </div>
          </div>

          <div className="rounded-xl border border-purple-500/35 bg-purple-950/20 p-4">
            <div className="text-xs text-purple-300 font-medium flex items-center gap-1.5">
              <Coins className="w-3.5 h-3.5" /> Total Active Credits
            </div>
            <div className="text-2xl font-bold text-white mt-1">
              {stats.totalActiveCredits.toLocaleString()}
            </div>
          </div>
        </div>

        {/* Direct Grant / Pre-Approve / Whop Invite Any Email Bar */}
        <form
          onSubmit={handleQuickGrant}
          className="rounded-2xl border border-emerald-500/30 bg-gray-900/80 p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
              <UserPlus className="w-4 h-4" />
              <span>Direct Whop Invite Code or Free Access Grant by Email</span>
            </div>
            <span className="text-xs text-gray-400">
              Use <strong>Whop Invite</strong> to require card-on-file &amp; unlock upgrades/add-ons; <strong>Grant Free</strong> for QA/team
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
            <div className="lg:col-span-3 space-y-1">
              <label className="text-[11px] font-medium text-gray-400">User Email</label>
              <Input
                type="email"
                required
                value={quickEmail}
                onChange={(e) => setQuickEmail(e.target.value)}
                placeholder="creator@studio.com"
                className="bg-gray-950 border-gray-700 text-white h-9 text-sm"
              />
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="text-[11px] font-medium text-gray-400">Workspace Tier</label>
              <select
                value={quickTier}
                onChange={(e) => {
                  const nextTier = e.target.value
                  setQuickTier(nextTier)
                  if (nextTier !== 'keep') {
                    setQuickCredits(String(getDefaultCreditsForTier(nextTier)))
                    setQuickDuration(String(getDefaultDurationDaysForTier(nextTier)))
                  }
                }}
                className="w-full h-9 rounded-md border border-gray-700 bg-gray-950 px-2.5 text-sm text-white"
              >
                {PRELAUNCH_TIER_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
                <option value="keep">Keep Current Tier (Credits Only)</option>
              </select>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="text-[11px] font-medium text-gray-400">Whop Code Discount</label>
              <select
                value={quickInviteDiscount}
                onChange={(e) => setQuickInviteDiscount(e.target.value)}
                className="w-full h-9 rounded-md border border-gray-700 bg-gray-950 px-2 text-sm text-white"
              >
                <option value="100">100% off Month 1 (Card Req)</option>
                <option value="50">50% off Month 1</option>
                <option value="0">0% Full Price Invite</option>
              </select>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="text-[11px] font-medium text-gray-400">Free Grant Credits</label>
              <div className="flex gap-1.5">
                <select
                  value={quickMode}
                  onChange={(e) => setQuickMode(e.target.value as 'set' | 'add')}
                  className="h-9 rounded-md border border-gray-700 bg-gray-950 px-2 text-xs text-white"
                  title="Set exact balance (=) or Add credits (+)"
                >
                  <option value="set">= Set</option>
                  <option value="add">+ Add</option>
                </select>
                <Input
                  type="number"
                  min={0}
                  max={2000000}
                  required
                  value={quickCredits}
                  onChange={(e) => setQuickCredits(e.target.value)}
                  className="bg-gray-950 border-gray-700 text-white h-9 text-sm"
                />
              </div>
            </div>

            <div className="lg:col-span-3 flex flex-wrap gap-2">
              <Button
                type="button"
                disabled={busyKey === 'quick-whop-invite' || busyKey === 'quick-grant'}
                onClick={() => void handleQuickWhopInvite()}
                className="bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-semibold h-9 px-3 text-xs sm:text-sm shrink-0"
              >
                {busyKey === 'quick-whop-invite' ? (
                  <Loader className="w-4 h-4 animate-spin" />
                ) : (
                  <>
                    <CreditCard className="w-3.5 h-3.5 mr-1.5" />
                    Send Whop Invite
                  </>
                )}
              </Button>

              <Button
                type="submit"
                variant="outline"
                disabled={busyKey === 'quick-grant' || busyKey === 'quick-whop-invite'}
                className="border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40 font-semibold h-9 px-3 text-xs sm:text-sm shrink-0"
              >
                {busyKey === 'quick-grant' ? (
                  <Loader className="w-4 h-4 animate-spin" />
                ) : (
                  'Grant Free'
                )}
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Input
              type="text"
              value={quickNotes}
              onChange={(e) => setQuickNotes(e.target.value)}
              placeholder="Optional admin note / duration note"
              className="bg-gray-950 border-gray-800 text-white h-8 text-xs max-w-md"
            />
            <span className="text-[11px] text-gray-500">
              Free grant duration:{' '}
            </span>
            <select
              value={quickDuration}
              onChange={(e) => setQuickDuration(e.target.value)}
              className="h-8 rounded-md border border-gray-800 bg-gray-950 px-2 text-xs text-gray-300"
            >
              <option value="14">14d</option>
              <option value="30">30d</option>
              <option value="60">60d</option>
              <option value="90">90d</option>
              <option value="365">365d</option>
            </select>
          </div>
        </form>

        {/* Tabs + Search / Filter Bar */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="inline-flex rounded-xl border border-gray-800 bg-gray-900 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                activeTab === 'requests'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Access &amp; Credit Requests ({stats.pendingRequests} pending)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('users')}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                activeTab === 'users'
                  ? 'bg-cyan-500 text-slate-950'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              All Registered Users ({stats.totalUsers})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeTab === 'requests' ? (
              <>
                <div className="inline-flex rounded-lg border border-gray-800 bg-gray-900 p-0.5 text-xs">
                  {(['pending', 'invited', 'approved', 'declined', 'revoked', 'all'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setRequestStatusFilter(st)}
                      className={`rounded-md px-3 py-1.5 font-medium capitalize transition-colors ${
                        requestStatusFilter === st
                          ? 'bg-gray-800 text-white'
                          : 'text-gray-400 hover:text-white'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busyKey === 'bulk-jan-notice'}
                  onClick={() =>
                    void runAdminAction('bulk-jan-notice', {
                      action: 'notify-waitlist',
                      onlyTrustedAndReview: true,
                    })
                  }
                  className="border-cyan-500/40 bg-cyan-950/30 text-cyan-200 hover:bg-cyan-900/40 h-9 text-xs font-semibold"
                  title="Send January Early Access waitlist email to un-notified Trusted & Review pending requests (skips High Risk)"
                >
                  {busyKey === 'bulk-jan-notice' ? (
                    <Loader className="w-3.5 h-3.5 animate-spin mr-1.5" />
                  ) : (
                    <Mail className="w-3.5 h-3.5 mr-1.5" />
                  )}
                  Send Jan Notice (Vetted Pending{pendingUnnotifiedVettedCount > 0 ? `: ${pendingUnnotifiedVettedCount}` : ''})
                </Button>
              </>
            ) : (
              <div className="inline-flex rounded-lg border border-gray-800 bg-gray-900 p-0.5 text-xs">
                {[
                  { id: 'all', label: 'All Users' },
                  { id: 'active', label: 'Active Access' },
                  { id: 'no_access', label: 'No Access' },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setUserFilter(f.id)}
                    className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                      userFilter === f.id
                        ? 'bg-gray-800 text-white'
                        : 'text-gray-400 hover:text-white'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <Input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search email, name, studio…"
                className="pl-9 bg-gray-900 border-gray-800 text-white h-9 text-sm"
              />
            </div>
          </div>
        </div>

        {/* Intent & Risk Screening Filter Strip */}
        {activeTab === 'requests' && requests.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-800/80 bg-gray-900/50 px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-gray-400 font-medium mr-1">Intent Screening:</span>
              {(
                [
                  { id: 'all', label: `All (${requests.length})`, activeClass: 'bg-gray-800 text-white' },
                  {
                    id: 'trusted',
                    label: `Trusted (${screeningCounts.trusted})`,
                    activeClass: 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/40',
                  },
                  {
                    id: 'review',
                    label: `Needs Review (${screeningCounts.review})`,
                    activeClass: 'bg-amber-500/20 text-amber-200 border border-amber-500/40',
                  },
                  {
                    id: 'high_risk',
                    label: `High Risk (${screeningCounts.high_risk})`,
                    activeClass: 'bg-rose-500/20 text-rose-200 border border-rose-500/40',
                  },
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setRiskFilter(pill.id)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    riskFilter === pill.id
                      ? pill.activeClass
                      : 'text-gray-400 hover:text-white border border-transparent'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-gray-500">
              Bulk Jan Notice sends only to un-notified Trusted &amp; Review requests; High Risk is held for manual inspection.
            </span>
          </div>
        )}

        {/* Content Area */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader className="w-7 h-7 animate-spin text-emerald-400" />
          </div>
        ) : activeTab === 'requests' ? (
          visibleRequests.length === 0 ? (
            <div className="rounded-2xl border border-gray-800 bg-gray-900/50 p-12 text-center text-gray-400">
              No {requestStatusFilter === 'all' ? '' : requestStatusFilter}
              {riskFilter === 'all' ? '' : ` ${riskFilter.replace('_', ' ')}`} access requests found.
            </div>
          ) : (
            <div className="space-y-4">
              {visibleRequests.map((req) => {
                const draft = requestDrafts[req.id] || {
                  tierName: req.requested_tier || 'explorer',
                  credits: String(req.requested_credits ?? 750),
                  creditMode: req.request_type === 'additional_credits' ? 'add' : 'set',
                  durationDays: '30',
                  inviteDiscountPercent: String(req.invite_discount_percent ?? 100),
                  adminNotes: req.admin_notes || '',
                }
                const isBusy = busyKey?.startsWith(`req-${req.id}`)
                const screening = req.screening

                return (
                  <div
                    key={req.id}
                    className={`rounded-2xl border p-5 space-y-4 ${
                      req.status === 'pending' && screening?.riskLevel === 'high_risk'
                        ? 'border-rose-500/45 bg-rose-950/10'
                        : req.status === 'pending'
                          ? 'border-amber-500/35 bg-gray-900/90'
                          : req.status === 'invited'
                            ? 'border-cyan-500/40 bg-cyan-950/15'
                            : req.status === 'approved'
                              ? 'border-emerald-500/30 bg-gray-900/70'
                              : 'border-gray-800 bg-gray-900/50'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-white">{req.email}</span>
                          {req.full_name && (
                            <span className="text-sm text-gray-300">({req.full_name})</span>
                          )}
                          {req.company_name && (
                            <span className="rounded-md bg-gray-800 px-2 py-0.5 text-xs text-gray-300">
                              {req.company_name}
                            </span>
                          )}
                          {screening && (
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold border ${
                                screening.riskLevel === 'trusted'
                                  ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                                  : screening.riskLevel === 'high_risk'
                                    ? 'bg-rose-500/20 text-rose-200 border-rose-500/45'
                                    : 'bg-amber-500/15 text-amber-200 border-amber-500/35'
                              }`}
                            >
                              {screening.riskLevel === 'high_risk' ? (
                                <ShieldAlert className="w-3 h-3" />
                              ) : (
                                <ShieldCheck className="w-3 h-3" />
                              )}
                              {screening.verdictLabel} · {screening.trustScore}/100
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${
                              req.status === 'pending'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : req.status === 'invited'
                                  ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                                  : req.status === 'approved'
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                                    : 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                            }`}
                          >
                            {req.status === 'invited' ? 'Whop Invited' : req.status}
                          </span>
                          <span className="rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2.5 py-0.5 text-xs text-indigo-300">
                            {req.request_type === 'additional_credits'
                              ? 'Credit Top-Up Request'
                              : 'Initial Studio Access'}
                          </span>
                          {req.notified_at && (
                            <span
                              className="inline-flex items-center gap-1 rounded-full bg-cyan-500/15 border border-cyan-500/35 px-2.5 py-0.5 text-xs text-cyan-200"
                              title={`Sent ${new Date(req.notified_at).toLocaleString()}`}
                            >
                              <Mail className="w-3 h-3" /> Jan Notice Sent
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
                          <span>
                            Requested:{' '}
                            <strong className="text-gray-200 capitalize">
                              {req.requested_tier?.replace('_', ' ') || 'explorer'}
                            </strong>
                            {req.requested_credits !== null && (
                              <> ({req.requested_credits.toLocaleString()} cr)</>
                            )}
                          </span>
                          {req.use_case && (
                            <span>
                              Use Case: <strong className="text-gray-200">{req.use_case}</strong>
                            </span>
                          )}
                          {req.source && (
                            <span>
                              Source: <strong className="text-gray-300">{req.source}</strong>
                            </span>
                          )}
                          {req.reference_url && (
                            <a
                              href={req.reference_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-cyan-300 hover:text-cyan-200 underline underline-offset-2"
                            >
                              Portfolio / Site <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                          <span>Submitted: {new Date(req.created_at).toLocaleString()}</span>
                          {req.registered_user_id ? (
                            <span className="text-cyan-300 font-medium">
                              Account Registered • Live Balance:{' '}
                              {(req.user_total_credits ?? 0).toLocaleString()} cr
                              {req.user_tier_display_name ? ` (${req.user_tier_display_name})` : ''}
                            </span>
                          ) : (
                            <span className="text-amber-300">
                              Not registered yet (will auto-activate on signup)
                            </span>
                          )}
                        </div>

                        {screening &&
                          (screening.riskSignals.length > 0 ||
                            screening.positiveSignals.length > 0) && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {screening.riskSignals.map((sig) => (
                                <span
                                  key={`risk-${sig}`}
                                  className="rounded-md border border-rose-500/35 bg-rose-950/40 px-2 py-0.5 text-[11px] text-rose-200"
                                >
                                  Risk: {sig}
                                </span>
                              ))}
                              {screening.positiveSignals.map((sig) => (
                                <span
                                  key={`pos-${sig}`}
                                  className="rounded-md border border-emerald-500/30 bg-emerald-950/30 px-2 py-0.5 text-[11px] text-emerald-200"
                                >
                                  + {sig}
                                </span>
                              ))}
                            </div>
                          )}

                        {req.project_details && (
                          <p className="mt-2 rounded-lg border border-gray-800 bg-gray-950/70 p-3 text-xs sm:text-sm text-gray-200 whitespace-pre-wrap">
                            {req.project_details}
                          </p>
                        )}

                        {(req.status === 'invited' || req.whop_promo_code) && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/35 bg-cyan-950/30 px-3 py-2 text-xs text-cyan-100">
                            <div className="flex flex-wrap items-center gap-2">
                              <Ticket className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
                              <span>
                                Whop Tier:{' '}
                                <strong className="capitalize text-white">
                                  {(req.invite_tier || 'starter').replace('_', ' ')}
                                </strong>
                              </span>
                              {req.whop_promo_code && (
                                <>
                                  <span>• Code:</span>
                                  <code className="rounded bg-gray-950 border border-cyan-500/40 px-1.5 py-0.5 font-mono text-emerald-300 font-semibold">
                                    {req.whop_promo_code}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard
                                        .writeText(req.whop_promo_code || '')
                                        .then(() =>
                                          toast.success(`Copied code ${req.whop_promo_code}`)
                                        )
                                        .catch(() => {})
                                    }}
                                    className="inline-flex items-center gap-1 rounded border border-gray-700 bg-gray-900 px-1.5 py-0.5 text-[11px] text-gray-200 hover:bg-gray-800"
                                  >
                                    <Copy className="w-3 h-3" /> Copy
                                  </button>
                                </>
                              )}
                              {req.invite_discount_percent !== null &&
                                req.invite_discount_percent !== undefined && (
                                  <span className="text-emerald-300">
                                    ({req.invite_discount_percent}% off ·{' '}
                                    {req.invite_duration_months || 1}mo)
                                  </span>
                                )}
                            </div>
                            {req.invite_expires_at && (
                              <span className="text-[11px] text-cyan-200/80">
                                Expires {new Date(req.invite_expires_at).toLocaleDateString()}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Inline Review Controls */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end pt-2 border-t border-gray-800/80">
                      <div className="lg:col-span-3 space-y-1">
                        <label className="text-[11px] text-gray-400">Grant Tier</label>
                        <select
                          value={draft.tierName}
                          onChange={(e) => {
                            const t = e.target.value
                            updateRequestDraft(req.id, {
                              tierName: t,
                              ...(t !== 'keep'
                                ? {
                                    credits: String(getDefaultCreditsForTier(t)),
                                    durationDays: String(getDefaultDurationDaysForTier(t)),
                                  }
                                : {}),
                            })
                          }}
                          className="w-full h-9 rounded-md border border-gray-700 bg-gray-950 px-2.5 text-xs sm:text-sm text-white"
                        >
                          {PRELAUNCH_TIER_PRESETS.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                          <option value="keep">Keep Current Tier (Credits Only)</option>
                        </select>
                      </div>

                      <div className="lg:col-span-3 space-y-1">
                        <label className="text-[11px] text-gray-400">Credits Allocation</label>
                        <div className="flex gap-1.5">
                          <select
                            value={draft.creditMode}
                            onChange={(e) =>
                              updateRequestDraft(req.id, {
                                creditMode: e.target.value as 'set' | 'add',
                              })
                            }
                            className="h-9 rounded-md border border-gray-700 bg-gray-950 px-2 text-xs text-white"
                          >
                            <option value="set">= Set Total</option>
                            <option value="add">+ Add</option>
                          </select>
                          <Input
                            type="number"
                            min={0}
                            max={2000000}
                            value={draft.credits}
                            onChange={(e) =>
                              updateRequestDraft(req.id, { credits: e.target.value })
                            }
                            className="bg-gray-950 border-gray-700 text-white h-9 text-sm"
                          />
                        </div>
                      </div>

                      <div className="lg:col-span-1 space-y-1">
                        <label className="text-[11px] text-gray-400">Duration</label>
                        <select
                          value={draft.durationDays}
                          onChange={(e) =>
                            updateRequestDraft(req.id, { durationDays: e.target.value })
                          }
                          className="w-full h-9 rounded-md border border-gray-700 bg-gray-950 px-2 text-xs sm:text-sm text-white"
                        >
                          <option value="14">14d</option>
                          <option value="30">30d</option>
                          <option value="60">60d</option>
                          <option value="90">90d</option>
                          <option value="365">365d</option>
                        </select>
                      </div>

                      <div className="lg:col-span-2 space-y-1">
                        <label className="text-[11px] text-gray-400">Whop Promo / Note</label>
                        <div className="flex gap-1.5">
                          <select
                            value={draft.inviteDiscountPercent}
                            onChange={(e) =>
                              updateRequestDraft(req.id, {
                                inviteDiscountPercent: e.target.value,
                              })
                            }
                            className="h-9 rounded-md border border-gray-700 bg-gray-950 px-2 text-xs text-white shrink-0"
                            title="Month-1 Whop Invite Discount"
                          >
                            <option value="100">100% M1</option>
                            <option value="50">50% M1</option>
                            <option value="0">0% Full</option>
                          </select>
                          <Input
                            type="text"
                            value={draft.adminNotes}
                            onChange={(e) =>
                              updateRequestDraft(req.id, { adminNotes: e.target.value })
                            }
                            placeholder="Note"
                            className="bg-gray-950 border-gray-700 text-white h-9 text-xs sm:text-sm"
                          />
                        </div>
                      </div>

                      <div className="lg:col-span-3 flex flex-wrap gap-2 justify-end">
                        {req.request_type === 'initial_access' && req.status !== 'approved' && (
                          <Button
                            type="button"
                            disabled={Boolean(isBusy)}
                            onClick={() =>
                              void runAdminAction(`req-${req.id}-invite`, {
                                action: 'invite-whop',
                                requestId: req.id,
                                tierName:
                                  draft.tierName === 'keep' || draft.tierName === 'explorer'
                                    ? 'starter'
                                    : draft.tierName,
                                discountPercent: Number(draft.inviteDiscountPercent ?? 100),
                                durationMonths: 1,
                                expiresInDays: 14,
                                adminNotes: draft.adminNotes || null,
                                sendEmailNotice: true,
                              })
                            }
                            title="Generates a single-use Whop promo code & emails invite link (defaults Explorer requests to Starter $49/mo so card-on-file, upgrades & Add-Ons work)"
                            className="bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 font-semibold h-9 px-3 text-xs sm:text-sm"
                          >
                            {busyKey === `req-${req.id}-invite` ? (
                              <Loader className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <CreditCard className="w-3.5 h-3.5 mr-1" />
                                {req.status === 'invited'
                                  ? 'Reissue Whop Code'
                                  : 'Send Whop Invite'}
                              </>
                            )}
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant={req.request_type === 'initial_access' ? 'outline' : 'default'}
                          disabled={Boolean(isBusy)}
                          onClick={() =>
                            void runAdminAction(`req-${req.id}-approve`, {
                              action: 'approve',
                              requestId: req.id,
                              tierName: draft.tierName,
                              credits: Number(draft.credits || 0),
                              creditMode: draft.creditMode,
                              durationDays: Number(draft.durationDays || 30),
                              adminNotes: draft.adminNotes || null,
                            })
                          }
                          className={
                            req.request_type === 'initial_access'
                              ? 'border-emerald-500/40 text-emerald-300 hover:bg-emerald-950/40 font-semibold h-9 px-3 text-xs sm:text-sm'
                              : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold h-9 px-3.5 text-xs sm:text-sm'
                          }
                        >
                          {busyKey === `req-${req.id}-approve` ? (
                            <Loader className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              <CheckCircle2 className="w-4 h-4 mr-1" />
                              {req.status === 'approved'
                                ? 'Update Grant'
                                : req.request_type === 'initial_access'
                                  ? 'Grant Free'
                                  : 'Approve & Grant'}
                            </>
                          )}
                        </Button>

                        {req.status === 'pending' && req.request_type === 'initial_access' && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={Boolean(isBusy)}
                            onClick={() =>
                              void runAdminAction(`req-${req.id}-notify`, {
                                action: 'notify-waitlist',
                                requestId: req.id,
                                includeAlreadyNotified: true,
                              })
                            }
                            className="border-cyan-500/40 text-cyan-200 hover:bg-cyan-950/40 h-9 px-3 text-xs sm:text-sm"
                          >
                            {busyKey === `req-${req.id}-notify` ? (
                              <Loader className="w-4 h-4 animate-spin" />
                            ) : (
                              <>
                                <Send className="w-3.5 h-3.5 mr-1" />
                                {req.notified_at ? 'Resend Jan Notice' : 'Send Jan Notice'}
                              </>
                            )}
                          </Button>
                        )}

                        {(req.status === 'pending' || req.status === 'invited') && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={Boolean(isBusy)}
                            onClick={() =>
                              void runAdminAction(`req-${req.id}-decline`, {
                                action: 'decline',
                                requestId: req.id,
                                adminNotes: draft.adminNotes || null,
                              })
                            }
                            className="border-rose-500/40 text-rose-300 hover:bg-rose-950/40 h-9 px-3 text-xs sm:text-sm"
                          >
                            <XCircle className="w-4 h-4 mr-1" /> Decline
                          </Button>
                        )}

                        {req.status === 'approved' && (
                          <Button
                            type="button"
                            variant="outline"
                            disabled={Boolean(isBusy)}
                            onClick={() =>
                              void runAdminAction(`req-${req.id}-revoke`, {
                                action: 'revoke',
                                targetEmailOrUserId: req.email,
                                clearCredits: false,
                                adminNotes: draft.adminNotes || null,
                              })
                            }
                            className="border-rose-500/40 text-rose-300 hover:bg-rose-950/40 h-9 px-3 text-xs sm:text-sm"
                          >
                            <ShieldAlert className="w-4 h-4 mr-1" /> Revoke
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )
        ) : users.length === 0 ? (
          <div className="rounded-2xl border border-gray-800 bg-gray-900/50 p-12 text-center text-gray-400">
            No matching users found.
          </div>
        ) : (
          <div className="space-y-3">
            {users.map((u) => {
              const draft = userDrafts[u.id] || {
                tierName: u.tier_name || 'explorer',
                creditsInput: String(u.credits ?? 0),
              }
              const isBusy = busyKey?.startsWith(`user-${u.id}`)
              const displayName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim()

              return (
                <div
                  key={u.id}
                  className={`rounded-xl border p-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 ${
                    u.has_active_access
                      ? 'border-emerald-500/30 bg-gray-900/80'
                      : 'border-gray-800 bg-gray-900/50'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white text-sm sm:text-base">{u.email}</span>
                      {displayName && (
                        <span className="text-xs text-gray-400">({displayName})</span>
                      )}
                      {u.has_active_access ? (
                        <span className="rounded-full bg-emerald-500/20 border border-emerald-500/30 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                          Active: {u.tier_display_name || u.tier_name || 'Explorer Pass'}
                        </span>
                      ) : (
                        <span className="rounded-full bg-gray-800 border border-gray-700 px-2.5 py-0.5 text-xs text-gray-400">
                          No Studio Access
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-400">
                      <span className="text-cyan-300 font-semibold flex items-center gap-1">
                        <Zap className="w-3.5 h-3.5 text-amber-400" />
                        Available Credits: {u.credits.toLocaleString()}
                      </span>
                      <span>
                        (Sub: {u.subscription_credits_monthly.toLocaleString()} • Pack/Addon:{' '}
                        {u.addon_credits.toLocaleString()})
                      </span>
                      <span>Joined: {new Date(u.created_at).toLocaleDateString()}</span>
                      {u.subscription_end_date && u.has_active_access && (
                        <span>
                          Access thru: {new Date(u.subscription_end_date).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Per-user inline actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      value={draft.tierName}
                      onChange={(e) => {
                        const nextTier = e.target.value
                        updateUserDraft(u.id, {
                          tierName: nextTier,
                          creditsInput: String(getDefaultCreditsForTier(nextTier)),
                        })
                      }}
                      className="h-9 rounded-md border border-gray-700 bg-gray-950 px-2.5 text-xs text-white"
                    >
                      {PRELAUNCH_TIER_PRESETS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>

                    <Button
                      type="button"
                      size="sm"
                      disabled={Boolean(isBusy)}
                      onClick={() =>
                        void runAdminAction(`user-${u.id}-tier`, {
                          action: 'grant',
                          targetEmailOrUserId: u.id,
                          tierName: draft.tierName,
                          credits: Number(draft.creditsInput || 0),
                          creditMode: 'set',
                          durationDays: getDefaultDurationDaysForTier(draft.tierName),
                        })
                      }
                      className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold h-9 text-xs"
                      title="Activate selected tier AND set available credits to the amount on the right"
                    >
                      {u.has_active_access ? 'Set Tier & Credits' : 'Grant Access'}
                    </Button>

                    <Input
                      type="number"
                      min={0}
                      max={2000000}
                      value={draft.creditsInput}
                      onChange={(e) =>
                        updateUserDraft(u.id, { creditsInput: e.target.value })
                      }
                      className="w-28 bg-gray-950 border-gray-700 text-white h-9 text-xs"
                      title="Credit amount"
                    />

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(isBusy)}
                      onClick={() =>
                        void runAdminAction(`user-${u.id}-set`, {
                          action: 'set-credits',
                          targetEmailOrUserId: u.id,
                          credits: Number(draft.creditsInput || 0),
                        })
                      }
                      className="border-cyan-500/40 text-cyan-200 hover:bg-cyan-950/40 h-9 text-xs"
                      title="Set exact available credit balance (=)"
                    >
                      = Set Credits
                    </Button>

                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={Boolean(isBusy)}
                      onClick={() =>
                        void runAdminAction(`user-${u.id}-add`, {
                          action: 'add-credits',
                          targetEmailOrUserId: u.id,
                          credits: Number(draft.creditsInput || 0),
                        })
                      }
                      className="border-purple-500/40 text-purple-200 hover:bg-purple-950/40 h-9 text-xs"
                      title="Add this amount on top of current credits (+)"
                    >
                      <Plus className="w-3.5 h-3.5 mr-0.5" /> Add
                    </Button>

                    {u.has_active_access && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={Boolean(isBusy)}
                        onClick={() =>
                          void runAdminAction(`user-${u.id}-revoke`, {
                            action: 'revoke',
                            targetEmailOrUserId: u.id,
                            clearCredits: false,
                          })
                        }
                        className="border-rose-500/40 text-rose-300 hover:bg-rose-950/40 h-9 text-xs"
                        title="Revoke Studio access (keeps remaining credits frozen until re-approved)"
                      >
                        Revoke Access
                      </Button>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
