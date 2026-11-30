import React from 'react'
import type { Metadata } from 'next'
import { KeepsakeCinemaStorefront } from '@/components/showcase/KeepsakeCinemaStorefront'
import { resolveClientPortalLocale } from '@/lib/intake/clientPortalCopy'

export const metadata: Metadata = {
  title: 'Keepsake Cinema — Sample White-Label Client Storefront (Motion Video & $149 4K Demo) | SceneFlow Studio',
  description:
    'Interactive Sample White-Label Client Storefront powered by SceneFlow Studio. Showcases Motion Video as the flagship target output, sells $29 Blueprints & $149 Automated 4K Masters live, and features the optional SceneFlow Immersive Tour™ real estate add-on.',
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
