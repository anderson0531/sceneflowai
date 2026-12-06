'use client'

import { useEffect } from 'react'
import { Globe } from 'lucide-react'
import { GroupedLanguageSelector } from '@/components/vision/GroupedLanguageSelector'
import { GoogleTranslate } from '@/app/components/GoogleTranslate'
import { toGoogleTranslateCode } from '@/constants/veoLanguages'
import { normalizeAudioLanguageCodes } from '@/lib/blueprint/storyboardPlayerHelpers'
import {
  formatPortalCopy,
  resolveClientPortalLocale,
  SUPPORTED_CLIENT_PORTAL_LOCALES,
  toBlueprintReviewLanguageCode,
} from '@/lib/intake/clientPortalCopy'

export function applyGoogleTranslateLanguage(code: string) {
  if (typeof document === 'undefined') return
  const gt = code === 'en' ? 'en' : toGoogleTranslateCode(code)
  const select = document.querySelector('.goog-te-combo') as HTMLSelectElement | null
  if (select) {
    select.value = gt
    select.dispatchEvent(new Event('change'))
    return
  }
  document.cookie = `googtrans=/en/${gt}; path=/`
  document.cookie = `googtrans=/en/${gt}; domain=${window.location.hostname}; path=/`
}

type Props = {
  language: string
  onLanguageChange: (code: string) => void
  /** Optional allowlist of language codes (e.g., languages that have creator-generated audio). */
  filterCodes?: string[]
  /** When true, also drive Google page translation for read fallback. */
  enableGoogleTranslate?: boolean
  /** Compact mode omits the text label for tight header toolbars. */
  compact?: boolean
  className?: string
}

const PORTAL_LOCALE_CODES = new Set(
  SUPPORTED_CLIENT_PORTAL_LOCALES.map((loc) => toBlueprintReviewLanguageCode(loc.code))
)

export function BlueprintShareLanguageControls({
  language,
  onLanguageChange,
  filterCodes,
  enableGoogleTranslate = true,
  compact = false,
  className,
}: Props) {
  useEffect(() => {
    if (!enableGoogleTranslate || language === 'en') return
    const t = window.setTimeout(() => applyGoogleTranslateLanguage(language), 600)
    return () => window.clearTimeout(t)
  }, [language, enableGoogleTranslate])

  const activePortalLocale = resolveClientPortalLocale(language)
  const normalizedSelectValue = normalizeAudioLanguageCodes([language])[0] || language
  const hasNativePortalCopy = PORTAL_LOCALE_CODES.has(normalizedSelectValue)

  return (
    <div className={className} data-native-portal-locale={hasNativePortalCopy ? 'true' : 'false'}>
      {enableGoogleTranslate ? <GoogleTranslate /> : null}
      <div className="inline-flex items-center gap-2">
        <Globe className="h-4 w-4 text-purple-400 shrink-0" aria-hidden />
        {!compact && (
          <span className="text-xs text-gray-400 hidden sm:inline">
            {formatPortalCopy(activePortalLocale, 'languageLabel')}
          </span>
        )}
        <GroupedLanguageSelector
          value={normalizedSelectValue}
          onValueChange={onLanguageChange}
          filterCodes={filterCodes && filterCodes.length > 0 ? filterCodes : undefined}
          size="sm"
          intent="navigate"
          className="min-w-[116px] sm:min-w-[156px]"
        />
      </div>
    </div>
  )
}
