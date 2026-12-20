import React from 'react'
import type { Metadata } from 'next'
import { KeepsakeCinemaStorefront } from '@/components/showcase/KeepsakeCinemaStorefront'
import { resolveClientPortalLocale } from '@/lib/intake/clientPortalCopy'

export const metadata: Metadata = {
  title: 'Vantage Video Studio — Sample White-Label Automated Video & 360° Real Estate Storefront',
  description:
    'Interactive Sample White-Label Video Service Provider storefront powered by SceneFlow Studio. Showcases True-Space 360° Real Estate media, 4K Property Vision Films, Life Story Memoirs, Brand Films, and SOP Courses with live $29 Blueprint & $149 Automated 4K checkout.',
}

type ShowcasePageProps = {
  searchParams?: Promise<{ lang?: string | string[] }>
}

export default async function ShowcaseStorefrontPage({ searchParams }: ShowcasePageProps) {
  const resolvedParams = searchParams ? await searchParams : undefined
  const rawLang = Array.isArray(resolvedParams?.lang)
    ? resolvedParams?.lang[0]
    : resolvedParams?.lang
  const initialLocale = rawLang ? resolveClientPortalLocale(rawLang) : 'en'

  return (
    <KeepsakeCinemaStorefront
      initialLocale={initialLocale}
      hasExplicitLocaleParam={Boolean(rawLang)}
    />
  )
}
