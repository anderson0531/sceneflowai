import { cookies, headers } from 'next/headers'
import { getMessages, setRequestLocale } from 'next-intl/server'
import {
  LANDING_LOCALE_COOKIE,
  LANDING_LOCALE_EXPLICIT_COOKIE,
  getLandingLocaleDirection,
} from '@/i18n/locale'
import { resolveLandingLocaleFromHints } from '@/i18n/resolveLandingLocale'

export async function loadLandingPageMessages() {
  const cookieStore = await cookies()
  const headerStore = await headers()
  const rawCookie = cookieStore.get(LANDING_LOCALE_COOKIE)?.value
  const isExplicit = cookieStore.get(LANDING_LOCALE_EXPLICIT_COOKIE)?.value === '1'
  const locale = resolveLandingLocaleFromHints({
    cookie: isExplicit ? rawCookie : undefined,
    acceptLanguage: headerStore.get('accept-language'),
  })
  setRequestLocale(locale)
  const messages = await getMessages()
  const dir = getLandingLocaleDirection(locale)
  return { locale, messages, dir }
}
