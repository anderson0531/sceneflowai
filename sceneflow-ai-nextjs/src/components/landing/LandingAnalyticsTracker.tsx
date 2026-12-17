'use client'

import { useEffect, useRef } from 'react'
import { track as vercelTrack } from '@vercel/analytics'
import { readMarketingAttribution } from '@/lib/marketing/attribution'
import {
  LANDING_SECTIONS,
  WALKTHROUGH_TELEMETRY_DOM_EVENT,
  type IncomingLandingTelemetryEvent,
  type LandingDeviceType,
  type WalkthroughTelemetryDetail,
} from '@/lib/analytics/landingTelemetry'

const SESSION_STORAGE_KEY = 'sf_landing_sid_v1'
const TELEMETRY_ENDPOINT = '/api/landing/telemetry'
const VIEW_DWELL_THRESHOLD_MS = 1200
const FLUSH_INTERVAL_MS = 4500

function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY)
    if (existing && existing.length >= 8) return existing
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `sf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, generated)
    return generated
  } catch {
    return `sf_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`
  }
}

function detectClientDeviceType(): LandingDeviceType {
  if (typeof window === 'undefined') return 'desktop'
  const w = window.innerWidth
  if (w < 640) return 'mobile'
  if (w < 1024) return 'tablet'
  return 'desktop'
}

function sendTelemetryBatch(events: IncomingLandingTelemetryEvent[], useBeacon: boolean): void {
  if (events.length === 0 || typeof window === 'undefined') return
  const payload = JSON.stringify({ events })

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' })
      if (navigator.sendBeacon(TELEMETRY_ENDPOINT, blob)) {
        return
      }
    } catch {
      // Fall through to keepalive fetch
    }
  }

  try {
    void fetch(TELEMETRY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: payload,
      keepalive: true,
      credentials: 'omit',
    }).catch(() => undefined)
  } catch {
    // Never disrupt visitor experience
  }
}

function safeVercelTrack(name: string, props: Record<string, string | number | boolean>): void {
  try {
    vercelTrack(name, props)
  } catch {
    // Best-effort only (e.g. Hobby plan or ad-blocked)
  }
}

export interface LandingAnalyticsTrackerProps {
  locale: string
}

/**
 * Cookieless, first-party Landing Page Analytics tracker:
 *  - Tracks page views by locale, referrer host, UTM tags, and device type.
 *  - Observes every canonical landing section (including dynamically revealed ones)
 *    via IntersectionObserver + MutationObserver with a 1.2s visibility threshold.
 *  - Captures per-section dwell times flushed cleanly via sendBeacon on page hide/unload.
 *  - Captures walkthrough proof plays & watch milestones (`sf:walkthrough-telemetry`).
 */
export function LandingAnalyticsTracker({ locale }: LandingAnalyticsTrackerProps) {
  const queueRef = useRef<IncomingLandingTelemetryEvent[]>([])
  const seenSectionsRef = useRef<Set<string>>(new Set())
  const visibleSinceRef = useRef<Map<string, number>>(new Map())
  const pendingTimersRef = useRef<Map<string, number>>(new Map())
  const accumulatedDwellRef = useRef<Map<string, number>>(new Map())
  const flushedDwellRef = useRef<Map<string, number>>(new Map())

  useEffect(() => {
    if (typeof window === 'undefined') return

    const sessionId = getOrCreateSessionId()
    const path = window.location.pathname || '/'
    const deviceType = detectClientDeviceType()
    const referrerHost = document.referrer || null
    const attribution = readMarketingAttribution()
    const utmSource = attribution?.utm_source ?? null
    const utmCampaign = attribution?.utm_campaign ?? null

    // Reset per-locale view tracking when the visitor switches landing language
    seenSectionsRef.current = new Set()
    visibleSinceRef.current = new Map()
    accumulatedDwellRef.current = new Map()
    flushedDwellRef.current = new Map()

    const enqueue = (ev: IncomingLandingTelemetryEvent) => {
      queueRef.current.push(ev)
      if (queueRef.current.length >= 10) {
        flush(false)
      }
    }

    const flush = (useBeacon: boolean) => {
      if (queueRef.current.length === 0) return
      const batch = queueRef.current.splice(0, 25)
      sendTelemetryBatch(batch, useBeacon)
    }

    // 1. Page view (once per session+locale mount)
    const pageViewGuardKey = `sf_lpv_${locale}`
    let shouldSendPageView = true
    try {
      const last = Number(window.sessionStorage.getItem(pageViewGuardKey) || '0')
      if (Date.now() - last < 30_000) {
        shouldSendPageView = false
      } else {
        window.sessionStorage.setItem(pageViewGuardKey, String(Date.now()))
      }
    } catch {
      // Ignore storage errors
    }

    if (shouldSendPageView) {
      enqueue({
        eventType: 'page_view',
        sessionId,
        locale,
        path,
        referrerHost,
        utmSource,
        utmCampaign,
        deviceType,
      })
      flush(false)
    }

    // 2. Section visibility + dwell tracking
    const trackedIds = LANDING_SECTIONS.map((s) => s.id)
    const observedElements = new WeakSet<Element>()

    const markSectionVisible = (sectionId: string) => {
      const now = Date.now()
      if (!visibleSinceRef.current.has(sectionId)) {
        visibleSinceRef.current.set(sectionId, now)
      }
      if (seenSectionsRef.current.has(sectionId) || pendingTimersRef.current.has(sectionId)) {
        return
      }
      const timerId = window.setTimeout(() => {
        pendingTimersRef.current.delete(sectionId)
        if (!visibleSinceRef.current.has(sectionId) || seenSectionsRef.current.has(sectionId)) {
          return
        }
        seenSectionsRef.current.add(sectionId)
        enqueue({
          eventType: 'section_view',
          sessionId,
          locale,
          path,
          sectionId,
          deviceType,
        })
        safeVercelTrack('landing_section_view', {
          section: sectionId,
          locale,
        })
      }, VIEW_DWELL_THRESHOLD_MS)
      pendingTimersRef.current.set(sectionId, timerId)
    }

    const markSectionHidden = (sectionId: string) => {
      const timerId = pendingTimersRef.current.get(sectionId)
      if (timerId !== undefined) {
        window.clearTimeout(timerId)
        pendingTimersRef.current.delete(sectionId)
      }
      const started = visibleSinceRef.current.get(sectionId)
      if (started !== undefined) {
        visibleSinceRef.current.delete(sectionId)
        const delta = Date.now() - started
        if (delta >= 500) {
          accumulatedDwellRef.current.set(
            sectionId,
            (accumulatedDwellRef.current.get(sectionId) ?? 0) + delta
          )
        }
      }
    }

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              for (const entry of entries) {
                const sectionId = (entry.target as HTMLElement).id
                if (!sectionId) continue
                // Skip hidden sr-only placeholder anchors
                if (entry.boundingClientRect.height < 40) continue
                if (entry.isIntersecting && entry.intersectionRatio >= 0.2) {
                  markSectionVisible(sectionId)
                } else {
                  markSectionHidden(sectionId)
                }
              }
            },
            { threshold: [0, 0.2, 0.45] }
          )
        : null

    const attachSections = () => {
      if (!observer) return
      for (const id of trackedIds) {
        const el = document.getElementById(id)
        if (!el || observedElements.has(el)) continue
        // Skip sr-only placeholder spans that appear while collapsed
        if (el.tagName === 'SPAN' && el.getBoundingClientRect().height < 40) continue
        observedElements.add(el)
        observer.observe(el)
      }
    }

    attachSections()

    // Re-attach when expandable sections (Studio Deep Dive / White-Label track) mount dynamically
    const mutationObserver =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver(() => {
            attachSections()
          })
        : null

    const root = document.getElementById('main-content') || document.body
    if (mutationObserver && root) {
      mutationObserver.observe(root, { childList: true, subtree: true })
    }

    // 3. Walkthrough Proof Proof-Suite telemetry bridge
    const handleWalkthroughEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<WalkthroughTelemetryDetail>).detail
      if (!detail || !detail.trackId) return
      enqueue({
        eventType: 'walkthrough_play',
        sessionId,
        locale,
        path,
        sectionId: 'full-walkthrough-proof',
        deviceType,
        trackId: detail.trackId,
        chapterId: detail.chapterId ?? null,
        audioLocale: detail.audioLocale ?? locale,
        milestonePct: detail.milestonePct ?? 0,
      })
      safeVercelTrack('landing_walkthrough_play', {
        track: detail.trackId,
        locale,
        audioLocale: detail.audioLocale || 'en',
        milestone: detail.milestonePct ?? 0,
      })
      flush(false)
    }

    window.addEventListener(WALKTHROUGH_TELEMETRY_DOM_EVENT, handleWalkthroughEvent)

    // 4. Periodic flush + final beacon flush on tab hide / unload
    const flushDwellAndQueue = (useBeacon: boolean) => {
      const now = Date.now()
      // Snapshot currently visible sections into accumulated dwell
      for (const [sectionId, started] of visibleSinceRef.current.entries()) {
        const delta = now - started
        if (delta >= 500) {
          accumulatedDwellRef.current.set(
            sectionId,
            (accumulatedDwellRef.current.get(sectionId) ?? 0) + delta
          )
          visibleSinceRef.current.set(sectionId, now)
        }
      }
      for (const [sectionId, totalMs] of accumulatedDwellRef.current.entries()) {
        const alreadyFlushed = flushedDwellRef.current.get(sectionId) ?? 0
        const deltaMs = totalMs - alreadyFlushed
        if (deltaMs >= 1000) {
          flushedDwellRef.current.set(sectionId, totalMs)
          enqueue({
            eventType: 'section_dwell',
            sessionId,
            locale,
            path,
            sectionId,
            dwellMs: deltaMs,
            deviceType,
          })
        }
      }
      flush(useBeacon)
    }

    const intervalId = window.setInterval(() => flush(false), FLUSH_INTERVAL_MS)

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushDwellAndQueue(true)
      }
    }
    const onPageHide = () => {
      flushDwellAndQueue(true)
    }

    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('pagehide', onPageHide)

    return () => {
      window.clearInterval(intervalId)
      for (const timerId of pendingTimersRef.current.values()) {
        window.clearTimeout(timerId)
      }
      pendingTimersRef.current.clear()
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener(WALKTHROUGH_TELEMETRY_DOM_EVENT, handleWalkthroughEvent)
      observer?.disconnect()
      mutationObserver?.disconnect()
      flushDwellAndQueue(true)
    }
  }, [locale])

  return null
}
