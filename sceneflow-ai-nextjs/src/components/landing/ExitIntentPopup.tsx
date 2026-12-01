'use client'

import { useState, useEffect, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { X, Sparkles, Gift, ArrowRight } from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { getSignupUrlForTier } from '@/lib/billing/checkoutIntent'
import { openPrelaunchAccessModal } from '@/components/landing/PrelaunchAccessModal'
import { localizeUsdText } from '@/lib/i18n/landingCurrency'

const STORAGE_KEY = 'sceneflow_exit_intent_shown'
const MIN_TIME_ON_PAGE = 10000 // 10 seconds before showing popup
const COOLDOWN_DAYS = 7 // Don't show again for 7 days after dismissing

interface ExitIntentPopupProps {
  /** URL to redirect to on CTA click */
  ctaUrl?: string
}

export default function ExitIntentPopup({ 
  ctaUrl = getSignupUrlForTier('explorer'),
}: ExitIntentPopupProps) {
  const locale = useLocale()
  const t = useTranslations('exitIntent')
  const [isVisible, setIsVisible] = useState(false)
  const [email, setEmail] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [canShow, setCanShow] = useState(false)

  // Check if we should show the popup
  useEffect(() => {
    const checkEligibility = () => {
      try {
        const stored = localStorage.getItem(STORAGE_KEY)
        if (stored) {
          const data = JSON.parse(stored)
          const daysSinceShown = (Date.now() - data.timestamp) / (1000 * 60 * 60 * 24)
          if (daysSinceShown < COOLDOWN_DAYS) {
            return false
          }
        }
        return true
      } catch {
        return true
      }
    }

    // Wait minimum time before enabling popup
    const timer = setTimeout(() => {
      if (checkEligibility()) {
        setCanShow(true)
      }
    }, MIN_TIME_ON_PAGE)

    return () => clearTimeout(timer)
  }, [])

  // Handle exit intent detection
  const handleMouseLeave = useCallback((e: MouseEvent) => {
    // Only trigger on leaving from top of page
    if (e.clientY <= 0 && canShow && !isVisible) {
      setIsVisible(true)
    }
  }, [canShow, isVisible])

  useEffect(() => {
    if (!canShow) return

    document.addEventListener('mouseleave', handleMouseLeave)
    
    return () => {
      document.removeEventListener('mouseleave', handleMouseLeave)
    }
  }, [canShow, handleMouseLeave])

  // Handle escape key
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isVisible) {
        handleClose()
      }
    }

    document.addEventListener('keydown', handleEscape)
    return () => document.removeEventListener('keydown', handleEscape)
  }, [isVisible])

  const handleClose = () => {
    setIsVisible(false)
    // Mark as shown
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        timestamp: Date.now(),
        action: 'dismissed'
      }))
    } catch {
      // Ignore localStorage errors
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || isSubmitting) return

    setIsSubmitting(true)

    try {
      // Submit directly to Pre-Launch Access Requests (and mirror to launch waitlist)
      const [accessRes] = await Promise.all([
        fetch('/api/access-requests', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            requestType: 'initial_access',
            email: email.trim(),
            requestedTier: 'explorer',
            requestedCredits: 750,
            source: 'exit-intent',
          }),
        }),
        fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim(), source: 'exit-intent' }),
        }).catch(() => null),
      ])

      if (accessRes.ok) {
        setSubmitted(true)
        // Mark as converted
        localStorage.setItem(STORAGE_KEY, JSON.stringify({
          timestamp: Date.now(),
          action: 'subscribed',
          email
        }))
      }
    } catch (error) {
      console.error('Failed to submit email:', error)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCTAClick = (e?: React.MouseEvent) => {
    // Mark as converted
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        timestamp: Date.now(),
        action: 'cta_clicked'
      }))
    } catch {
      // Ignore
    }
    setIsVisible(false)
    if (openPrelaunchAccessModal({ tier: 'explorer', source: 'exit-intent' })) {
      e?.preventDefault()
    }
  }

  return (
    <AnimatePresence>
      {isVisible && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm z-[100]"
            onClick={handleClose}
            aria-hidden="true"
          />
          
          {/* Modal */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-[101] w-full max-w-md p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="exit-intent-title"
          >
            <div className="bg-gradient-to-br from-slate-900 to-slate-800 rounded-2xl border border-slate-700 shadow-2xl overflow-hidden">
              {/* Close button */}
              <button
                onClick={handleClose}
                className="absolute top-4 right-4 p-2 text-gray-400 hover:text-white transition-colors rounded-lg hover:bg-slate-700/50"
                aria-label={t('closePopup')}
              >
                <X className="w-5 h-5" />
              </button>

              <div className="bg-gradient-to-r from-cyan-500/20 via-purple-500/20 to-amber-500/20 px-6 pt-8 pb-6 text-center">
                <div className="w-16 h-16 bg-gradient-to-r from-cyan-500 to-purple-600 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Gift className="w-8 h-8 text-white" />
                </div>
                <h2 id="exit-intent-title" className="text-2xl font-bold text-white mb-2">
                  {t('title')}
                </h2>
                <p className="text-gray-300 text-sm">
                  {t('subtitle')}
                </p>
              </div>

              {/* Content */}
              <div className="px-6 pb-6">
                {submitted ? (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="text-center py-6"
                  >
                    <Sparkles className="w-12 h-12 text-cyan-400 mx-auto mb-4" />
                    <h3 className="text-xl font-semibold text-white mb-2">{t('successTitle')}</h3>
                    <p className="text-gray-400 text-sm mb-4">
                      {t('successSubtitle')}
                    </p>
                    <a
                      href={ctaUrl}
                      onClick={handleCTAClick}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold rounded-lg hover:from-cyan-600 hover:to-purple-700 transition-all"
                    >
                      {localizeUsdText(t('ctaText'), locale)}
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  </motion.div>
                ) : (
                  <>
                    <div className="space-y-3 my-6">
                      {[0, 1, 2].map((index) => (
                        <div key={index} className="flex items-center gap-3 text-sm">
                          <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 ${
                            index === 0 ? 'bg-cyan-500/20' : index === 1 ? 'bg-purple-500/20' : 'bg-amber-500/20'
                          }`}>
                            <span className={`text-xs ${
                              index === 0 ? 'text-cyan-400' : index === 1 ? 'text-purple-400' : 'text-amber-400'
                            }`}>✓</span>
                          </div>
                          <span className="text-gray-300">{t(`benefits.${index}`)}</span>
                        </div>
                      ))}
                    </div>

                    {/* Email form */}
                    <form onSubmit={handleSubmit} className="space-y-4">
                      <div>
                        <input
                          type="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder={t('emailPlaceholder')}
                          required
                          className="w-full px-4 py-3 bg-slate-800 border border-slate-600 rounded-lg text-white placeholder-gray-400 focus:outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 transition-colors"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-3 bg-gradient-to-r from-cyan-500 to-purple-600 text-white font-semibold rounded-lg hover:from-cyan-600 hover:to-purple-700 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {isSubmitting ? (
                          <span className="animate-pulse">{t('subscribing')}</span>
                        ) : (
                          <>
                            {t('subscribe')}
                            <ArrowRight className="w-4 h-4" />
                          </>
                        )}
                      </button>
                    </form>

                    <div className="mt-4 text-center">
                      <span className="text-gray-500 text-sm">{t('or')}</span>
                      <a
                        href={ctaUrl}
                        onClick={handleCTAClick}
                        className="block mt-2 text-cyan-400 hover:text-cyan-300 text-sm font-medium transition-colors"
                      >
                        {localizeUsdText(t('startNow'), locale)}
                      </a>
                    </div>

                    <p className="text-xs text-gray-500 text-center mt-4">
                      {t('privacy')}
                    </p>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  )
}
