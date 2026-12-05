'use client'

import React, { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { Loader2 } from 'lucide-react'
import { clearDashboardRedirectAttempts } from '@/lib/auth/postLoginRedirect'
import { isAdminEmail } from '@/lib/adminUtils'
import {
  hasActiveSubscriptionAccess,
  isSubscriptionExemptDashboardPath,
} from '@/lib/billing/subscriptionAccess'
import {
  clearSubscriptionStatusCache,
  fetchSubscriptionStatusCached,
  readVerifiedAccessCache,
  writeVerifiedAccessCache,
} from '@/lib/billing/subscriptionStatusCache'

interface SubscriptionAccessGateProps {
  children: React.ReactNode
}

/**
 * Enforces that authenticated users must have an active subscription
 * or a purchased Explorer Pass to access the SceneFlow Studio & Dashboard.
 * Verified admin emails always retain access.
 * Unsubscribed non-admin users are redirected to /dashboard/settings/billing?reason=subscription_required.
 */
export function SubscriptionAccessGate({ children }: SubscriptionAccessGateProps) {
  const pathname = usePathname()
  const router = useRouter()
  const { data: session } = useSession()
  const userKey = session?.user?.id || session?.user?.email || null
  const isAdminSession = isAdminEmail(session?.user?.email)
  const isExempt = isAdminSession || isSubscriptionExemptDashboardPath(pathname)
  const cachedVerified = readVerifiedAccessCache(userKey)

  const [checking, setChecking] = useState(!isExempt && !cachedVerified)
  const [hasAccess, setHasAccess] = useState(isAdminSession || cachedVerified)

  useEffect(() => {
    clearDashboardRedirectAttempts()

    if (isExempt) {
      setHasAccess(true)
      setChecking(false)
      return
    }

    // If access was already verified in this browser session, render children
    // immediately without unmounting/blocking on every client navigation, and
    // revalidate quietly in the background via the deduplicated cache.
    const alreadyVerified = readVerifiedAccessCache(userKey)
    if (alreadyVerified) {
      setHasAccess(true)
      setChecking(false)
    } else {
      setChecking(true)
    }

    let cancelled = false

    const verifyAccess = async () => {
      try {
        const data = await fetchSubscriptionStatusCached({ userKey })
        if (!data || !data.success) {
          if (!cancelled && !alreadyVerified) {
            clearSubscriptionStatusCache()
            setHasAccess(false)
            setChecking(false)
            router.replace('/dashboard/settings/billing?reason=subscription_required')
          }
          return
        }

        const allowed = hasActiveSubscriptionAccess({
          subscriptionStatus: data?.subscription?.status ?? null,
          tierName: data?.subscription?.tier?.name ?? null,
          tierId: data?.subscription?.tier?.id ?? null,
          oneTimeTiersPurchased: Array.isArray(data?.one_time_tiers_purchased)
            ? data.one_time_tiers_purchased
            : [],
          isAdmin: Boolean(data?.isAdmin) || isAdminSession,
        })

        if (cancelled) return

        if (!allowed) {
          clearSubscriptionStatusCache()
          setHasAccess(false)
          setChecking(false)
          router.replace('/dashboard/settings/billing?reason=subscription_required')
          return
        }

        writeVerifiedAccessCache(userKey)
        setHasAccess(true)
        setChecking(false)
      } catch (err) {
        console.error('[SubscriptionAccessGate] Failed to verify subscription access:', err)
        if (!cancelled && !alreadyVerified) {
          setHasAccess(false)
          setChecking(false)
          router.replace('/dashboard/settings/billing?reason=subscription_required')
        }
      }
    }

    void verifyAccess()

    return () => {
      cancelled = true
    }
  }, [userKey, isExempt, isAdminSession, router])

  if (isExempt) {
    return <>{children}</>
  }

  if (checking || !hasAccess) {
    return (
      <div className="min-h-screen bg-gray-950 text-white flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 animate-spin text-indigo-500" />
          <p className="text-sm text-gray-400">Verifying Studio access...</p>
        </div>
      </div>
    )
  }

  return <>{children}</>
}
