'use client'

import { useEffect, useMemo, useState } from 'react'
import { X, Loader, ExternalLink, ShieldCheck, Beaker, CheckCircle, Copy } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import {
  ADDON_PACK_CATALOG,
  TIER_CATALOG,
  normalizeAddonPackId,
  normalizeTierName,
} from '@/lib/billing/tierCatalog'
import { toast } from 'sonner'

interface WhopCheckoutModalProps {
  isOpen: boolean
  sessionId: string
  tierName?: string
  returnUrl: string
  purchaseUrl?: string
  promoCode?: string | null
  userEmail?: string | null
  isTestMode?: boolean
  isTestActivating?: boolean
  onTestActivate?: (tierName: string) => Promise<void> | void
  onClose: () => void
  onComplete?: () => void
}

export function WhopCheckoutModal({
  isOpen,
  sessionId,
  tierName,
  purchaseUrl,
  promoCode,
  userEmail,
  isTestMode = false,
  isTestActivating = false,
  onTestActivate,
  onClose,
}: WhopCheckoutModalProps) {
  const [copiedPromo, setCopiedPromo] = useState(false)

  const planSummary = useMemo(() => {
    if (!tierName) return null
    const addonId = normalizeAddonPackId(tierName)
    if (addonId) {
      const pack = ADDON_PACK_CATALOG[addonId]
      return {
        key: addonId,
        title: pack.displayName,
        shortTitle: pack.displayName,
        priceLabel: `$${pack.priceUsd} one-time`,
        creditsLabel: `${pack.credits.toLocaleString()} add-on credits (12-month validity)`,
      }
    }
    const normalizedTier = normalizeTierName(tierName)
    if (normalizedTier) {
      const tier = TIER_CATALOG[normalizedTier]
      const shortName = tier.displayName.split('—')[0].trim()
      return {
        key: normalizedTier,
        title: `${tier.displayName}`,
        shortTitle: `${shortName} Plan`,
        priceLabel: tier.isOneTime ? `$${tier.priceUsd} one-time` : `$${tier.priceUsd}/month`,
        creditsLabel: `${tier.credits.toLocaleString()} credits${tier.isOneTime ? '' : '/month'} • ${tier.storageGb} GB Vault`,
      }
    }
    return null
  }, [tierName])

  const hostedCheckoutUrl = useMemo(() => {
    const raw =
      purchaseUrl ||
      (sessionId ? `https://whop.com/checkout/${sessionId}/` : '')
    if (!raw) return ''
    try {
      const url = new URL(raw)
      if (userEmail && userEmail.trim() && !url.searchParams.has('email')) {
        url.searchParams.set('email', userEmail.trim())
      }
      if (promoCode && promoCode.trim() && !url.searchParams.has('promoCode')) {
        url.searchParams.set('promoCode', promoCode.trim())
      }
      return url.toString()
    } catch {
      return raw
    }
  }, [purchaseUrl, sessionId, userEmail, promoCode])

  useEffect(() => {
    if (!isOpen) return
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = 'unset'
    }
  }, [isOpen])

  if (!isOpen) return null

  const activePromo = promoCode?.trim() || (isTestMode ? 'sceneflowtest100' : null)

  const handleCopyPromo = async () => {
    if (!activePromo) return
    try {
      await navigator.clipboard.writeText(activePromo)
      setCopiedPromo(true)
      toast.success(`Copied promo code ${activePromo}`)
      setTimeout(() => setCopiedPromo(false), 2500)
    } catch {
      // Ignore clipboard errors
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-sm">
      <div className="relative w-full max-w-lg max-h-[90dvh] flex flex-col bg-dark-card border border-dark-border rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center justify-between p-4 border-b border-dark-border shrink-0">
          <h3 className="text-lg font-semibold text-white">Complete Checkout</h3>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-gray-400 hover:text-white hover:bg-dark-bg transition-colors"
            aria-label="Close checkout"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto flex-1">
          {planSummary && (
            <div className="p-3.5 sm:p-4 rounded-xl bg-gray-900/90 border border-gray-700/70 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm sm:text-base font-bold text-white truncate">{planSummary.title}</div>
                <div className="text-xs text-gray-400 mt-0.5">{planSummary.creditsLabel}</div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-base sm:text-lg font-bold text-sf-primary">{planSummary.priceLabel}</div>
              </div>
            </div>
          )}

          {isTestMode && onTestActivate && planSummary ? (
            <div className="p-3.5 sm:p-4 rounded-xl border-2 border-amber-500/40 bg-amber-950/25 space-y-3">
              <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
                <Beaker className="w-4 h-4 text-amber-400 shrink-0" />
                <span>Admin Test Mode — Instant Activation ($0)</span>
              </div>
              <p className="text-xs text-amber-200/90 leading-relaxed">
                Whop operates exclusively in <strong>Live Mode</strong> (test card numbers like <code className="px-1 py-0.5 rounded bg-black/40 font-mono">4242…</code> are declined by Whop&apos;s live processor, and <code className="px-1 py-0.5 rounded bg-black/40 font-mono">whop.com</code> logs third-party guest/analytics warnings in DevTools). Click below to activate this plan and grant full credits immediately on SceneFlow AI Studio.
              </p>
              <Button
                onClick={() => onTestActivate(planSummary.key)}
                disabled={isTestActivating}
                className="w-full bg-amber-500 hover:bg-amber-400 text-black font-semibold flex items-center justify-center gap-2 text-sm"
              >
                {isTestActivating ? (
                  <>
                    <Loader className="w-4 h-4 animate-spin shrink-0" />
                    <span>Activating {planSummary.shortTitle}…</span>
                  </>
                ) : (
                  <>
                    <CheckCircle className="w-4 h-4 shrink-0" />
                    <span>Activate {planSummary.shortTitle} ($0 Test)</span>
                  </>
                )}
              </Button>
            </div>
          ) : null}

          <div className="space-y-3 text-center">
            {!isTestMode && (
              <div className="w-12 h-12 mx-auto rounded-full bg-sf-primary/20 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-sf-primary" />
              </div>
            )}
            <div className="space-y-1">
              <h4 className="text-sm font-semibold text-white">
                {isTestMode ? 'Or Continue to Live Whop Checkout' : 'Secure Checkout via Whop'}
              </h4>
              <p className="text-gray-400 text-xs max-w-md mx-auto">
                {isTestMode
                  ? 'Requires a real payment method on whop.com. For live discount testing, apply promo code sceneflowtest100 at checkout.'
                  : 'You will be redirected to Whop to complete your purchase and automatically returned to SceneFlow AI Studio.'}
              </p>
            </div>

            {activePromo && (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-950/25 p-3 space-y-1.5">
                <div className="flex items-center justify-center gap-2 text-xs text-gray-200">
                  <span>{promoCode ? 'Your Single-Use Invite Code:' : 'Live Promo Code:'}</span>
                  <button
                    type="button"
                    onClick={handleCopyPromo}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-gray-900 hover:bg-gray-800 border border-emerald-500/40 font-mono text-emerald-300 font-semibold transition-colors"
                  >
                    <span>{activePromo}</span>
                    <Copy className="w-3 h-3" />
                  </button>
                  {copiedPromo && <span className="text-green-400 font-medium">Copied!</span>}
                </div>
                {promoCode && (
                  <p className="text-[11px] text-emerald-200/80">
                    Automatically pre-filled on Whop checkout. Enter a valid card to activate your workspace (enables upgrades &amp; Add-On credit packs).
                  </p>
                )}
              </div>
            )}

            {hostedCheckoutUrl ? (
              <Button
                onClick={() => window.location.assign(hostedCheckoutUrl)}
                variant={isTestMode ? 'outline' : 'default'}
                className={
                  isTestMode
                    ? 'w-full border-gray-600 text-gray-200 hover:bg-gray-800 flex items-center justify-center gap-2 text-sm'
                    : 'w-full bg-sf-primary hover:bg-sf-accent text-white flex items-center justify-center gap-2 text-sm'
                }
              >
                <span>{isTestMode ? 'Open Live Whop Checkout' : 'Continue to Checkout'}</span>
                <ExternalLink className="w-4 h-4 shrink-0" />
              </Button>
            ) : (
              <div className="flex flex-col items-center justify-center gap-3 py-2">
                <Loader className="w-6 h-6 animate-spin text-sf-primary" />
                <p className="text-gray-400 text-sm">Preparing checkout session…</p>
              </div>
            )}
          </div>
        </div>

        <div className="p-4 border-t border-dark-border shrink-0">
          <Button variant="outline" className="w-full border-dark-border" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </div>
    </div>
  )
}
