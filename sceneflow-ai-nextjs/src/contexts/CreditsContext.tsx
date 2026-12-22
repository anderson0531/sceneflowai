'use client'

import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef, ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import { useSession } from 'next-auth/react'

interface CreditBreakdown {
  total_credits: number
  addon_credits: number
  subscription_credits_monthly: number
  subscription_plan: string
  subscription_expires: string | null
}

interface CreditsContextType {
  credits: CreditBreakdown | null
  isLoading: boolean
  error: string | null
  refreshCredits: () => Promise<void>
  updateCreditsOptimistic: (delta: number) => void
  showLowCreditWarning: boolean
  dismissLowCreditWarning: () => void
}

const CreditsContext = createContext<CreditsContextType | null>(null)

// Low credit threshold - show warning when below this
const LOW_CREDIT_THRESHOLD = 100

interface CreditsProviderProps {
  children: ReactNode
}

export function CreditsProvider({ children }: CreditsProviderProps) {
  const pathname = usePathname()
  const { data: session, status } = useSession()
  const isStandalonePublicPlayer =
    pathname?.startsWith('/tour/') ||
    pathname?.startsWith('/embed/') ||
    pathname === '/property-tours' ||
    pathname?.startsWith('/property-tours/')
  const [credits, setCredits] = useState<CreditBreakdown | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showLowCreditWarning, setShowLowCreditWarning] = useState(false)
  const warningDismissedRef = useRef(false)
  const warningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const inFlightRefreshRef = useRef<Promise<void> | null>(null)
  const consecutive503Ref = useRef(0)
  const nextPollAllowedAtRef = useRef(0)

  const refreshCredits = useCallback(async (options?: { isBackgroundPoll?: boolean }) => {
    if (!session?.user?.id) {
      setCredits(null)
      setIsLoading(false)
      return
    }

    if (options?.isBackgroundPoll && Date.now() < nextPollAllowedAtRef.current) {
      return
    }

    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current
    }

    const run = (async () => {
      try {
        setError(null)
        const response = await fetch('/api/user/credits')
        
        if (!response.ok) {
          const errPayload = await response.json().catch(() => null)
          const msg = errPayload?.error || 'Failed to fetch credits'
          if (response.status === 503) {
            consecutive503Ref.current = Math.min(consecutive503Ref.current + 1, 3)
            const backoffMs = 60_000 * Math.pow(2, consecutive503Ref.current - 1)
            nextPollAllowedAtRef.current = Date.now() + backoffMs
            console.warn('[CreditsContext] Credits unavailable (503):', msg)
            setError(msg)
            return
          }
          throw new Error(msg)
        }
        
        consecutive503Ref.current = 0
        nextPollAllowedAtRef.current = 0
        const data = await response.json()
        setCredits(data)
        
        // Check for low credits
        if (data.total_credits < LOW_CREDIT_THRESHOLD && !warningDismissedRef.current) {
          setShowLowCreditWarning(true)
        }
      } catch (err: any) {
        console.error('[CreditsContext] Failed to refresh credits:', err)
        setError(err.message || 'Failed to load credits')
      } finally {
        setIsLoading(false)
        inFlightRefreshRef.current = null
      }
    })()

    inFlightRefreshRef.current = run
    return run
  }, [session?.user?.id])

  // Optimistically update credits without refetching (for immediate UI feedback)
  const updateCreditsOptimistic = useCallback((delta: number) => {
    setCredits(prev => {
      if (!prev) return prev
      const newTotal = Math.max(0, prev.total_credits + delta)
      return {
        ...prev,
        total_credits: newTotal
      }
    })
  }, [])

  const dismissLowCreditWarning = useCallback(() => {
    setShowLowCreditWarning(false)
    warningDismissedRef.current = true
    if (warningTimerRef.current) {
      clearTimeout(warningTimerRef.current)
    }
    // Reset after 10 minutes
    warningTimerRef.current = setTimeout(() => {
      warningDismissedRef.current = false
      warningTimerRef.current = null
    }, 10 * 60 * 1000)
  }, [])

  useEffect(() => {
    return () => {
      if (warningTimerRef.current) {
        clearTimeout(warningTimerRef.current)
      }
    }
  }, [])

  // Initial fetch when authenticated (skip on standalone public/white-label players)
  useEffect(() => {
    if (isStandalonePublicPlayer) {
      setIsLoading(false)
      return
    }
    if (status === 'authenticated') {
      refreshCredits()
    } else if (status === 'unauthenticated') {
      setCredits(null)
      setIsLoading(false)
    }
  }, [status, refreshCredits, isStandalonePublicPlayer])

  // Poll credits every 60 seconds when user is active (tab is visible)
  useEffect(() => {
    if (status !== 'authenticated') return

    const interval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void refreshCredits({ isBackgroundPoll: true })
      }
    }, 60 * 1000)

    return () => clearInterval(interval)
  }, [status, refreshCredits])

  // Listen for credit update events from API responses
  useEffect(() => {
    const handleCreditUpdate = (event: CustomEvent<{ balance: number }>) => {
      setCredits(prev => prev ? { ...prev, total_credits: event.detail.balance } : prev)
    }

    window.addEventListener('creditsUpdated', handleCreditUpdate as EventListener)
    return () => window.removeEventListener('creditsUpdated', handleCreditUpdate as EventListener)
  }, [])

  const contextValue = useMemo(
    () => ({
      credits,
      isLoading,
      error,
      refreshCredits,
      updateCreditsOptimistic,
      showLowCreditWarning,
      dismissLowCreditWarning,
    }),
    [
      credits,
      isLoading,
      error,
      refreshCredits,
      updateCreditsOptimistic,
      showLowCreditWarning,
      dismissLowCreditWarning,
    ]
  )

  return (
    <CreditsContext.Provider value={contextValue}>
      {children}
    </CreditsContext.Provider>
  )
}

export function useCredits() {
  const context = useContext(CreditsContext)
  if (!context) {
    throw new Error('useCredits must be used within a CreditsProvider')
  }
  return context
}

// Helper hook to format credits display
export function useCreditsDisplay() {
  const { credits, isLoading } = useCredits()
  
  const formatCredits = (value: number) => {
    if (value >= 1000) {
      return `${(value / 1000).toFixed(1)}k`
    }
    return value.toString()
  }
  
  return {
    total: credits?.total_credits ?? 0,
    formatted: isLoading ? '...' : formatCredits(credits?.total_credits ?? 0),
    plan: credits?.subscription_plan || 'free',
    isLow: (credits?.total_credits ?? 0) < LOW_CREDIT_THRESHOLD,
    isEmpty: (credits?.total_credits ?? 0) === 0
  }
}
