/**
 * Landing-page currency conversion & formatting matched to the selected locale.
 *
 * Keeps exchange rates aligned across all 14 supported base UI locales
 * (`en`, `es`, `pt`, `hi`, `zh-CN`, `ar`, `th`, `ja`, `ko`, `de`, `fr`, `it`, `nl`, `ru`).
 */

export interface LandingCurrencyConfig {
  code: 'USD' | 'MXN' | 'BRL' | 'INR' | 'CNY' | 'SAR' | 'THB' | 'JPY' | 'KRW' | 'EUR' | 'RUB'
  symbol: string
  rate: number
  placement: 'prefix' | 'suffix'
  numberLocale: string
}

export const LANDING_CURRENCY_BY_LOCALE: Record<string, LandingCurrencyConfig> = {
  en: { code: 'USD', symbol: '$', rate: 1, placement: 'prefix', numberLocale: 'en-US' },
  es: { code: 'MXN', symbol: 'MX$', rate: 18.85, placement: 'prefix', numberLocale: 'es-MX' },
  pt: { code: 'BRL', symbol: 'R$', rate: 5.86, placement: 'prefix', numberLocale: 'pt-BR' },
  hi: { code: 'INR', symbol: '₹', rate: 93.8, placement: 'prefix', numberLocale: 'en-IN' },
  'zh-CN': { code: 'CNY', symbol: '¥', rate: 6.65, placement: 'prefix', numberLocale: 'zh-CN' },
  ar: { code: 'SAR', symbol: 'ر.س', rate: 3.75, placement: 'suffix', numberLocale: 'en-US' },
  th: { code: 'THB', symbol: '฿', rate: 34, placement: 'prefix', numberLocale: 'th-TH' },
  ja: { code: 'JPY', symbol: '¥', rate: 155, placement: 'prefix', numberLocale: 'ja-JP' },
  ko: { code: 'KRW', symbol: '₩', rate: 1400, placement: 'prefix', numberLocale: 'ko-KR' },
  de: { code: 'EUR', symbol: '€', rate: 0.92, placement: 'suffix', numberLocale: 'de-DE' },
  fr: { code: 'EUR', symbol: '€', rate: 0.92, placement: 'suffix', numberLocale: 'fr-FR' },
  it: { code: 'EUR', symbol: '€', rate: 0.92, placement: 'suffix', numberLocale: 'it-IT' },
  nl: { code: 'EUR', symbol: '€', rate: 0.92, placement: 'prefix', numberLocale: 'nl-NL' },
  ru: { code: 'RUB', symbol: '₽', rate: 96, placement: 'suffix', numberLocale: 'ru-RU' },
}

export function getLandingCurrencyConfig(locale?: string | null): LandingCurrencyConfig {
  if (!locale) return LANDING_CURRENCY_BY_LOCALE.en
  const trimmed = locale.trim()
  if (LANDING_CURRENCY_BY_LOCALE[trimmed]) {
    return LANDING_CURRENCY_BY_LOCALE[trimmed]
  }
  const lower = trimmed.toLowerCase()
  if (lower.startsWith('zh')) return LANDING_CURRENCY_BY_LOCALE['zh-CN']
  const base = lower.split(/[-_]/)[0]
  return LANDING_CURRENCY_BY_LOCALE[base] ?? LANDING_CURRENCY_BY_LOCALE.en
}

export function convertUsdToLocale(usdAmount: number, locale?: string | null): number {
  const cfg = getLandingCurrencyConfig(locale)
  if (cfg.rate === 1) return Math.round(usdAmount)
  return Math.round(usdAmount * cfg.rate)
}

export function formatLandingCurrency(
  usdAmount: number,
  locale?: string | null,
  magnitudeSuffix = ''
): string {
  const cfg = getLandingCurrencyConfig(locale)
  const rawConverted = usdAmount * cfg.rate
  const sign = rawConverted < 0 ? '-' : ''
  const absRaw = Math.abs(rawConverted)

  // Preserve 2 decimals for sub-unit converted prices (e.g., $0.01/cr -> ฿0.34/cr instead of ฿0/cr)
  let absFormatted: string
  if (absRaw > 0 && absRaw < 1) {
    absFormatted = absRaw.toLocaleString(cfg.numberLocale, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  } else {
    const converted = convertUsdToLocale(usdAmount, locale)
    absFormatted = Math.abs(converted).toLocaleString(cfg.numberLocale)
  }

  if (cfg.placement === 'suffix') {
    return `${sign}${absFormatted}${magnitudeSuffix} ${cfg.symbol}`
  }
  return `${sign}${cfg.symbol}${absFormatted}${magnitudeSuffix}`
}

/**
 * Replaces inline USD amounts (`$9`, `$149`, `$1,200–$4,500+`, `$8.45M`, `@$50/ชม.`) inside
 * localized landing copy with the selected locale's converted currency.
 * Preserves already-prefixed symbols like `MX$` and `R$`.
 */
export function localizeUsdText(text: string, locale?: string | null): string {
  if (!text) return text
  const cfg = getLandingCurrencyConfig(locale)
  if (cfg.code === 'USD') return text
  const withPrefixHandled = text.replace(
    /(?<![A-Za-z])\$(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)([KkMmBb])?(?![A-Za-z])/g,
    (_match, rawNum: string, suffix?: string) => {
      const numeric = Number(rawNum.replace(/,/g, ''))
      if (!Number.isFinite(numeric)) return _match
      return formatLandingCurrency(numeric, locale, suffix ?? '')
    }
  )
  // Also handle postfix USD emitted by European/Slavic translators (e.g. "9 $", "0,0120 $", "1.490 $")
  return withPrefixHandled.replace(
    /(?<![A-Za-z0-9])(\d+(?:[.,]\d+)?)([KkMmBb])?\s*\$(?![A-Za-z])/g,
    (_match, rawNum: string, suffix?: string) => {
      // Distinguish European decimal comma ("0,0120") from thousands separator ("1,490" or "1.490")
      let normalized = rawNum
      if (/^\d{1,3}\.\d{3}$/.test(rawNum)) {
        normalized = rawNum.replace(/\./g, '')
      } else if (/^\d{1,3},\d{3}$/.test(rawNum)) {
        normalized = rawNum.replace(/,/g, '')
      } else {
        normalized = rawNum.replace(',', '.')
      }
      const numeric = Number(normalized)
      if (!Number.isFinite(numeric)) return _match
      return formatLandingCurrency(numeric, locale, suffix ?? '')
    }
  )
}
