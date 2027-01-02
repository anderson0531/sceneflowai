import type { Metadata } from 'next'
import { getTranslations } from 'next-intl/server'
import { LANDING_LOCALES, getLandingLocaleDirection, isLandingLocale } from '@/i18n/locale'
import { getDefaultOgImage, resolveCanonicalSiteUrl } from '@/lib/seo/siteUrl'

export async function generateLandingMetadata(locale: string): Promise<Metadata> {
  if (!isLandingLocale(locale)) return {}

  const siteUrl = resolveCanonicalSiteUrl()
  const ogImage = getDefaultOgImage(siteUrl)

  const t = await getTranslations({ locale, namespace: 'metadata' })
  const title = t('title')
  const description = t('description')
  const localePath = locale === 'en' ? '' : `/${locale}`
  const canonical = `${siteUrl}${localePath}`

  const languages: Record<string, string> = {
    'x-default': siteUrl,
  }
  for (const code of LANDING_LOCALES) {
    const path = code === 'en' ? '' : `/${code}`
    languages[code] = `${siteUrl}${path}`
  }

  return {
    title: { absolute: title },
    description,
    alternates: {
      canonical,
      languages,
    },
    openGraph: {
      type: 'website',
      siteName: 'SceneFlow Studio',
      title,
      description,
      url: canonical,
      locale: locale.replace('-', '_'),
      images: [ogImage],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      creator: '@sceneflowai',
      images: [ogImage.url],
    },
    other: {
      'content-language': locale,
      direction: getLandingLocaleDirection(locale),
    },
  }
}
