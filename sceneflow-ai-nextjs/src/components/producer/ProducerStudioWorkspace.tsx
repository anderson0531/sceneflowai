'use client'

import { useState, useEffect, useCallback, useMemo } from 'react'
import { useSession } from 'next-auth/react'
import Link from 'next/link'
import {
  Briefcase,
  ShieldCheck,
  Palette,
  MessageSquare,
  Copy,
  Check,
  Image as ImageIcon,
  Users,
  Plus,
  Trash2,
  ExternalLink,
  AlertTriangle,
  Sparkles,
  CheckCircle2,
  RefreshCw,
  Globe,
  Library,
  Mail,
  Lock,
  ArrowRight,
  Layers,
  FolderKanban,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { ProductPageShell, ProductPageHeader, ProductTabList } from '@/components/product'
import { toast } from 'sonner'
import {
  ProducerOnboardingWizard,
  type AppliedVerticalPreset,
} from '@/components/producer/ProducerOnboardingWizard'
import { fetchSubscriptionStatusCached } from '@/lib/billing/subscriptionStatusCache'
import { hasProducerTeamAccess } from '@/lib/billing/subscriptionAccess'
import { isAdminEmail } from '@/lib/adminUtils'

import type {
  BlueprintDeliveryConfig,
  ProductionWorkflowTemplate,
  StoryboardMp4Policy,
} from '@/lib/producer/producerProfileService'

interface ProducerProfileDto {
  id: string
  brandName: string | null
  brandLogoUrl: string | null
  primaryColor: string | null
  supportEmail: string | null
  customTermsUrl: string | null
  hideSceneFlowBranding: boolean
  whiteLabelEligible?: boolean
  tierName?: string
  defaultMaxRounds: number
  dailyPublicIntakeCreditCap: number
  commercialAddendumAcceptedAt: string | null
  commercialAddendumVersion: string | null
  localePmRouting?: Record<string, string>
  blueprintDeliveryConfig?: BlueprintDeliveryConfig
  workflowTemplates?: ProductionWorkflowTemplate[]
}

interface SeatUsageDto {
  tierName: string
  totalSeats: number
  maxInvitedMembers: number
  usedSeats: number
  remainingSeats: number
  unlimited: boolean
}

interface WorkspaceMemberDto {
  id: string
  memberUserId: string | null
  memberEmail: string
  role: 'admin' | 'project_manager' | 'qa_reviewer'
  status: 'invited' | 'active' | 'revoked'
  accessAllProjects: boolean
  monthlyCreditLimit: number | null
  creditsUsedMonth: number
  assignedProjectIds: string[]
  assignedSeriesIds?: string[]
  inviteUrl?: string | null
  inviteExpiresAt?: string | null
}

interface SeriesSummaryItem {
  id: string
  title: string
  episodeCount?: number
}

interface ProjectSummaryItem {
  id: string
  title: string
  currentStep?: string
  metadata?: {
    clientOrder?: {
      isClientProject?: boolean
      stage?: string
      actionState?: string
      customerName?: string
      customerLabel?: string
      locale?: string
    }
  }
}

interface SubmissionItem {
  id: string
  slot_type: 'character' | 'location' | 'prop'
  slot_key: string
  slot_label: string
  blob_url: string
  mime_type: string
  caption: string | null
  quarantine_status: 'pending' | 'clean' | 'flagged' | 'promoted' | 'rejected'
  quarantine_reason: string | null
  exif_stripped: boolean
  promoted_reference_id: string | null
  created_at: string
}

const ROUTING_LOCALE_ROWS = [
  { code: 'default', label: 'Default Fallback (All Other Locales)' },
  { code: 'en', label: 'English (EN)' },
  { code: 'es', label: 'Español (ES)' },
  { code: 'pt', label: 'Português (PT)' },
  { code: 'hi', label: 'हिन्दी (HI)' },
  { code: 'zh-CN', label: '中文 (简体) (ZH)' },
  { code: 'ar', label: 'العربية (AR)' },
  { code: 'th', label: 'ภาษาไทย (TH)' },
  { code: 'ja', label: '日本語 (JA)' },
  { code: 'ko', label: '한국어 (KO)' },
  { code: 'de', label: 'Deutsch (DE)' },
  { code: 'fr', label: 'Français (FR)' },
  { code: 'it', label: 'Italiano (IT)' },
  { code: 'nl', label: 'Nederlands (NL)' },
  { code: 'ru', label: 'Русский (RU)' },
] as const

const VERTICAL_OPTIONS = [
  {
    value: 'custom_production',
    label: 'Vision-Driven Production (Any Genre — Cinematic Drama, Memoir, Sci-Fi, Commercial)',
  },
  { value: 'video_memoir', label: 'Video Memoir / Family Legacy ($349–$1,250 Hybrid Preset)' },
  { value: 'real_estate_tour', label: 'Real Estate Property Tour' },
  { value: 'education_module', label: 'Education / Training Module' },
  { value: 'brand_story', label: 'Brand / Small Business Story' },
] as const

const LOCALE_OPTIONS = [
  { value: 'en', label: 'English (en)' },
  { value: 'es', label: 'Español (es)' },
  { value: 'pt', label: 'Português (pt)' },
  { value: 'hi', label: 'हिन्दी (hi)' },
  { value: 'zh-CN', label: '中文 (简体) (zh-CN)' },
  { value: 'ar', label: 'العربية (ar)' },
  { value: 'th', label: 'ภาษาไทย (th)' },
  { value: 'ja', label: '日本語 (ja)' },
  { value: 'ko', label: '한국어 (ko)' },
  { value: 'de', label: 'Deutsch (de)' },
  { value: 'fr', label: 'Français (fr)' },
  { value: 'it', label: 'Italiano (it)' },
  { value: 'nl', label: 'Nederlands (nl)' },
  { value: 'ru', label: 'Русский (ru)' },
] as const

type ProducerStudioTab = 'team' | 'intake' | 'continuity' | 'brand'

function formatTierDisplayName(tierName?: string | null): string {
  const key = (tierName || '').toLowerCase()
  if (key === 'pro' || key === 'studio_pro') return 'Operator Pro'
  if (key === 'studio') return 'Agency Scale'
  if (key === 'enterprise') return 'Enterprise'
  if (key === 'starter') return 'Creator Studio'
  if (key === 'hobbyist') return 'Creator Starter'
  return 'Explorer'
}

export function ProducerStudioWorkspace() {
  const { data: session, status: authStatus } = useSession()
  const [accessState, setAccessState] = useState<'checking' | 'allowed' | 'upgrade_required'>('checking')
  const [activeTab, setActiveTab] = useState<ProducerStudioTab>('team')
  const [loading, setLoading] = useState(true)
  const [savingProfile, setSavingProfile] = useState(false)
  const [forceExpandOnboarding, setForceExpandOnboarding] = useState(false)

  // Brand & Addendum
  const [profile, setProfile] = useState<ProducerProfileDto | null>(null)
  const [brandName, setBrandName] = useState('')
  const [brandLogoUrl, setBrandLogoUrl] = useState('')
  const [primaryColor, setPrimaryColor] = useState('#06b6d4')
  const [supportEmail, setSupportEmail] = useState('')
  const [customTermsUrl, setCustomTermsUrl] = useState('')
  const [hideBranding, setHideBranding] = useState(true)
  const [defaultMaxRounds, setDefaultMaxRounds] = useState(2)
  const [dailyPublicCap, setDailyPublicCap] = useState(200)
  const [addendumChecked, setAddendumChecked] = useState(false)

  // Blueprint Delivery, Storyboard MP4 Policy, Sample Showcase Videos & Workflow Templates
  const [allowPhotoLikenessIteration, setAllowPhotoLikenessIteration] = useState(true)
  const [storyboardMp4Policy, setStoryboardMp4Policy] =
    useState<StoryboardMp4Policy>('watermarked_preview')
  const [storyboardMp4AddonPriceUsd, setStoryboardMp4AddonPriceUsd] = useState(99)
  const [storyboardMp4CheckoutUrl, setStoryboardMp4CheckoutUrl] = useState('')
  const [autoProvisionContinuityOnApprove, setAutoProvisionContinuityOnApprove] = useState(false)
  const [defaultShowcaseTitle, setDefaultShowcaseTitle] = useState('')
  const [defaultShowcaseVideoUrl, setDefaultShowcaseVideoUrl] = useState('')
  const [memoirShowcaseVideoUrl, setMemoirShowcaseVideoUrl] = useState('')
  const [realEstateShowcaseVideoUrl, setRealEstateShowcaseVideoUrl] = useState('')
  const [workflowTemplates, setWorkflowTemplates] = useState<ProductionWorkflowTemplate[]>([])
  const [newTemplateName, setNewTemplateName] = useState('')
  const [newTemplateStages, setNewTemplateStages] = useState<
    Array<'previs' | 'clips' | 'scenes' | 'master' | 'localize' | 'promo'>
  >(['previs', 'clips', 'scenes', 'master'])
  const [newTemplateConcurrency, setNewTemplateConcurrency] = useState(4)
  const [newTemplateSoftBudgetPct, setNewTemplateSoftBudgetPct] = useState(80)
  const [newTemplatePreVideoQa, setNewTemplatePreVideoQa] = useState(true)
  const [newTemplateRespectArchival, setNewTemplateRespectArchival] = useState(true)

  // Client Intake
  const [intakeVertical, setIntakeVertical] = useState<string>('custom_production')
  const [intakeLocale, setIntakeLocale] = useState<string>('en')
  const [intakeMode, setIntakeMode] = useState<'single_project' | 'public_lead'>('single_project')
  const [customerLabel, setCustomerLabel] = useState('')
  const [clientPriceUsd, setClientPriceUsd] = useState('300')
  const [creditBudgetCap, setCreditBudgetCap] = useState('950')
  const [maxCustomerTurns, setMaxCustomerTurns] = useState('10')
  const [intakeMaxRounds, setIntakeMaxRounds] = useState('2')
  const [creatingIntake, setCreatingIntake] = useState(false)
  const [generatedIntake, setGeneratedIntake] = useState<{
    shareUrl: string
    embedUrl: string
    iframeSnippet: string
    projectId: string | null
  } | null>(null)
  const [copiedKey, setCopiedKey] = useState<string | null>(null)

  // Continuity Portal & Quarantine
  const [projects, setProjects] = useState<ProjectSummaryItem[]>([])
  const [selectedProjectId, setSelectedProjectId] = useState('')
  const [continuityLocale, setContinuityLocale] = useState('en')
  const [continuityMaxRounds, setContinuityMaxRounds] = useState('2')
  const [clientGroupSlug, setClientGroupSlug] = useState('')
  const [creatingContinuity, setCreatingContinuity] = useState(false)
  const [generatedContinuityUrl, setGeneratedContinuityUrl] = useState<string | null>(null)
  const [submissions, setSubmissions] = useState<SubmissionItem[]>([])
  const [loadingSubmissions, setLoadingSubmissions] = useState(false)
  const [promotingId, setPromotingId] = useState<string | null>(null)
  const [purgingUploads, setPurgingUploads] = useState(false)

  // Team Seats & Locale Routing
  const [members, setMembers] = useState<WorkspaceMemberDto[]>([])
  const [seatUsage, setSeatUsage] = useState<SeatUsageDto | null>(null)
  const [seriesList, setSeriesList] = useState<SeriesSummaryItem[]>([])
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<'project_manager' | 'admin' | 'qa_reviewer'>(
    'project_manager'
  )
  const [inviteCreditLimit, setInviteCreditLimit] = useState('1500')
  const [inviteAllProjects, setInviteAllProjects] = useState(false)
  const [inviteProjectIds, setInviteProjectIds] = useState<string[]>([])
  const [inviteSeriesIds, setInviteSeriesIds] = useState<string[]>([])
  const [invitingMember, setInvitingMember] = useState(false)
  const [resendingMemberId, setResendingMemberId] = useState<string | null>(null)
  const [localePmRouting, setLocalePmRouting] = useState<Record<string, string>>({})
  const [savingRouting, setSavingRouting] = useState(false)

  // Check plan entitlement for Producer & Team
  useEffect(() => {
    if (authStatus === 'loading') return
    if (authStatus !== 'authenticated' || !session?.user) {
      setAccessState('upgrade_required')
      return
    }
    if (isAdminEmail(session.user.email)) {
      setAccessState('allowed')
      return
    }
    let cancelled = false
    const userKey = session.user.id || session.user.email || '__current__'
    void fetchSubscriptionStatusCached({ userKey }).then((payload) => {
      if (cancelled) return
      const allowed = hasProducerTeamAccess({
        subscriptionStatus: payload?.subscription?.status ?? null,
        tierName: payload?.subscription?.tier?.name ?? null,
        collaborationSeats: payload?.subscription?.tier?.collaboration_seats ?? null,
        isAdmin: Boolean(payload?.isAdmin),
      })
      setAccessState(allowed ? 'allowed' : 'upgrade_required')
    })
    return () => {
      cancelled = true
    }
  }, [authStatus, session?.user])

  const copyToClipboard = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopiedKey(key)
      toast.success('Copied to clipboard')
      setTimeout(() => setCopiedKey(null), 2000)
    } catch {
      toast.error('Could not copy to clipboard')
    }
  }

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const [profRes, memRes] = await Promise.all([
        fetch('/api/producer/profile'),
        fetch('/api/workspace/members'),
      ])
      const profJson = await profRes.json().catch(() => ({}))
      if (profJson.success && profJson.profile) {
        const p: ProducerProfileDto = profJson.profile
        setProfile(p)
        setBrandName(p.brandName || '')
        setBrandLogoUrl(p.brandLogoUrl || '')
        setPrimaryColor(p.primaryColor || '#06b6d4')
        setSupportEmail(p.supportEmail || '')
        setCustomTermsUrl(p.customTermsUrl || '')
        setHideBranding(Boolean(p.hideSceneFlowBranding))
        setDefaultMaxRounds(Number(p.defaultMaxRounds || 2))
        setDailyPublicCap(Number(p.dailyPublicIntakeCreditCap || 200))
        setAddendumChecked(Boolean(p.commercialAddendumAcceptedAt))
        setLocalePmRouting(p.localePmRouting || {})
        if (p.blueprintDeliveryConfig) {
          setAllowPhotoLikenessIteration(p.blueprintDeliveryConfig.allowPhotoLikenessIteration !== false)
          setStoryboardMp4Policy(p.blueprintDeliveryConfig.storyboardMp4Policy || 'watermarked_preview')
          setStoryboardMp4AddonPriceUsd(Number(p.blueprintDeliveryConfig.storyboardMp4AddonPriceUsd ?? 99))
          setStoryboardMp4CheckoutUrl(p.blueprintDeliveryConfig.storyboardMp4CheckoutUrl || '')
          setAutoProvisionContinuityOnApprove(
            Boolean(p.blueprintDeliveryConfig.autoProvisionContinuityOnApprove)
          )
          const videos = p.blueprintDeliveryConfig.sampleShowcaseVideos || {}
          setDefaultShowcaseTitle(videos.default?.title || '')
          setDefaultShowcaseVideoUrl(videos.default?.videoUrl || '')
          setMemoirShowcaseVideoUrl(videos.video_memoir?.videoUrl || '')
          setRealEstateShowcaseVideoUrl(videos.real_estate_tour?.videoUrl || '')
        }
        if (Array.isArray(p.workflowTemplates)) {
          setWorkflowTemplates(p.workflowTemplates)
        }
      }

      const memJson = await memRes.json().catch(() => ({}))
      if (memJson.success && Array.isArray(memJson.members)) {
        setMembers(memJson.members)
      }
      if (memJson.success && memJson.seatUsage) {
        setSeatUsage(memJson.seatUsage)
      }

      const userKey = session?.user?.email || (session?.user as { id?: string })?.id
      if (userKey) {
        const [projRes, serRes] = await Promise.all([
          fetch(`/api/projects?userId=${encodeURIComponent(userKey)}&summary=1&pageSize=100`),
          fetch(`/api/series?userId=${encodeURIComponent(userKey)}&pageSize=100`),
        ])
        const projJson = await projRes.json().catch(() => ({}))
        if (projJson.success && Array.isArray(projJson.projects)) {
          const list = projJson.projects.filter(
            (pr: ProjectSummaryItem) => pr.id && !pr.id.startsWith('demo-')
          )
          setProjects(list)
          if (list.length > 0 && !selectedProjectId) {
            setSelectedProjectId(list[0].id)
          }
        }
        const serJson = await serRes.json().catch(() => ({}))
        if (serJson.success && Array.isArray(serJson.series)) {
          setSeriesList(
            serJson.series.filter((s: SeriesSummaryItem) => s.id && !s.id.startsWith('demo-'))
          )
        }
      }
    } catch (err) {
      console.error('[ProducerStudioWorkspace] load error:', err)
    } finally {
      setLoading(false)
    }
  }, [session?.user, selectedProjectId])

  useEffect(() => {
    if (accessState === 'allowed') {
      void loadAll()
    }
  }, [accessState, loadAll])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const params = new URLSearchParams(window.location.search)
    const onboarding = params.get('onboarding')
    const checkout = params.get('checkout')
    const tabParam = params.get('tab') as ProducerStudioTab | null
    if (tabParam && ['team', 'intake', 'continuity', 'brand'].includes(tabParam)) {
      setActiveTab(tabParam)
    }
    if (onboarding === '1' || checkout === 'success') {
      setForceExpandOnboarding(true)
    }
    if (checkout === 'success') {
      toast.success(
        'Founding Operator Pro Studio activated! Complete your 4-step launchpad below.'
      )
      params.delete('checkout')
      const nextQuery = params.toString()
      window.history.replaceState(
        null,
        '',
        nextQuery ? `/dashboard/producer?${nextQuery}` : '/dashboard/producer'
      )
    }
  }, [])

  const loadProjectSubmissions = useCallback(async (projectId: string) => {
    if (!projectId) {
      setSubmissions([])
      return
    }
    setLoadingSubmissions(true)
    try {
      const res = await fetch(
        `/api/share/continuity/manage/promote?projectId=${encodeURIComponent(projectId)}`
      )
      const data = await res.json().catch(() => ({}))
      if (data.success && Array.isArray(data.submissions)) {
        setSubmissions(data.submissions)
      } else {
        setSubmissions([])
      }
    } catch {
      setSubmissions([])
    } finally {
      setLoadingSubmissions(false)
    }
  }, [])

  useEffect(() => {
    if (accessState === 'allowed' && selectedProjectId) {
      void loadProjectSubmissions(selectedProjectId)
      const proj = projects.find((p) => p.id === selectedProjectId)
      const projLocale = proj?.metadata?.clientOrder?.locale
      if (projLocale) {
        setContinuityLocale(projLocale)
      }
    }
  }, [accessState, selectedProjectId, projects, loadProjectSubmissions])

  const handleSaveProfile = async (): Promise<boolean> => {
    setSavingProfile(true)
    try {
      const sampleShowcaseVideos: BlueprintDeliveryConfig['sampleShowcaseVideos'] = {}
      if (defaultShowcaseVideoUrl.trim()) {
        sampleShowcaseVideos.default = {
          title: defaultShowcaseTitle.trim() || 'Example Finished Production',
          videoUrl: defaultShowcaseVideoUrl.trim(),
        }
      }
      if (memoirShowcaseVideoUrl.trim()) {
        sampleShowcaseVideos.video_memoir = {
          title: 'Example Finished Video Memoir',
          videoUrl: memoirShowcaseVideoUrl.trim(),
        }
      }
      if (realEstateShowcaseVideoUrl.trim()) {
        sampleShowcaseVideos.real_estate_tour = {
          title: 'Example Finished Property Tour',
          videoUrl: realEstateShowcaseVideoUrl.trim(),
        }
      }

      const res = await fetch('/api/producer/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          brandName: brandName.trim() || null,
          brandLogoUrl: brandLogoUrl.trim() || null,
          primaryColor: primaryColor.trim() || '#06b6d4',
          supportEmail: supportEmail.trim() || null,
          customTermsUrl: customTermsUrl.trim() || null,
          hideSceneFlowBranding: hideBranding,
          defaultMaxRounds: Number(defaultMaxRounds) || 2,
          dailyPublicIntakeCreditCap: Number(dailyPublicCap) || 200,
          acceptCommercialAddendum: addendumChecked,
          blueprintDeliveryConfig: {
            allowPhotoLikenessIteration,
            storyboardMp4Policy,
            storyboardMp4AddonPriceUsd: Number(storyboardMp4AddonPriceUsd) || 99,
            storyboardMp4CheckoutUrl: storyboardMp4CheckoutUrl.trim() || null,
            autoProvisionContinuityOnApprove,
            sampleShowcaseVideos,
          },
          workflowTemplates,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save Producer Profile')
      }
      setProfile(data.profile)
      toast.success('Producer profile & Commercial Addendum saved')
      return true
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save profile')
      return false
    } finally {
      setSavingProfile(false)
    }
  }

  const handleApplyVerticalPreset = (preset: AppliedVerticalPreset) => {
    setIntakeVertical(preset.vertical)
    setClientPriceUsd(String(preset.clientPriceUsd))
    setCreditBudgetCap(String(preset.creditBudgetCap))
    setMaxCustomerTurns(String(preset.maxCustomerTurns))
    setIntakeMaxRounds(String(preset.intakeMaxRounds))
    setActiveTab('intake')
    toast.success('Vertical pricing & credit ceiling preset applied to Client Intake')
  }

  const handleCreateIntakeLink = async () => {
    if (!profile?.commercialAddendumAcceptedAt) {
      setActiveTab('brand')
      toast.error('Please accept and save the Commercial Producer Addendum first.')
      return
    }
    setCreatingIntake(true)
    try {
      const res = await fetch('/api/intake/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vertical: intakeVertical,
          mode: intakeMode,
          locale: intakeLocale,
          customerLabel: customerLabel.trim() || undefined,
          clientPriceUsd: Number(clientPriceUsd) > 0 ? Number(clientPriceUsd) : undefined,
          creditBudgetCap: Number(creditBudgetCap) > 0 ? Number(creditBudgetCap) : undefined,
          maxCustomerTurns: Number(maxCustomerTurns) || 8,
          maxFeedbackRounds: Number(intakeMaxRounds) || 2,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate intake link')
      }
      setGeneratedIntake({
        shareUrl: data.hostedUrl || data.shareUrl,
        embedUrl: data.embedUrl,
        iframeSnippet: data.iframeSnippet,
        projectId: data.projectId || null,
      })
      toast.success('Client Onboarding Interview link generated!')
      void loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create intake link')
    } finally {
      setCreatingIntake(false)
    }
  }

  const handleCreateContinuityLink = async () => {
    if (!selectedProjectId) {
      toast.error('Select a project first')
      return
    }
    setCreatingContinuity(true)
    try {
      const res = await fetch('/api/share/continuity/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          projectId: selectedProjectId,
          clientMode: true,
          locale: continuityLocale,
          maxRounds: Number(continuityMaxRounds) || 2,
          clientGroupSlug: clientGroupSlug.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to generate Continuity Portal link')
      }
      setGeneratedContinuityUrl(data.url || data.shareUrl)
      toast.success('Continuity Upload & Approval Portal ready!')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to create Continuity link')
    } finally {
      setCreatingContinuity(false)
    }
  }

  const handlePromoteSubmission = async (submissionId: string) => {
    if (!selectedProjectId) return
    setPromotingId(submissionId)
    try {
      const res = await fetch('/api/share/continuity/manage/promote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          submissionId,
          projectId: selectedProjectId,
          saveToReusableVault: true,
          clientGroupSlug: clientGroupSlug.trim() || undefined,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to promote photo')
      }
      toast.success('Photo promoted to Project Continuity & Client Reference Vault')
      void loadProjectSubmissions(selectedProjectId)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Promotion failed')
    } finally {
      setPromotingId(null)
    }
  }

  const handlePurgeProjectUploads = async () => {
    if (!selectedProjectId || submissions.length === 0) return
    setPurgingUploads(true)
    try {
      const res = await fetch(
        `/api/share/continuity/manage/promote?projectId=${encodeURIComponent(selectedProjectId)}`,
        { method: 'DELETE' }
      )
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to purge raw client uploads')
      }
      toast.success(`Purged ${data.deletedCount ?? 0} raw client upload(s) after delivery`)
      void loadProjectSubmissions(selectedProjectId)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Purge failed')
    } finally {
      setPurgingUploads(false)
    }
  }

  const handleInviteMember = async () => {
    if (!inviteEmail.trim()) {
      toast.error('Enter a team member email')
      return
    }
    setInvitingMember(true)
    try {
      const res = await fetch('/api/workspace/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          role: inviteRole,
          accessAllProjects: inviteRole === 'admin' ? true : inviteAllProjects,
          monthlyCreditLimit:
            inviteRole === 'qa_reviewer'
              ? 0
              : Number(inviteCreditLimit) > 0
                ? Number(inviteCreditLimit)
                : null,
          projectIds: inviteProjectIds,
          seriesIds: inviteSeriesIds,
        }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to add team member')
      }
      setInviteEmail('')
      setInviteProjectIds([])
      setInviteSeriesIds([])
      toast.success(
        data.emailSent
          ? 'Team invitation sent via email & invite link ready'
          : 'Team member saved — copy their invite link below to onboard'
      )
      void loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to invite member')
    } finally {
      setInvitingMember(false)
    }
  }

  const handleResendInvite = async (memberId: string) => {
    setResendingMemberId(memberId)
    try {
      const res = await fetch('/api/workspace/members', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, resendInvite: true }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to resend invite')
      }
      toast.success(
        data.emailSent
          ? 'Fresh invitation email sent!'
          : 'Fresh invite link generated — copy it below'
      )
      void loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not resend invitation')
    } finally {
      setResendingMemberId(null)
    }
  }

  const handleSaveLocaleRouting = async () => {
    setSavingRouting(true)
    try {
      const res = await fetch('/api/producer/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ localePmRouting }),
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to save locale routing')
      }
      toast.success('Locale PM auto-routing rules saved')
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to save locale routing')
    } finally {
      setSavingRouting(false)
    }
  }

  const handleRevokeMember = async (memberId: string) => {
    try {
      const res = await fetch(`/api/workspace/members?memberId=${encodeURIComponent(memberId)}`, {
        method: 'DELETE',
      })
      const data = await res.json()
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Failed to revoke access')
      }
      toast.success('Team member access revoked')
      void loadAll()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke member')
    }
  }

  const toggleProjectAssignmentSelection = (projectId: string) => {
    setInviteProjectIds((prev) =>
      prev.includes(projectId) ? prev.filter((id) => id !== projectId) : [...prev, projectId]
    )
  }

  const toggleSeriesAssignmentSelection = (seriesId: string) => {
    setInviteSeriesIds((prev) =>
      prev.includes(seriesId) ? prev.filter((id) => id !== seriesId) : [...prev, seriesId]
    )
  }

  const addendumAccepted = Boolean(profile?.commercialAddendumAcceptedAt)
  const pendingQuarantineCount = useMemo(
    () =>
      submissions.filter(
        (s) => s.quarantine_status !== 'promoted' && s.quarantine_status !== 'rejected'
      ).length,
    [submissions]
  )
  const activeMembersCount = useMemo(
    () => members.filter((m) => m.status !== 'revoked').length,
    [members]
  )

  if (accessState === 'checking') {
    return (
      <ProductPageShell>
        <div className="space-y-4 py-6">
          <div className="h-14 w-80 rounded-xl bg-slate-800/60 animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-24 rounded-xl border border-slate-800 bg-slate-900/60 animate-pulse" />
            ))}
          </div>
          <div className="h-96 rounded-xl border border-slate-800 bg-slate-900/60 animate-pulse" />
        </div>
      </ProductPageShell>
    )
  }

  if (accessState === 'upgrade_required') {
    return (
      <ProductPageShell>
        <ProductPageHeader
          icon={<Briefcase className="h-6 w-6" />}
          eyebrow="Producer & Team Studio"
          title="Producer & Team"
          subtitle="White-label client portals, Continuity quarantine, and multi-PM seat governance."
          accent="product"
        />
        <div className="rounded-2xl border border-indigo-500/30 bg-gradient-to-br from-slate-900 via-slate-950 to-indigo-950/40 p-8 max-w-2xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-3 py-1 text-xs font-semibold text-indigo-200 mb-4">
            <Lock className="w-3.5 h-3.5" />
            Operator Pro &amp; Agency Scale Feature
          </div>
          <h2 className="text-xl font-bold text-white">
            Upgrade to unlock Producer &amp; Team Operations
          </h2>
          <p className="mt-2 text-sm text-slate-300 leading-relaxed">
            Producer &amp; Team is included on <strong className="text-white">Operator Pro ($149/mo · 3 team seats)</strong> and{' '}
            <strong className="text-white">Agency Scale ($599/mo · 10 team seats)</strong>. Run 100% white-label client intake interviews, Continuity upload portals with automatic EXIF stripping, Series delegation, and PM credit guardrails.
          </p>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <Link href="/dashboard/settings/billing">
              <Button variant="primary" className="inline-flex items-center gap-2">
                View Plans &amp; Upgrade
                <ArrowRight className="w-4 h-4" />
              </Button>
            </Link>
            <Link href="/dashboard">
              <Button variant="outline" className="border-slate-700 text-slate-200 hover:bg-slate-800">
                Back to Dashboard
              </Button>
            </Link>
          </div>
        </div>
      </ProductPageShell>
    )
  }

  return (
    <ProductPageShell>
      {/* Production Stage-Aligned Header */}
      <ProductPageHeader
        icon={<Briefcase className="h-6 w-6" />}
        eyebrow={`Producer & Team · ${formatTierDisplayName(profile?.tierName || seatUsage?.tierName)}`}
        title="Producer & Team"
        subtitle="Operate white-label client intake portals, Continuity quarantine promotion, and multi-PM studio seats."
        accent="product"
        secondaryActions={
          <Link href="/dashboard/projects">
            <Button
              variant="outline"
              size="sm"
              className="border-slate-700 bg-slate-900/70 text-slate-200 hover:bg-slate-800"
            >
              <FolderKanban className="w-4 h-4 mr-1.5 text-amber-400" />
              Client Triage
            </Button>
          </Link>
        }
        primaryAction={
          <Link href="/dashboard/clients">
            <Button
              variant="primary"
              size="sm"
              className="bg-gradient-to-r from-cyan-600 to-indigo-600 hover:from-cyan-500 hover:to-indigo-500"
            >
              <Layers className="w-4 h-4 mr-1.5" />
              Clients &amp; Agency Ops
            </Button>
          </Link>
        }
      />

      {loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-24 rounded-xl border border-slate-800 bg-slate-900/60 animate-pulse"
              />
            ))}
          </div>
          <div className="h-80 rounded-xl border border-slate-800 bg-slate-900/60 animate-pulse" />
        </div>
      ) : (
        <div className="space-y-6">
          {/* Studio Telemetry Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-800 bg-slate-900/80 px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Studio Brand
                </p>
                <p className="text-sm font-semibold text-white truncate mt-0.5">
                  {brandName.trim() || 'Not configured'}
                </p>
                <p className="text-[11px] text-cyan-300/90 mt-0.5">
                  {hideBranding && profile?.whiteLabelEligible !== false
                    ? '100% White-Label Active'
                    : 'Co-Branded Portals'}
                </p>
              </div>
              <div
                className="h-9 w-9 rounded-lg border border-slate-700 shrink-0 flex items-center justify-center"
                style={{ backgroundColor: `${primaryColor || '#06b6d4'}22` }}
              >
                <Palette className="w-4 h-4" style={{ color: primaryColor || '#06b6d4' }} />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setActiveTab('team')}
              className="text-left rounded-xl border border-slate-800 bg-slate-900/80 hover:border-indigo-500/40 px-4 py-3.5 flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Team Seats
                </p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {seatUsage
                    ? seatUsage.unlimited
                      ? `${seatUsage.usedSeats} Active (Unlimited)`
                      : `${seatUsage.usedSeats} / ${seatUsage.totalSeats} Seats Used`
                    : `${activeMembersCount + 1} Seat(s)`}
                </p>
                <p className="text-[11px] text-indigo-300 mt-0.5">
                  {activeMembersCount} invited / active collaborator{activeMembersCount === 1 ? '' : 's'}
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg border border-indigo-500/30 bg-indigo-500/15 text-indigo-300 shrink-0 flex items-center justify-center">
                <Users className="w-4 h-4" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('brand')}
              className="text-left rounded-xl border border-slate-800 bg-slate-900/80 hover:border-emerald-500/40 px-4 py-3.5 flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Commercial Addendum
                </p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {addendumAccepted ? 'Active & Verified' : 'Acceptance Required'}
                </p>
                <p
                  className={`text-[11px] mt-0.5 ${
                    addendumAccepted ? 'text-emerald-400' : 'text-amber-300'
                  }`}
                >
                  {addendumAccepted
                    ? `Version ${profile?.commercialAddendumVersion || 'v1'}`
                    : 'Required before generating client links'}
                </p>
              </div>
              <div
                className={`h-9 w-9 rounded-lg border shrink-0 flex items-center justify-center ${
                  addendumAccepted
                    ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-400'
                    : 'border-amber-500/30 bg-amber-500/15 text-amber-300'
                }`}
              >
                {addendumAccepted ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <AlertTriangle className="w-4 h-4" />
                )}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('continuity')}
              className="text-left rounded-xl border border-slate-800 bg-slate-900/80 hover:border-purple-500/40 px-4 py-3.5 flex items-center justify-between gap-3 transition-colors"
            >
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Quarantine Queue
                </p>
                <p className="text-sm font-semibold text-white mt-0.5">
                  {pendingQuarantineCount === 0
                    ? 'All Clear'
                    : `${pendingQuarantineCount} Staged Upload${pendingQuarantineCount === 1 ? '' : 's'}`}
                </p>
                <p className="text-[11px] text-purple-300 mt-0.5">
                  {projects.length} project{projects.length === 1 ? '' : 's'} · EXIF GPS stripped
                </p>
              </div>
              <div className="h-9 w-9 rounded-lg border border-purple-500/30 bg-purple-500/15 text-purple-300 shrink-0 flex items-center justify-center">
                <ImageIcon className="w-4 h-4" />
              </div>
            </button>
          </div>

          {/* Guided 4-Step First-Run Launchpad (collapsible studio bar) */}
          <ProducerOnboardingWizard
            defaultExpanded={forceExpandOnboarding || !addendumAccepted || !brandName.trim()}
            brandName={brandName}
            onBrandNameChange={setBrandName}
            primaryColor={primaryColor}
            onPrimaryColorChange={setPrimaryColor}
            hideBranding={hideBranding}
            onHideBrandingChange={setHideBranding}
            addendumChecked={addendumChecked}
            onAddendumCheckedChange={setAddendumChecked}
            addendumAccepted={addendumAccepted}
            whiteLabelEligible={profile?.whiteLabelEligible}
            savingProfile={savingProfile}
            onSaveProfile={handleSaveProfile}
            currentIntakeVertical={intakeVertical}
            onApplyVerticalPreset={handleApplyVerticalPreset}
            creatingIntake={creatingIntake}
            onCreateIntakeLink={handleCreateIntakeLink}
            generatedIntake={generatedIntake}
            onCopyText={copyToClipboard}
            copiedKey={copiedKey}
          />

          {/* Production Stage Folder Tabs */}
          <div>
            <ProductTabList
              variant="folder"
              accent="product"
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as ProducerStudioTab)}
              tabs={[
                {
                  key: 'team',
                  label: 'Team & Seats',
                  icon: <Users className="w-4 h-4" />,
                  count: activeMembersCount,
                },
                {
                  key: 'intake',
                  label: 'Client Intake',
                  icon: <MessageSquare className="w-4 h-4" />,
                },
                {
                  key: 'continuity',
                  label: 'Continuity & Quarantine',
                  icon: <ImageIcon className="w-4 h-4" />,
                  count: pendingQuarantineCount,
                  attention: pendingQuarantineCount > 0 ? 'stale' : undefined,
                },
                {
                  key: 'brand',
                  label: 'Brand & Legal',
                  icon: <ShieldCheck className="w-4 h-4" />,
                  attention: addendumAccepted ? 'ready' : 'missing',
                },
              ]}
            />

            {/* TAB 1: TEAM & SEATS + LOCALE ROUTING */}
            {activeTab === 'team' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-2">
                {/* Left 7 cols: Active Team Roster & Locale Auto-Routing */}
                <div className="xl:col-span-7 space-y-5">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-semibold text-white">Studio Team Roster</h2>
                        <p className="text-xs text-slate-400">
                          Manage workspace Admins, Project Managers, and zero-credit QA Reviewers.
                        </p>
                      </div>
                      {seatUsage && (
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium ${
                            seatUsage.remainingSeats === 0 && !seatUsage.unlimited
                              ? 'border-amber-500/40 bg-amber-950/40 text-amber-200'
                              : 'border-indigo-500/35 bg-indigo-950/40 text-indigo-200'
                          }`}
                        >
                          <Users className="w-3.5 h-3.5" />
                          {seatUsage.unlimited
                            ? `${seatUsage.usedSeats} seats (Unlimited)`
                            : `${seatUsage.usedSeats} / ${seatUsage.totalSeats} seats`}
                        </span>
                      )}
                    </div>

                    {members.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/50 p-6 text-center">
                        <Users className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                        <p className="text-sm font-medium text-slate-300">No team members invited yet</p>
                        <p className="text-xs text-slate-500 mt-1">
                          Invite a Project Manager or QA Reviewer on the right to delegate projects, series, and monthly credit caps.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {members.map((m) => (
                          <div
                            key={m.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3"
                          >
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-medium text-white truncate">
                                  {m.memberEmail}
                                </span>
                                <span className="rounded-full bg-indigo-500/15 border border-indigo-500/30 px-2 py-0.5 text-[11px] font-medium text-indigo-200">
                                  {m.role === 'admin'
                                    ? 'Admin'
                                    : m.role === 'qa_reviewer'
                                      ? 'QA Reviewer'
                                      : 'Project Manager'}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[11px] capitalize ${
                                    m.status === 'active'
                                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                                      : 'bg-slate-800 text-slate-300 border border-slate-700'
                                  }`}
                                >
                                  {m.status}
                                </span>
                              </div>
                              <div className="text-xs text-slate-400 mt-1">
                                {m.accessAllProjects
                                  ? 'All Projects & Series'
                                  : `${m.assignedProjectIds.length} project(s) · ${m.assignedSeriesIds?.length || 0} series`}{' '}
                                · Credits this month: {m.creditsUsedMonth.toLocaleString()}
                                {m.role === 'qa_reviewer'
                                  ? ' (Review Only · 0 cr)'
                                  : m.monthlyCreditLimit
                                    ? ` / ${m.monthlyCreditLimit.toLocaleString()}`
                                    : ' (No cap)'}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {m.inviteUrl && (
                                <button
                                  type="button"
                                  onClick={() => copyToClipboard(`invite-${m.id}`, m.inviteUrl || '')}
                                  className="inline-flex items-center gap-1 rounded-lg border border-cyan-500/30 bg-cyan-950/30 px-2.5 py-1.5 text-xs text-cyan-200 hover:bg-cyan-900/40"
                                >
                                  {copiedKey === `invite-${m.id}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                  Copy Invite
                                </button>
                              )}
                              {m.status === 'invited' && (
                                <button
                                  type="button"
                                  disabled={resendingMemberId === m.id}
                                  onClick={() => handleResendInvite(m.id)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/30 bg-indigo-950/30 px-2.5 py-1.5 text-xs text-indigo-200 hover:bg-indigo-900/40 disabled:opacity-50"
                                >
                                  <Mail className="w-3.5 h-3.5" />
                                  {resendingMemberId === m.id ? 'Sending…' : 'Resend'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRevokeMember(m.id)}
                                className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-950/30 px-2.5 py-1.5 text-xs text-red-300 hover:bg-red-900/40"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Revoke
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Locale Auto-Routing Matrix */}
                  {members.some((m) => m.status === 'active' && m.memberUserId) && (
                    <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
                            <Globe className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="text-sm font-semibold text-white">
                              Locale Auto-Routing for Client Intakes
                            </h3>
                            <p className="text-xs text-slate-400">
                              Automatically route new client intake orders to the right-language PM.
                            </p>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={savingRouting}
                          onClick={handleSaveLocaleRouting}
                          className="border border-slate-700 text-xs"
                        >
                          {savingRouting ? 'Saving…' : 'Save Locale Routing'}
                        </Button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {ROUTING_LOCALE_ROWS.map((row) => (
                          <div
                            key={row.code}
                            className="flex items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/70 px-3 py-2"
                          >
                            <span className="text-xs text-slate-200 truncate">{row.label}</span>
                            <select
                              aria-label={`Auto-assign PM for ${row.label}`}
                              value={localePmRouting[row.code] || '__none__'}
                              onChange={(e) => {
                                const val = e.target.value
                                setLocalePmRouting((prev) => {
                                  const next = { ...prev }
                                  if (!val || val === '__none__') delete next[row.code]
                                  else next[row.code] = val
                                  return next
                                })
                              }}
                              className="bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200 max-w-[155px] truncate"
                            >
                              <option value="__none__">Unassigned</option>
                              {members
                                .filter((m) => m.status === 'active' && m.memberUserId)
                                .map((m) => (
                                  <option key={m.id} value={m.memberUserId || ''}>
                                    {m.memberEmail}
                                  </option>
                                ))}
                            </select>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Right 5 cols: Invite & Delegate Console */}
                <div className="xl:col-span-5">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                        <Plus className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-base font-semibold text-white">
                          Invite &amp; Delegate Access
                        </h2>
                        <p className="text-xs text-slate-400">
                          Assign roles, credit guardrails, and project or series scope.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Team Member Email
                        </label>
                        <Input
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="pm@yourstudio.com"
                          className="bg-slate-950 border-slate-700 text-white"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            Role
                          </label>
                          <select
                            value={inviteRole}
                            onChange={(e) => {
                              const v = e.target.value
                              setInviteRole(
                                v === 'admin'
                                  ? 'admin'
                                  : v === 'qa_reviewer'
                                    ? 'qa_reviewer'
                                    : 'project_manager'
                              )
                            }}
                            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
                          >
                            <option value="project_manager">Project Manager (No Delete)</option>
                            <option value="qa_reviewer">QA Reviewer (0 Credits)</option>
                            <option value="admin">Workspace Admin (All Access)</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            Monthly Credit Cap
                          </label>
                          <Input
                            type="number"
                            min={0}
                            disabled={inviteRole === 'qa_reviewer'}
                            value={inviteRole === 'qa_reviewer' ? '0' : inviteCreditLimit}
                            onChange={(e) => setInviteCreditLimit(e.target.value)}
                            placeholder="1500"
                            className="bg-slate-950 border-slate-700 text-white disabled:opacity-50"
                          />
                        </div>
                      </div>

                      {inviteRole !== 'admin' && (
                        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3.5 space-y-3">
                          <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={inviteAllProjects}
                              onChange={(e) => setInviteAllProjects(e.target.checked)}
                              className="rounded border-slate-600 bg-slate-800 text-cyan-500"
                            />
                            Grant access to all workspace projects &amp; series
                          </label>

                          {!inviteAllProjects && projects.length > 0 && (
                            <div className="pt-1">
                              <p className="text-[11px] text-slate-400 mb-1.5">
                                Assign standalone projects:
                              </p>
                              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                {projects.map((p) => {
                                  const checked = inviteProjectIds.includes(p.id)
                                  return (
                                    <button
                                      key={p.id}
                                      type="button"
                                      onClick={() => toggleProjectAssignmentSelection(p.id)}
                                      className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${
                                        checked
                                          ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      {p.title}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )}

                          {!inviteAllProjects && seriesList.length > 0 && (
                            <div className="pt-2 border-t border-slate-800">
                              <p className="text-[11px] text-slate-400 mb-1.5 inline-flex items-center gap-1.5">
                                <Library className="w-3.5 h-3.5 text-cyan-400" />
                                Delegate full Series (Bible + all episodes):
                              </p>
                              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                                {seriesList.map((s) => {
                                  const checked = inviteSeriesIds.includes(s.id)
                                  return (
                                    <button
                                      key={s.id}
                                      type="button"
                                      onClick={() => toggleSeriesAssignmentSelection(s.id)}
                                      className={`rounded-full px-2.5 py-1 text-xs border transition-colors ${
                                        checked
                                          ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                                          : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                                      }`}
                                    >
                                      {s.title}
                                      {typeof s.episodeCount === 'number'
                                        ? ` (${s.episodeCount} ep)`
                                        : ''}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <Button
                        variant="primary"
                        onClick={handleInviteMember}
                        disabled={invitingMember}
                        className="w-full flex items-center justify-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        {invitingMember ? 'Saving…' : 'Invite / Update Team Member'}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: CLIENT INTAKE */}
            {activeTab === 'intake' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-2">
                <div className="xl:col-span-7 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-5">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-cyan-500/15 border border-cyan-500/30 text-cyan-400">
                      <MessageSquare className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-semibold text-white">
                        Client Onboarding Interview (Blueprint Intake)
                      </h2>
                      <p className="text-xs text-slate-400">
                        Voice + text conversational interviewer across 14 languages. Automatically builds a Draft Project Blueprint and Continuity checklist when submitted.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Service Vertical
                      </label>
                      <select
                        value={intakeVertical}
                        onChange={(e) => setIntakeVertical(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        {VERTICAL_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Default Client Language
                      </label>
                      <select
                        value={intakeLocale}
                        onChange={(e) => setIntakeLocale(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        {LOCALE_OPTIONS.map((loc) => (
                          <option key={loc.value} value={loc.value}>
                            {loc.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Token Mode
                      </label>
                      <select
                        value={intakeMode}
                        onChange={(e) =>
                          setIntakeMode(
                            e.target.value === 'public_lead' ? 'public_lead' : 'single_project'
                          )
                        }
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        <option value="single_project">Paid Single-Project Order (Recommended)</option>
                        <option value="public_lead">Public Website Lead-Capture Widget</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Customer / Order Label (Optional)
                      </label>
                      <Input
                        value={customerLabel}
                        onChange={(e) => setCustomerLabel(e.target.value)}
                        placeholder="e.g., Robert & Margaret 50th Anniversary"
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Client Price ($ USD)
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={clientPriceUsd}
                        onChange={(e) => setClientPriceUsd(e.target.value)}
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Project Credit Cap
                      </label>
                      <Input
                        type="number"
                        min={0}
                        value={creditBudgetCap}
                        onChange={(e) => setCreditBudgetCap(e.target.value)}
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Max Interview Turns
                      </label>
                      <Input
                        type="number"
                        min={3}
                        max={16}
                        value={maxCustomerTurns}
                        onChange={(e) => setMaxCustomerTurns(e.target.value)}
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Included Revisions
                      </label>
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        value={intakeMaxRounds}
                        onChange={(e) => setIntakeMaxRounds(e.target.value)}
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      variant="primary"
                      onClick={handleCreateIntakeLink}
                      disabled={creatingIntake}
                      className="flex items-center gap-2"
                    >
                      <Sparkles className="w-4 h-4" />
                      {creatingIntake ? 'Generating…' : 'Generate Client Intake Link & Embed Code'}
                    </Button>
                  </div>
                </div>

                <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-slate-900/75 p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-4">
                    <div>
                      <h3 className="text-sm font-semibold text-white">Portal Delivery Output</h3>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Share the hosted interview URL directly or embed inside your post-checkout page.
                      </p>
                    </div>

                    {generatedIntake ? (
                      <div className="space-y-4">
                        <div className="rounded-xl border border-cyan-500/30 bg-slate-950/90 p-3.5 space-y-2">
                          <div className="flex items-center justify-between text-xs text-slate-300">
                            <span className="font-semibold text-cyan-300">Direct Client Intake URL</span>
                            <div className="flex items-center gap-2">
                              <a
                                href={generatedIntake.shareUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-cyan-400 hover:underline"
                              >
                                Preview <ExternalLink className="w-3 h-3" />
                              </a>
                              <button
                                type="button"
                                onClick={() => copyToClipboard('intake-url', generatedIntake.shareUrl)}
                                className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700"
                              >
                                {copiedKey === 'intake-url' ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                Copy
                              </button>
                            </div>
                          </div>
                          <code className="block truncate rounded bg-black/50 px-3 py-2 text-xs text-slate-200">
                            {generatedIntake.shareUrl}
                          </code>
                        </div>

                        <div className="rounded-xl border border-slate-800 bg-slate-950/90 p-3.5 space-y-2">
                          <div className="flex items-center justify-between text-xs text-slate-300">
                            <span className="font-semibold text-cyan-300">Website Embed Snippet</span>
                            <button
                              type="button"
                              onClick={() =>
                                copyToClipboard('intake-iframe', generatedIntake.iframeSnippet)
                              }
                              className="inline-flex items-center gap-1 rounded bg-slate-800 px-2 py-1 text-slate-200 hover:bg-slate-700"
                            >
                              {copiedKey === 'intake-iframe' ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              Copy &lt;iframe&gt;
                            </button>
                          </div>
                          <pre className="overflow-x-auto rounded bg-black/50 p-3 text-[11px] text-slate-300">
                            {generatedIntake.iframeSnippet}
                          </pre>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/50 p-6 text-center">
                        <MessageSquare className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                        <p className="text-sm font-medium text-slate-300">No link generated yet</p>
                        <p className="text-xs text-slate-500 mt-1">
                          Configure a vertical and budget cap on the left, then generate a branded intake link.
                        </p>
                      </div>
                    )}
                  </div>

                  {!addendumAccepted && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 p-3 text-xs text-amber-200 flex items-center justify-between gap-2">
                      <span>Accept the Commercial Producer Addendum before generating links.</span>
                      <button
                        type="button"
                        onClick={() => setActiveTab('brand')}
                        className="shrink-0 font-semibold text-amber-300 hover:text-white underline"
                      >
                        Review →
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: CONTINUITY & QUARANTINE */}
            {activeTab === 'continuity' && (
              <div className="space-y-5 pt-2">
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-lg bg-purple-500/15 border border-purple-500/30 text-purple-400">
                        <ImageIcon className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-semibold text-white">
                          Shared Continuity Upload Portal &amp; Quarantine
                        </h2>
                        <p className="text-xs text-slate-400">
                          Collect client photos with automatic EXIF GPS stripping, then promote verified assets into Project Continuity &amp; Reusable Client Vaults.
                        </p>
                      </div>
                    </div>
                    {selectedProjectId && (
                      <button
                        type="button"
                        onClick={() => void loadProjectSubmissions(selectedProjectId)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300 hover:text-white"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Refresh Uploads
                      </button>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                    <div className="md:col-span-4">
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Target Project
                      </label>
                      <select
                        value={selectedProjectId}
                        onChange={(e) => setSelectedProjectId(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                      >
                        {projects.length === 0 ? (
                          <option value="">No projects found</option>
                        ) : (
                          projects.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))
                        )}
                      </select>
                    </div>
                    <div className="md:col-span-3">
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Reusable Client Vault Slug
                      </label>
                      <Input
                        value={clientGroupSlug}
                        onChange={(e) => setClientGroupSlug(e.target.value)}
                        placeholder="e.g., smith-family"
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-xs font-medium text-slate-300 mb-1">Locale</label>
                      <select
                        value={continuityLocale}
                        onChange={(e) => setContinuityLocale(e.target.value)}
                        className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-sm text-white"
                      >
                        {LOCALE_OPTIONS.map((loc) => (
                          <option key={loc.value} value={loc.value}>
                            {loc.value}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="md:col-span-1">
                      <label className="block text-xs font-medium text-slate-300 mb-1">Rounds</label>
                      <Input
                        type="number"
                        min={1}
                        max={10}
                        value={continuityMaxRounds}
                        onChange={(e) => setContinuityMaxRounds(e.target.value)}
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <Button
                        variant="primary"
                        onClick={handleCreateContinuityLink}
                        disabled={creatingContinuity || !selectedProjectId}
                        className="w-full flex items-center justify-center gap-1.5 text-xs"
                      >
                        <ImageIcon className="w-3.5 h-3.5" />
                        {creatingContinuity ? 'Creating…' : 'Create Portal Link'}
                      </Button>
                    </div>
                  </div>

                  {generatedContinuityUrl && (
                    <div className="rounded-lg border border-purple-500/30 bg-slate-950/90 p-3 flex items-center justify-between gap-3">
                      <code className="truncate text-xs text-purple-200">
                        {generatedContinuityUrl}
                      </code>
                      <div className="flex items-center gap-2 shrink-0">
                        <a
                          href={generatedContinuityUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-purple-300 hover:underline"
                        >
                          Open <ExternalLink className="w-3 h-3" />
                        </a>
                        <button
                          type="button"
                          onClick={() => copyToClipboard('cont-url', generatedContinuityUrl)}
                          className="inline-flex items-center gap-1 rounded bg-slate-800 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-700"
                        >
                          {copiedKey === 'cont-url' ? (
                            <Check className="w-3 h-3 text-emerald-400" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          Copy
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Quarantine Staging Grid */}
                <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-white">
                      Quarantine Staging Review ({submissions.length})
                    </h3>
                    {submissions.length > 0 && (
                      <button
                        type="button"
                        disabled={purgingUploads}
                        onClick={handlePurgeProjectUploads}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/35 bg-rose-950/30 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/40 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        {purgingUploads ? 'Purging…' : 'Purge Raw Client Uploads After Delivery'}
                      </button>
                    )}
                  </div>

                  {loadingSubmissions ? (
                    <p className="text-xs text-slate-500">Loading customer uploads…</p>
                  ) : submissions.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700/80 bg-slate-950/50 p-8 text-center">
                      <ImageIcon className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                      <p className="text-sm font-medium text-slate-300">
                        No quarantined client uploads for this project
                      </p>
                      <p className="text-xs text-slate-500 mt-1">
                        Generate a Continuity Upload link above to let clients submit cast, location, or prop reference photos.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {submissions.map((sub) => (
                        <div
                          key={sub.id}
                          className="rounded-xl border border-slate-800 bg-slate-950/80 p-3.5 flex flex-col justify-between gap-3"
                        >
                          <div className="flex items-start gap-3">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={sub.blob_url}
                              alt={sub.slot_label}
                              className="w-16 h-16 rounded-lg object-cover border border-slate-700 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-white truncate">
                                {sub.slot_label}
                              </div>
                              <div className="text-[11px] text-slate-400 capitalize">
                                Slot: {sub.slot_type} ·{' '}
                                {sub.exif_stripped ? 'EXIF GPS Stripped' : 'Staged'}
                              </div>
                              {sub.caption && (
                                <p className="text-[11px] text-slate-300 mt-1 line-clamp-2">
                                  {sub.caption}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800">
                            <span
                              className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                                sub.quarantine_status === 'promoted'
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : sub.quarantine_status === 'flagged'
                                    ? 'bg-red-500/20 text-red-300'
                                    : 'bg-cyan-500/20 text-cyan-300'
                              }`}
                            >
                              {sub.quarantine_status}
                            </span>
                            {sub.quarantine_status !== 'promoted' &&
                              sub.quarantine_status !== 'flagged' && (
                                <button
                                  type="button"
                                  disabled={promotingId === sub.id}
                                  onClick={() => handlePromoteSubmission(sub.id)}
                                  className="rounded-lg bg-indigo-600 hover:bg-indigo-500 px-2.5 py-1 text-xs font-medium text-white disabled:opacity-50"
                                >
                                  {promotingId === sub.id ? 'Promoting…' : 'Promote to Continuity'}
                                </button>
                              )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: BRAND & LEGAL */}
            {activeTab === 'brand' && (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 pt-2">
                <div className="xl:col-span-8 rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
                        <ShieldCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <h2 className="text-base font-semibold text-white">
                          Commercial Producer Addendum &amp; White-Label Identity
                        </h2>
                        <p className="text-xs text-slate-400">
                          Required once before generating public or white-labeled Customer portals.
                        </p>
                      </div>
                    </div>
                    {addendumAccepted ? (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 px-3 py-1 text-xs font-medium text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Addendum Active ({profile?.commercialAddendumVersion || 'v1'})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 border border-amber-500/40 px-3 py-1 text-xs font-medium text-amber-300">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Acceptance Required
                      </span>
                    )}
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 text-xs text-slate-300 space-y-2">
                    <p className="font-medium text-white">
                      Zero End-Customer Privity &amp; Biometric/Estate Shield
                    </p>
                    <p>
                      You act as the sole Merchant of Record and contracting party for your End-Customers. SceneFlow AI LLC has zero contractual privity with your Customers, processes customer uploads in isolated quarantine without penalizing your account standing, and requires mandatory clickwrap media/likeness consent on every client portal. Live interactive consent is strictly required for any custom voice cloning.
                    </p>
                    <label className="flex items-start gap-2.5 pt-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={addendumChecked}
                        onChange={(e) => setAddendumChecked(e.target.checked)}
                        className="mt-0.5 rounded border-slate-600 bg-slate-800 text-cyan-500 focus:ring-cyan-500"
                      />
                      <span className="text-slate-200">
                        I accept the{' '}
                        <Link
                          href="/terms#commercial-producer-addendum"
                          target="_blank"
                          className="text-cyan-400 hover:underline"
                        >
                          Commercial Production Services &amp; Zero-Privity Addendum (§5.1 &amp; §12.2)
                        </Link>{' '}
                        and attest that I will secure valid client rights for all commercial deliverables.
                      </span>
                    </label>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Studio / Brand Name (shown on all Client Portals)
                      </label>
                      <Input
                        value={brandName}
                        onChange={(e) => setBrandName(e.target.value)}
                        placeholder="e.g., Heritage Memoir Films"
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Brand Logo URL (HTTPS)
                      </label>
                      <Input
                        value={brandLogoUrl}
                        onChange={(e) => setBrandLogoUrl(e.target.value)}
                        placeholder="https://yourstudio.com/logo.png"
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Support Email (for Customer Inquiries)
                      </label>
                      <Input
                        value={supportEmail}
                        onChange={(e) => setSupportEmail(e.target.value)}
                        placeholder="producer@yourstudio.com"
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Custom Client Terms / Refund Policy URL (Optional)
                      </label>
                      <Input
                        value={customTermsUrl}
                        onChange={(e) => setCustomTermsUrl(e.target.value)}
                        placeholder="https://yourstudio.com/client-terms"
                        className="bg-slate-950 border-slate-700 text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-300 mb-1">
                        Brand Accent Color &amp; White-Label Mode
                      </label>
                      <div className="flex flex-wrap items-center gap-3">
                        <Input
                          value={primaryColor}
                          onChange={(e) => setPrimaryColor(e.target.value)}
                          className="w-32 bg-slate-950 border-slate-700 text-white"
                        />
                        <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={profile?.whiteLabelEligible === false ? false : hideBranding}
                            disabled={profile?.whiteLabelEligible === false}
                            onChange={(e) => setHideBranding(e.target.checked)}
                            className="rounded border-slate-600 bg-slate-800 text-cyan-500 disabled:opacity-50"
                          />
                          <span>Hide SceneFlow branding</span>
                        </label>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Default Revision Rounds
                        </label>
                        <Input
                          type="number"
                          min={1}
                          max={10}
                          value={defaultMaxRounds}
                          onChange={(e) => setDefaultMaxRounds(Number(e.target.value))}
                          className="bg-slate-950 border-slate-700 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Daily Public Credit Cap
                        </label>
                        <Input
                          type="number"
                          min={20}
                          max={10000}
                          value={dailyPublicCap}
                          onChange={(e) => setDailyPublicCap(Number(e.target.value))}
                          className="bg-slate-950 border-slate-700 text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Blueprint Delivery, Storyboard MP4 Deliverable Policy & Sample Finished Showcase */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-4">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                        Blueprint Portal Delivery &amp; Standalone Storyboard MP4 Policy
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Control photo-likeness Blueprint iterations, clean 1080p Storyboard MP4 event deliverables, approval handoff, and example finished videos for family/client buy-in.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          Storyboard 1080p MP4 Download Policy
                        </label>
                        <select
                          value={storyboardMp4Policy}
                          onChange={(e) =>
                            setStoryboardMp4Policy(e.target.value as StoryboardMp4Policy)
                          }
                          className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                        >
                          <option value="watermarked_preview">
                            Watermarked Preview (Free family preview)
                          </option>
                          <option value="paid_addon">
                            Paid Add-On / Standalone Event Deliverable (Clean 1080p MP4)
                          </option>
                          <option value="included">
                            Included Free (Clean 1080p MP4 in Blueprint Pass)
                          </option>
                          <option value="disabled">Disabled (Browser Storyboard Player only)</option>
                        </select>
                      </div>

                      {storyboardMp4Policy === 'paid_addon' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            Standalone Storyboard MP4 Price (USD — e.g. $79–$149)
                          </label>
                          <Input
                            type="number"
                            min={0}
                            max={9999}
                            value={storyboardMp4AddonPriceUsd}
                            onChange={(e) => setStoryboardMp4AddonPriceUsd(Number(e.target.value))}
                            className="bg-slate-900 border-slate-700 text-white"
                          />
                        </div>
                      )}

                      {storyboardMp4Policy === 'paid_addon' && (
                        <div className="md:col-span-2">
                          <label className="block text-xs font-medium text-slate-300 mb-1">
                            Optional Checkout URL to Unlock Clean Storyboard MP4 (Stripe / Whop)
                          </label>
                          <Input
                            value={storyboardMp4CheckoutUrl}
                            onChange={(e) => setStoryboardMp4CheckoutUrl(e.target.value)}
                            placeholder="https://checkout.yourstudio.com/storyboard-mp4"
                            className="bg-slate-900 border-slate-700 text-white"
                          />
                        </div>
                      )}
                    </div>

                    <div className="space-y-2 pt-1">
                      <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowPhotoLikenessIteration}
                          onChange={(e) => setAllowPhotoLikenessIteration(e.target.checked)}
                          className="mt-0.5 rounded border-slate-600 bg-slate-800 text-cyan-500"
                        />
                        <span>
                          <strong className="text-white">
                            Enable Customer Photo-Likeness Blueprint Iteration
                          </strong>{' '}
                          — Allow customers to upload real cast/location/prop reference photos inside their Blueprint Portal to re-illustrate matching storyboard chapters (consumes 1 iteration).
                        </span>
                      </label>

                      <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={autoProvisionContinuityOnApprove}
                          onChange={(e) => setAutoProvisionContinuityOnApprove(e.target.checked)}
                          className="mt-0.5 rounded border-slate-600 bg-slate-800 text-cyan-500"
                        />
                        <span>
                          <strong className="text-white">
                            Auto-Send Full Continuity Portal on Blueprint Approve
                          </strong>{' '}
                          — Off by default so Blueprint approvals stop at{' '}
                          <span className="text-cyan-300">Quote Requested</span> for producer pricing &amp; margin lock before Continuity setup.
                        </span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-slate-800">
                      <div className="md:col-span-2">
                        <p className="text-xs font-medium text-slate-200">
                          Example Finished Production Showcase Videos (helps families visualize final cinema vs storyboard)
                        </p>
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Default Showcase Title
                        </label>
                        <Input
                          value={defaultShowcaseTitle}
                          onChange={(e) => setDefaultShowcaseTitle(e.target.value)}
                          placeholder="e.g., Finished Family Video Memoir Example"
                          className="bg-slate-900 border-slate-700 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Default Showcase Video URL (MP4 / HTTPS)
                        </label>
                        <Input
                          value={defaultShowcaseVideoUrl}
                          onChange={(e) => setDefaultShowcaseVideoUrl(e.target.value)}
                          placeholder="https://cdn.yourstudio.com/sample-memoir.mp4"
                          className="bg-slate-900 border-slate-700 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Video Memoir Example URL (Optional vertical override)
                        </label>
                        <Input
                          value={memoirShowcaseVideoUrl}
                          onChange={(e) => setMemoirShowcaseVideoUrl(e.target.value)}
                          placeholder="https://cdn.yourstudio.com/memoir-demo.mp4"
                          className="bg-slate-900 border-slate-700 text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-slate-400 mb-1">
                          Real Estate Tour Example URL (Optional vertical override)
                        </label>
                        <Input
                          value={realEstateShowcaseVideoUrl}
                          onChange={(e) => setRealEstateShowcaseVideoUrl(e.target.value)}
                          placeholder="https://cdn.yourstudio.com/property-tour-demo.mp4"
                          className="bg-slate-900 border-slate-700 text-white"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Custom Production Stage Workflow Templates */}
                  <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-3">
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-purple-300">
                        Custom Production Stage Workflow Templates
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        Design reusable Production Agent presets (stages, concurrency, QA gate, budget soft pause) tailored to your service packages.
                      </p>
                    </div>

                    {workflowTemplates.length > 0 && (
                      <div className="space-y-2">
                        {workflowTemplates.map((tpl) => (
                          <div
                            key={tpl.id}
                            className="flex items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="font-medium text-white truncate">{tpl.name}</p>
                              <p className="text-[11px] text-slate-400">
                                Stages: {tpl.stages.join(' → ')} · {tpl.concurrency}x parallel · Soft pause {tpl.budgetSoftPausePct ?? 80}%
                                {tpl.preVideoQaGate ? ' · QA Gate' : ''}
                                {tpl.respectArchivalDeliveryFormat ? ' · Archival Preserved' : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setWorkflowTemplates((prev) => prev.filter((t) => t.id !== tpl.id))
                              }
                              className="text-rose-400 hover:text-rose-300 p-1"
                              title="Remove workflow template"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1">
                      <Input
                        value={newTemplateName}
                        onChange={(e) => setNewTemplateName(e.target.value)}
                        placeholder="Template name (e.g., Rush Event Memoir)"
                        className="bg-slate-900 border-slate-700 text-white"
                      />
                      <select
                        value={newTemplateConcurrency}
                        onChange={(e) => setNewTemplateConcurrency(Number(e.target.value))}
                        className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                      >
                        <option value={1}>1x Sequential (Safe)</option>
                        <option value={2}>2x Parallel</option>
                        <option value={4}>4x Parallel (High Quota)</option>
                        <option value={6}>6x Parallel</option>
                        <option value={8}>8x Parallel (Enterprise Quota)</option>
                      </select>
                      <Input
                        type="number"
                        min={50}
                        max={100}
                        value={newTemplateSoftBudgetPct}
                        onChange={(e) => setNewTemplateSoftBudgetPct(Number(e.target.value))}
                        placeholder="Budget Soft Pause %"
                        className="bg-slate-900 border-slate-700 text-white"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-300">
                        {(['previs', 'clips', 'scenes', 'master', 'localize', 'promo'] as const).map(
                          (st) => {
                            const active = newTemplateStages.includes(st)
                            return (
                              <button
                                key={st}
                                type="button"
                                onClick={() =>
                                  setNewTemplateStages((prev) =>
                                    prev.includes(st)
                                      ? prev.filter((x) => x !== st)
                                      : [...prev, st]
                                  )
                                }
                                className={`rounded-full px-2.5 py-0.5 border capitalize ${
                                  active
                                    ? 'border-purple-500/60 bg-purple-500/20 text-purple-200'
                                    : 'border-slate-700 bg-slate-900 text-slate-400'
                                }`}
                              >
                                {st}
                              </button>
                            )
                          }
                        )}
                        <label className="inline-flex items-center gap-1 ml-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newTemplatePreVideoQa}
                            onChange={(e) => setNewTemplatePreVideoQa(e.target.checked)}
                          />
                          <span>QA Gate</span>
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={newTemplateRespectArchival}
                            onChange={(e) => setNewTemplateRespectArchival(e.target.checked)}
                          />
                          <span>Preserve Archival</span>
                        </label>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const clean = newTemplateName.trim()
                          if (!clean || newTemplateStages.length === 0) {
                            toast.error('Enter a template name and select at least one stage')
                            return
                          }
                          const id = `tpl_${Date.now().toString(36)}`
                          setWorkflowTemplates((prev) => [
                            ...prev,
                            {
                              id,
                              name: clean,
                              stages: newTemplateStages,
                              checkpointMode: 'stage_checkpoint',
                              concurrency: newTemplateConcurrency,
                              budgetSoftPausePct: newTemplateSoftBudgetPct,
                              budgetHardStopPct: 100,
                              preVideoQaGate: newTemplatePreVideoQa,
                              respectArchivalDeliveryFormat: newTemplateRespectArchival,
                              autoPublishScreeningRoom: true,
                            },
                          ])
                          setNewTemplateName('')
                          toast.success('Template added — click Save Brand Profile to persist')
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-purple-500/40 bg-purple-600/20 px-3 py-1.5 text-xs font-medium text-purple-200 hover:bg-purple-600/30"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Template
                      </button>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <Button
                      variant="primary"
                      onClick={handleSaveProfile}
                      disabled={savingProfile}
                      className="flex items-center gap-2"
                    >
                      <Palette className="w-4 h-4" />
                      {savingProfile ? 'Saving…' : 'Save Brand Profile & Delivery Settings'}
                    </Button>
                  </div>
                </div>

                {/* Live Client Portal Brand Preview Card */}
                <div className="xl:col-span-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-900/75 p-5 space-y-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Live Client Portal Header Preview
                    </p>
                    <div className="rounded-xl border border-slate-800 bg-slate-950 overflow-hidden">
                      <div
                        className="h-1.5 w-full"
                        style={{ backgroundColor: primaryColor || '#06b6d4' }}
                      />
                      <div className="p-4 space-y-3">
                        <div className="flex items-center gap-3">
                          {brandLogoUrl.trim() ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={brandLogoUrl}
                              alt={brandName || 'Studio logo'}
                              className="h-9 w-9 rounded-lg object-cover border border-slate-700"
                            />
                          ) : (
                            <div
                              className="h-9 w-9 rounded-lg flex items-center justify-center text-sm font-bold text-white"
                              style={{ backgroundColor: primaryColor || '#06b6d4' }}
                            >
                              {(brandName.trim() || 'S').slice(0, 1).toUpperCase()}
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-white truncate">
                              {brandName.trim() || 'Your Production Studio'}
                            </p>
                            <p className="text-[11px] text-slate-400 truncate">
                              {supportEmail.trim() || 'producer@yourstudio.com'}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-[11px] text-slate-300 space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">Included Revisions</span>
                            <span className="font-medium text-white">{defaultMaxRounds} rounds</span>
                          </div>
                          <div className="flex items-center justify-between">
                            <span className="text-slate-400">Branding Mode</span>
                            <span className="font-medium text-emerald-300">
                              {hideBranding && profile?.whiteLabelEligible !== false
                                ? '100% White-Label'
                                : 'Powered by SceneFlow'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </ProductPageShell>
  )
}
