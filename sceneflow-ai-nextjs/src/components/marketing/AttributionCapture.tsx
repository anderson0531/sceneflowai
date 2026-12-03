'use client'

import { useEffect } from 'react'
import {
  captureMarketingAttribution,
  trackMarketingEvent,
  type MarketingVerticalId,
} from '@/lib/marketing/attribution'

export interface AttributionCaptureProps {
  vertical?: MarketingVerticalId
}

export function AttributionCapture({ vertical }: AttributionCaptureProps) {
  useEffect(() => {
    const captured = captureMarketingAttribution(vertical)
    trackMarketingEvent('page_viewed', {
      vertical: vertical ?? captured?.vertical ?? 'general',
      label: typeof window !== 'undefined' ? window.location.pathname : '/',
    })
  }, [vertical])

  return null
}

export default AttributionCapture
