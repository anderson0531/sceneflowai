'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { motion } from 'framer-motion'
import { CreditCard, Zap, TrendingUp, Crown, ExternalLink, Loader, CheckCircle, AlertCircle, Beaker, ArrowRight, Mic } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/Button'
import { toast } from 'sonner'
import { WhopCheckoutModal } from '@/components/billing/WhopCheckoutModal'
import { useWhopCheckout } from '@/hooks/useWhopCheckout'
import { MOR_FOOTER_LINE } from '@/config/landing/valuePropCopy'
import {
  mapSubscriptionStatus,
  type MappedSubscriptionData,
} from '@/lib/billing/mapSubscriptionStatus'
import {
  ADDON_PACK_CATALOG,
  getCheckoutPlans,
  hasPurchasedExplorer,
} from '@/lib/billing/tierCatalog'
import { hasActiveSubscriptionAccess } from '@/lib/billing/subscriptionAccess'
import { isAdminEmail } from '@/lib/adminUtils'
import { isPrelaunchAccessModeEnabled } from '@/lib/billing/prelaunchAccess'
import { PrelaunchAccessRequestCard } from '@/components/billing/PrelaunchAccessRequestCard'

const CHECKOUT_PLANS = getCheckoutPlans()
const ADDON_PACKS = Object.values(ADDON_PACK_CATALOG)

interface TierInfo {
  name: string
  display_name: string
  monthly_price_usd: number
  included_credits_monthly: number
  storage_gb: number
  features: string[]
  hasVoiceCloning: boolean
  voiceCloneSlots: number
}

interface SubscriptionData extends MappedSubscriptionData {}

interface TestModeData {
  testModeEnabled: boolean
  currentSubscription: {
    tier: { id: string; name: string; display_name: string } | null
    status: string | null
    credits: { subscription: number; addon: number; total: number }
  }
  availableTiers: TierInfo[]
}

export default function BillingPage() {
  const { data: session } = useSession()
  const router = useRouter()
  const [loading, setLoading] = useState(true)
  const [fetchError, setFetchError] = useState<string | null>(null)
  const [subscription, setSubscription] = useState<SubscriptionData | null>(null)
  const [testMode, setTestMode] = useState<TestModeData | null>(null)
  const [switchingPlan, setSwitchingPlan] = useState<string | null>(null)
  const [activatingPlan, setActivatingPlan] = useState(false)
  const [activationTimedOut, setActivationTimedOut] = useState(false)
  const [subscriptionRequiredNotice, setSubscriptionRequiredNotice] = useState(false)
  const [selectedRequestTier, setSelectedRequestTier] = useState<string | null>(null)
  const [inviteCheckoutAllowed, setInviteCheckoutAllowed] = useState(false)
  const [activeInviteTier, setActiveInviteTier] = useState<string | null>(null)
  const [activeInvitePromo, setActiveInvitePromo] = useState<string | null>(null)
  const pendingUrlInviteRef = useRef<{ tier: string; promo: string | null } | null>(null)
  const checkoutStartedRef = useRef(false)
  const activationPollStartedRef = useRef(false)
  const prelaunchOnly = isPrelaunchAccessModeEnabled()
  const { loading: checkoutLoading, checkout, startCheckout, closeCheckout } = useWhopCheckout()

  const fetchSubscriptionData = useCallback(async (reconcile = false): Promise<SubscriptionData | null> => {
    try {
      setFetchError(null)
      const url = reconcile ? '/api/subscription/status?reconcile=1' : '/api/subscription/status'
      const subResponse = await fetch(url)
      if (subResponse.ok) {
        const subData = await subResponse.json()
        const mapped = mapSubscriptionStatus(subData)
        setSubscription(mapped)
        return mapped
      }

      setFetchError('Failed to load subscription data')
      return null
    } catch (error) {
      console.error('Failed to fetch subscription data:', error)
      setFetchError('Failed to load subscription data')
      return null
    }
  }, [])

  const loadBillingPage = useCallback(async () => {
    try {
      setLoading(true)
      await fetchSubscriptionData()

      try {
        const accessRes = await fetch('/api/access-requests')
        if (accessRes.ok) {
          const accessData = await accessRes.json()
          const invited = Array.isArray(accessData.requests)
            ? accessData.requests.find(
                (r: { request_type?: string; status?: string }) =>
                  r.request_type === 'initial_access' && r.status === 'invited'
              )
            : null
          setInviteCheckoutAllowed(Boolean(accessData.inviteCheckoutAllowed))
          setActiveInviteTier(invited?.invite_tier || invited?.requested_tier || null)
          setActiveInvitePromo(invited?.whop_promo_code || null)
        }
      } catch {
        // Ignore non-fatal invite lookup
      }

      try {
        const testResponse = await fetch('/api/admin/test/switch-plan')
        if (testResponse.ok) {
          const testData = await testResponse.json()
          setTestMode(testData)
        }
      } catch {
        // Test mode not available
      }
    } finally {
      setLoading(false)
    }
  }, [fetchSubscriptionData])

  const pollForActivation = useCallback(
    async (baseline: SubscriptionData | null) => {
      setActivatingPlan(true)
      setActivationTimedOut(false)

      const baselineCredits = baseline?.credits.total ?? 0
      const baselineTier = baseline?.subscription?.tier?.name ?? null

      for (let attempt = 0; attempt < 20; attempt++) {
        if (attempt > 0) {
          await new Promise((resolve) => setTimeout(resolve, 3000))
        }
        const latest = await fetchSubscriptionData(true)
        if (!latest) continue

        const creditsChanged = latest.credits.total > baselineCredits
        const tierChanged =
          Boolean(latest.subscription?.tier?.name) &&
          latest.subscription?.tier?.name !== baselineTier
        const explorerPurchased =
          hasPurchasedExplorer(latest.oneTimeTiersPurchased) &&
          !hasPurchasedExplorer(baseline?.oneTimeTiersPurchased)

        if (creditsChanged || tierChanged || explorerPurchased) {
          setActivatingPlan(false)
          toast.success('Your plan is active and credits are ready!')
          return
        }
      }

      setActivatingPlan(false)
      setActivationTimedOut(true)
      toast.message('Payment received — activation is still processing. Refresh in a moment or contact support if credits do not appear.')
    },
    [fetchSubscriptionData]
  )

  const handleCheckoutComplete = useCallback(async () => {
    closeCheckout()
    const baseline = subscription
    await pollForActivation(baseline)
  }, [closeCheckout, pollForActivation, subscription])

  useEffect(() => {
    if (session?.user) {
      loadBillingPage()
    }
  }, [session, loadBillingPage])

  useEffect(() => {
    if (typeof window === 'undefined' || !session?.user) return

    const params = new URLSearchParams(window.location.search)
    const checkoutStatus = params.get('checkout')
    const checkoutTier = params.get('checkoutTier')
    const inviteCheckout = params.get('inviteCheckout')
    const urlPromo = params.get('promo')
    const reason = params.get('reason')

    if (reason === 'subscription_required') {
      setSubscriptionRequiredNotice(true)
    }

    if (checkoutStatus === 'success' && !activationPollStartedRef.current) {
      activationPollStartedRef.current = true
      void (async () => {
        const baseline = await fetchSubscriptionData()
        await pollForActivation(baseline)
      })()
    } else if (checkoutStatus === 'error' || checkoutStatus === 'cancel') {
      toast.error('Checkout was cancelled or failed. Please try again.')
    }

    if ((checkoutTier || inviteCheckout === '1') && !checkoutStartedRef.current) {
      if (!prelaunchOnly || inviteCheckoutAllowed) {
        checkoutStartedRef.current = true
        const targetTier = checkoutTier || activeInviteTier || 'starter'
        void startCheckout(targetTier, {
          allowInviteCheckout: inviteCheckoutAllowed,
          promoCode: urlPromo || activeInvitePromo,
        })
      } else {
        if (checkoutTier) {
          setSelectedRequestTier(checkoutTier)
        }
        pendingUrlInviteRef.current = {
          tier: checkoutTier || 'starter',
          promo: urlPromo,
        }
      }
    }

    if (checkoutStatus || checkoutTier || inviteCheckout || urlPromo || reason) {
      window.history.replaceState(null, '', '/dashboard/settings/billing')
    }
  }, [
    session,
    startCheckout,
    router,
    pollForActivation,
    fetchSubscriptionData,
    prelaunchOnly,
    inviteCheckoutAllowed,
    activeInviteTier,
    activeInvitePromo,
  ])

  useEffect(() => {
    if (
      inviteCheckoutAllowed &&
      pendingUrlInviteRef.current &&
      !checkoutStartedRef.current &&
      !loading
    ) {
      checkoutStartedRef.current = true
      const pending = pendingUrlInviteRef.current
      pendingUrlInviteRef.current = null
      void startCheckout(pending.tier || activeInviteTier || 'starter', {
        allowInviteCheckout: true,
        promoCode: pending.promo || activeInvitePromo,
      })
    }
  }, [inviteCheckoutAllowed, loading, startCheckout, activeInviteTier, activeInvitePromo])

  const handleSwitchPlan = async (tierName: string): Promise<boolean> => {
    if (switchingPlan) return false
    
    setSwitchingPlan(tierName)
    try {
      console.log('[Billing] Switching to plan:', tierName)
      const response = await fetch('/api/admin/test/switch-plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tierName, grantCredits: true }),
      })
      
      const data = await response.json()
      console.log('[Billing] Switch plan response:', response.status, data)
      
      if (response.ok && data.success) {
        toast.success(data.message || `Switched to ${data.newTier.display_name} plan!`)
        if (tierName !== 'none') {
          setSubscriptionRequiredNotice(false)
        }
        // Refresh subscription data
        await fetchSubscriptionData()
        try {
          const testResponse = await fetch('/api/admin/test/switch-plan')
          if (testResponse.ok) {
            setTestMode(await testResponse.json())
          }
        } catch {
          // Ignore
        }
        return true
      } else {
        console.error('[Billing] Switch plan failed:', data)
        toast.error(data.details || data.error || 'Failed to switch plan')
        return false
      }
    } catch (error) {
      console.error('[Billing] Switch plan error:', error)
      toast.error('Failed to switch plan')
      return false
    } finally {
      setSwitchingPlan(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader className="w-8 h-8 animate-spin text-sf-primary" />
      </div>
    )
  }

  const currentTierName = subscription?.subscription?.tier?.name || testMode?.currentSubscription?.tier?.name
  const currentSubStatus = (
    subscription?.subscription?.status ??
    testMode?.currentSubscription?.status ??
    ''
  ).toLowerCase()
  const isSubscriptionActive = currentSubStatus === 'active' || currentSubStatus === 'trial'
  const isTestMode = Boolean(testMode?.testModeEnabled) || isAdminEmail(session?.user?.email)
  const explorerPurchased = hasPurchasedExplorer(subscription?.oneTimeTiersPurchased)
  const hasActiveAccess = hasActiveSubscriptionAccess({
    subscriptionStatus: subscription?.subscription?.status ?? testMode?.currentSubscription?.status ?? null,
    tierName: currentTierName ?? null,
    tierId: subscription?.subscription?.tier?.id ?? testMode?.currentSubscription?.tier?.id ?? null,
    oneTimeTiersPurchased: subscription?.oneTimeTiersPurchased ?? [],
    isAdmin: isAdminEmail(session?.user?.email),
  })
  const allowCheckout = !prelaunchOnly || inviteCheckoutAllowed

  return (
    <div className="space-y-6">
      {prelaunchOnly ? (
        <PrelaunchAccessRequestCard
          hasActiveAccess={hasActiveAccess}
          selectedTier={selectedRequestTier}
          onSelectTierChange={setSelectedRequestTier}
          userEmail={session?.user?.email}
          userName={session?.user?.name}
          isAdmin={isAdminEmail(session?.user?.email)}
          onRefreshSubscription={fetchSubscriptionData}
          checkoutLoadingTier={checkoutLoading}
          onInviteEligibilityChange={(allowed, inviteTier, promoCode) => {
            setInviteCheckoutAllowed(allowed)
            setActiveInviteTier(inviteTier || null)
            setActiveInvitePromo(promoCode || null)
          }}
          onStartInviteCheckout={(tierName, promoCode) => {
            void startCheckout(tierName, {
              allowInviteCheckout: true,
              promoCode: promoCode || activeInvitePromo,
            })
          }}
        />
      ) : (
        (!hasActiveAccess || subscriptionRequiredNotice) &&
        !activatingPlan && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-amber-500/40 bg-amber-950/30 text-amber-100">
            <div className="flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-sm">
                <div className="font-semibold text-white">Active Subscription Required</div>
                <p className="text-amber-200/90 mt-0.5">
                  A subscription or Explorer Pass is required to access SceneFlow AI Studio. Choose the $9 Explorer Pass or a monthly plan below to activate your workspace.
                </p>
              </div>
            </div>
            {hasActiveAccess && (
              <Button
                onClick={() => router.push('/dashboard')}
                className="bg-sf-primary hover:bg-sf-accent text-white shrink-0"
              >
                Go to Studio <ArrowRight className="w-4 h-4 ml-1" />
              </Button>
            )}
          </div>
        )
      )}
      {activatingPlan && (
        <div className="flex items-center gap-3 p-4 rounded-lg border border-blue-500/30 bg-blue-900/20 text-blue-100">
          <Loader className="w-5 h-5 animate-spin text-blue-400" />
          <span>Activating your plan… credits will appear shortly.</span>
        </div>
      )}
      {activationTimedOut && (
        <div className="flex items-start gap-3 p-4 rounded-lg border border-amber-500/30 bg-amber-900/20 text-amber-100 text-sm">
          <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <span>
            Payment received but activation is still processing. Refresh this page in a minute, or contact support if your credits do not appear.
          </span>
        </div>
      )}
      {fetchError && (
        <div className="flex items-start gap-3 p-4 rounded-lg border border-red-500/30 bg-red-900/20 text-red-100 text-sm">
          <AlertCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
          <span>{fetchError}</span>
        </div>
      )}
      <WhopCheckoutModal
        isOpen={Boolean(checkout)}
        sessionId={checkout?.sessionId || ''}
        tierName={checkout?.tierName}
        returnUrl={checkout?.returnUrl || ''}
        purchaseUrl={checkout?.purchaseUrl}
        promoCode={checkout?.promoCode}
        userEmail={session?.user?.email}
        isTestMode={isTestMode}
        isTestActivating={Boolean(switchingPlan)}
        onTestActivate={async (selectedTier) => {
          const ok = await handleSwitchPlan(selectedTier)
          if (ok) {
            closeCheckout()
          }
        }}
        onClose={closeCheckout}
        onComplete={handleCheckoutComplete}
      />
      {/* Current Plan */}
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <Card className="bg-gray-800/60 border-gray-700/60 text-white">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-purple-500/20 rounded-lg flex items-center justify-center">
                <Crown className="w-5 h-5 text-purple-400" />
              </div>
              <div>
                <CardTitle className="text-xl font-semibold">Current Plan</CardTitle>
                <CardDescription className="text-gray-400">
                  Your active subscription and billing information
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="bg-gradient-to-br from-purple-900/20 to-purple-800/10 p-5 rounded-xl border-2 border-purple-500/40">
                <div className="text-center mb-4">
                  <div className="text-2xl font-bold text-purple-300 mb-1 capitalize">
                    {subscription?.subscription?.tier?.display_name ||
                      testMode?.currentSubscription?.tier?.display_name ||
                      (explorerPurchased ? 'Explorer Pass' : 'No Active Plan')}
                  </div>
                  <div className="text-purple-200 text-sm">Active Plan</div>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-purple-100">
                    <span>Monthly Price:</span>
                    <span className="font-semibold">
                      {subscription?.subscription?.tier?.monthly_price_usd
                        ? `$${subscription.subscription.tier.monthly_price_usd}/mo`
                        : explorerPurchased
                        ? '$9 one-time'
                        : '$0/mo'}
                    </span>
                  </div>
                  <div className="flex justify-between text-purple-100">
                    <span>Status:</span>
                    <span className="font-semibold capitalize flex items-center gap-1">
                      {(subscription?.subscription?.status === 'active' || explorerPurchased) && (
                        <CheckCircle className="w-3 h-3 text-green-400" />
                      )}
                      {subscription?.subscription?.status ||
                        (explorerPurchased ? 'Active (Explorer Pass)' : 'Subscription Required')}
                    </span>
                  </div>
                  <div className="flex justify-between text-purple-100">
                    <span>Monthly Credits:</span>
                    <span className="font-semibold">
                      {subscription?.subscription?.tier?.included_credits_monthly?.toLocaleString() || 0}
                    </span>
                  </div>
                </div>
              </div>

              <div className="bg-gradient-to-br from-blue-900/20 to-blue-800/10 p-5 rounded-xl border-2 border-blue-500/40">
                <div className="flex items-center gap-3 mb-4">
                  <Zap className="w-5 h-5 text-blue-400" />
                  <h3 className="text-lg font-semibold text-white">Credits Balance</h3>
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-blue-100">
                    <span>Total Available:</span>
                    <span className="font-semibold text-lg">{subscription?.credits?.total?.toLocaleString() || testMode?.currentSubscription?.credits?.total?.toLocaleString() || 0}</span>
                  </div>
                  <div className="flex justify-between text-blue-100">
                    <span>Subscription Credits:</span>
                    <span className="font-semibold">{subscription?.credits?.subscription?.toLocaleString() || testMode?.currentSubscription?.credits?.subscription?.toLocaleString() || 0}</span>
                  </div>
                  <div className="flex justify-between text-blue-100">
                    <span>Add-on Credits:</span>
                    <span className="font-semibold">{subscription?.credits?.addon?.toLocaleString() || testMode?.currentSubscription?.credits?.addon?.toLocaleString() || 0}</span>
                  </div>
                  {subscription?.credits?.subscriptionExpiresAt && (
                    <div className="flex justify-between text-blue-200/80">
                      <span>Monthly credits expire:</span>
                      <span className="font-semibold">
                        {new Date(subscription.credits.subscriptionExpiresAt).toLocaleDateString()}
                      </span>
                    </div>
                  )}
                  {subscription?.credits?.packExpiresAt && (
                    <div className="flex justify-between text-blue-200/80">
                      <span>Earliest pack expiry:</span>
                      <span className="font-semibold">
                        {new Date(subscription.credits.packExpiresAt).toLocaleDateString()}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </motion.div>

      {/* Available Plans — Whop Checkout */}
      <motion.div
        id="checkout-plans"
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.05 }}
      >
        <Card className="bg-gray-800/60 border-gray-700/60 text-white">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-sf-primary/20 rounded-lg flex items-center justify-center">
                <Crown className="w-5 h-5 text-sf-primary" />
              </div>
              <div>
                <CardTitle className="text-xl font-semibold">
                  {allowCheckout ? 'Choose a Plan' : 'Workspace Tiers (Pre-Launch Reference)'}
                </CardTitle>
                <CardDescription className="text-gray-400">
                  {allowCheckout
                    ? prelaunchOnly
                      ? 'Invite-only checkout unlocked — select a plan to subscribe, upgrade, or apply your invite code'
                      : 'Subscribe or purchase Explorer to unlock credits'
                    : 'Self-serve payments are paused during pre-launch. Select any tier below to populate your Pre-Launch Access Request above.'}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              {CHECKOUT_PLANS.map((plan) => {
                const isCurrent = !plan.isOneTime && currentTierName === plan.name && isSubscriptionActive
                const isExplorerOwned = plan.name === 'explorer' && explorerPurchased
                const isLoading = checkoutLoading === plan.name

                return (
                  <div
                    key={plan.name}
                    className={`p-4 rounded-lg border-2 transition-all flex flex-col justify-between ${
                      isCurrent || isExplorerOwned
                        ? 'border-green-500/60 bg-green-900/20'
                        : 'border-gray-700/60 bg-gray-900/80 hover:border-sf-primary/40'
                    }`}
                  >
                    <div className="text-center mb-3">
                      <div className="text-base font-bold text-white leading-snug">{plan.displayName}</div>
                      <div className="text-2xl font-bold text-sf-primary mt-1">
                        ${plan.price}
                        <span className="text-sm text-gray-400">
                          {plan.isOneTime ? ' once' : '/mo'}
                        </span>
                      </div>
                      <div className="text-xs text-gray-400 mt-1">
                        {plan.credits.toLocaleString()} credits{plan.isOneTime ? '' : '/mo'} • {plan.storageGb} GB Vault
                      </div>
                      {plan.isOneTime && (
                        <div className="text-[10px] text-gray-500 mt-1">
                          30-day Test Flight — subscribe to retain Continuity Vault & unlock Add-Ons
                        </div>
                      )}
                    </div>

                    {isCurrent ? (
                      <Button disabled className="w-full bg-green-600/20 text-green-400 border border-green-500/30">
                        <CheckCircle className="w-4 h-4 mr-1" />
                        Current
                      </Button>
                    ) : isExplorerOwned ? (
                      <Button disabled className="w-full bg-green-600/20 text-green-400 border border-green-500/30">
                        <CheckCircle className="w-4 h-4 mr-1" />
                        Purchased
                      </Button>
                    ) : !allowCheckout ? (
                      <Button
                        onClick={() => {
                          setSelectedRequestTier(plan.name)
                          document
                            .getElementById('prelaunch-access-request')
                            ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                        }}
                        variant={selectedRequestTier === plan.name ? 'default' : 'outline'}
                        className={
                          selectedRequestTier === plan.name
                            ? 'w-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold'
                            : 'w-full border-gray-700 text-gray-200 hover:bg-gray-800'
                        }
                      >
                        {selectedRequestTier === plan.name ? 'Selected for Request' : 'Request This Tier'}
                      </Button>
                    ) : (
                      <Button
                        onClick={() =>
                          void startCheckout(plan.name, {
                            allowInviteCheckout: inviteCheckoutAllowed,
                            promoCode: plan.name === activeInviteTier ? activeInvitePromo : null,
                          })
                        }
                        disabled={Boolean(checkoutLoading)}
                        className="w-full bg-sf-primary hover:bg-sf-accent text-white"
                      >
                        {isLoading ? (
                          <Loader className="w-4 h-4 animate-spin" />
                        ) : plan.isOneTime ? (
                          'Buy Explorer'
                        ) : (
                          <>Subscribe <ArrowRight className="w-3 h-3 ml-1" /></>
                        )}
                      </Button>
                    )}
                  </div>
                )
              })}
            </div>
            <p className="text-xs text-gray-500 mt-4 text-center">{MOR_FOOTER_LINE}</p>
          </CardContent>
        </Card>
      </motion.div>

      {/* Test Plan Switcher (Development/Testing) */}
      {isTestMode && testMode?.availableTiers && (
        <motion.div
          id="test-plan-switcher"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.05 }}
        >
          <Card className="bg-gray-800/60 border-amber-500/30 text-white">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-500/20 rounded-lg flex items-center justify-center">
                  <Beaker className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <CardTitle className="text-xl font-semibold flex items-center gap-2">
                    Test Mode: Switch Plans
                    <span className="text-xs bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full">DEV</span>
                  </CardTitle>
                  <CardDescription className="text-gray-400">
                    Switch plans instantly for testing (no payment required)
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
                {testMode.availableTiers.map((tier) => {
                  const isCurrentPlan = tier.name === currentTierName && isSubscriptionActive
                  const isLoading = switchingPlan === tier.name
                  
                  return (
                    <div
                      key={tier.name}
                      className={`p-4 rounded-lg border-2 transition-all ${
                        isCurrentPlan
                          ? 'border-green-500/60 bg-green-900/20'
                          : 'border-gray-700/60 bg-gray-900/80 hover:border-sf-primary/40'
                      }`}
                    >
                      <div className="text-center mb-3">
                        <div className="text-lg font-bold text-white capitalize">
                          {tier.display_name}
                        </div>
                        <div className="text-2xl font-bold text-sf-primary">
                          ${tier.monthly_price_usd}
                          <span className="text-sm text-gray-400">/mo</span>
                        </div>
                      </div>
                      
                      <div className="space-y-1 text-xs text-gray-400 mb-3">
                        <div className="flex justify-between">
                          <span>Credits:</span>
                          <span className="text-white">{tier.included_credits_monthly.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>Storage:</span>
                          <span className="text-white">{tier.storage_gb} GB</span>
                        </div>
                        {tier.hasVoiceCloning && (
                          <div className="flex justify-between items-center">
                            <span className="flex items-center gap-1">
                              <Mic className="w-3 h-3" /> Voice Clone:
                            </span>
                            <span className="text-green-400">{tier.voiceCloneSlots} slots</span>
                          </div>
                        )}
                      </div>
                      
                      {isCurrentPlan ? (
                        <Button
                          disabled
                          className="w-full bg-green-600/20 text-green-400 border border-green-500/30"
                        >
                          <CheckCircle className="w-4 h-4 mr-1" />
                          Current
                        </Button>
                      ) : (
                        <Button
                          onClick={() => handleSwitchPlan(tier.name)}
                          disabled={isLoading || !!switchingPlan}
                          className="w-full bg-sf-primary hover:bg-sf-accent text-white"
                        >
                          {isLoading ? (
                            <Loader className="w-4 h-4 animate-spin" />
                          ) : (
                            <>
                              Switch <ArrowRight className="w-3 h-3 ml-1" />
                            </>
                          )}
                        </Button>
                      )}
                    </div>
                  )
                })}
              </div>
              
              <div className="mt-4 p-3 bg-amber-900/20 rounded-lg border border-amber-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2 text-amber-300 text-sm">
                  <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
                  <div>
                    <strong>Admin Test Mode:</strong> Plan switching is instant and grants test credits without charging a live card. You can also use promo code <code className="px-1.5 py-0.5 rounded bg-amber-950/60 text-amber-200 font-mono">sceneflowtest100</code> on Whop Checkout.
                  </div>
                </div>
                {hasActiveAccess && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={Boolean(switchingPlan)}
                    onClick={() => handleSwitchPlan('none')}
                    className="border-amber-500/40 text-amber-200 hover:bg-amber-900/40 shrink-0"
                  >
                    {switchingPlan === 'none' ? (
                      <Loader className="w-4 h-4 animate-spin" />
                    ) : (
                      'Reset to No Plan'
                    )}
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}

      {/* Billing Actions (Self-serve or Invite-Only Whop Checkout) */}
      {allowCheckout && (
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.1 }}
      >
        <Card className="bg-gray-800/60 border-gray-700/60 text-white">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-sf-primary/20 rounded-lg flex items-center justify-center">
                <CreditCard className="w-5 h-5 text-sf-primary" />
              </div>
              <div>
                <CardTitle className="text-xl font-semibold">Billing & Subscription</CardTitle>
                <CardDescription className="text-gray-400">
                  Manage your subscription and payment methods
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-4 bg-gray-900/80 rounded-lg border border-gray-700/60">
                <div>
                  <h4 className="text-white font-semibold">Upgrade Plan</h4>
                  <p className="text-gray-400 text-sm">Get more credits and features</p>
                </div>
                <Button 
                  className="bg-sf-primary hover:bg-sf-accent text-white flex items-center gap-2"
                  onClick={() => {
                    const plansSection = document.getElementById('checkout-plans')
                    plansSection?.scrollIntoView({ behavior: 'smooth' })
                  }}
                >
                  View Plans
                  <ExternalLink className="w-4 h-4" />
                </Button>
              </div>

              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 bg-gray-900/80 rounded-lg border border-gray-700/60">
                <div>
                  <h4 className="text-white font-semibold">Purchase Add-on Credits ($25 / $100 / $250)</h4>
                  <p className="text-gray-400 text-sm">
                    Exclusive to active monthly members (Hobbyist, Starter, Pro, Studio). Each add-on pack lasts 12 months from purchase.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {ADDON_PACKS.map((pack) => {
                    const hasActiveSub =
                      subscription?.subscription?.status === 'active' &&
                      Boolean(subscription?.subscription?.tier?.name && subscription.subscription.tier.name !== 'explorer')
                    const isThisLoading = checkoutLoading === pack.id
                    return (
                      <Button
                        key={pack.id}
                        variant="outline"
                        disabled={!hasActiveSub || Boolean(checkoutLoading)}
                        onClick={() =>
                          void startCheckout(pack.id, {
                            allowInviteCheckout: inviteCheckoutAllowed,
                          })
                        }
                        className="border-purple-500/40 bg-purple-950/20 text-purple-100 hover:bg-purple-900/40 flex items-center gap-2 text-xs sm:text-sm"
                        title={
                          hasActiveSub
                            ? pack.description
                            : 'Activate a monthly membership (Hobbyist, Starter, Pro, or Studio) to unlock Add-On Credit Packs'
                        }
                      >
                        {isThisLoading ? (
                          <Loader className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Zap className="w-3.5 h-3.5 text-purple-400" />
                        )}
                        <span>
                          ${pack.priceUsd} ({pack.credits.toLocaleString()} cr)
                        </span>
                      </Button>
                    )
                  })}
                </div>
              </div>

              {subscription?.subscription?.status === 'active' && (
                <div className="flex items-center justify-between p-4 bg-gray-900/80 rounded-lg border border-gray-700/60">
                  <div>
                    <h4 className="text-white font-semibold">Manage Subscription</h4>
                    <p className="text-gray-400 text-sm">Update payment method or cancel via Whop</p>
                  </div>
                  <Button
                    variant="outline"
                    className="border-gray-700/60 text-gray-200 hover:bg-gray-900/80 flex items-center gap-2"
                    onClick={() => window.open('https://whop.com/hub/memberships', '_blank', 'noopener,noreferrer')}
                  >
                    Manage on Whop
                    <ExternalLink className="w-4 h-4" />
                  </Button>
                </div>
              )}

              {subscription?.subscription?.status === 'active' && (
                <div className="flex items-center justify-between p-4 bg-gray-900/80 rounded-lg border border-gray-700/60">
                  <div>
                    <h4 className="text-white font-semibold">Billing History</h4>
                    <p className="text-gray-400 text-sm">View past invoices and payments</p>
                  </div>
                  <Button variant="outline" className="border-gray-700/60 text-gray-200 hover:bg-gray-900/80 flex items-center gap-2" disabled>
                    Coming Soon
                  </Button>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </motion.div>
      )}

      {/* Subscription Details */}
      {subscription?.subscription?.tier && (
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5, delay: 0.15 }}
        >
          <Card className="bg-gray-800/60 border-gray-700/60 text-white">
            <CardHeader>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-green-500/20 rounded-lg flex items-center justify-center">
                  <TrendingUp className="w-5 h-5 text-green-400" />
                </div>
                <div>
                  <CardTitle className="text-xl font-semibold">Plan Features</CardTitle>
                  <CardDescription className="text-gray-400">
                    What&apos;s included in your {subscription.subscription.tier.display_name} plan
                  </CardDescription>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                <div className="p-4 bg-gray-900/80 rounded-lg border border-gray-700/60">
                  <div className="text-gray-400 text-sm mb-1">Monthly Credits</div>
                  <div className="text-xl font-bold text-white">
                    {subscription.subscription.tier.included_credits_monthly.toLocaleString()}
                  </div>
                </div>
                <div className="p-4 bg-gray-900/80 rounded-lg border border-gray-700/60">
                  <div className="text-gray-400 text-sm mb-1">Storage</div>
                  <div className="text-xl font-bold text-white">
                    {subscription.subscription.tier.storage_gb} GB
                  </div>
                </div>
                <div className="p-4 bg-gray-900/80 rounded-lg border border-gray-700/60">
                  <div className="text-gray-400 text-sm mb-1">Features</div>
                  <div className="text-sm text-white">
                    {Array.isArray(subscription.subscription.tier.features) &&
                    subscription.subscription.tier.features.length > 0
                      ? subscription.subscription.tier.features.slice(0, 3).join(', ')
                      : 'Standard features'}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </motion.div>
      )}
    </div>
  )
}

