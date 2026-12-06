'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Legacy route redirect: Producer & Team now lives at `/dashboard/producer`
 * as a top-level Production Studio workspace rather than under Settings.
 * Preserves query params such as `?onboarding=1&checkout=success`.
 */
export default function LegacyProducerSettingsRedirectPage() {
  const router = useRouter()

  useEffect(() => {
    const search = typeof window !== 'undefined' ? window.location.search : ''
    router.replace(`/dashboard/producer${search}`)
  }, [router])

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-6 text-sm text-slate-300">
      Redirecting to Producer &amp; Team Studio…
    </div>
  )
}
