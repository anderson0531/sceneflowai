import React from 'react'
import type { Metadata } from 'next'
import { KeepsakeCinemaStorefront } from '@/components/showcase/KeepsakeCinemaStorefront'
import { resolveClientPortalLocale } from '@/lib/intake/clientPortalCopy'

export const metadata: Metadata = {
  title: 'Keepsake Cinema — Sample White-Label Client Storefront ($149 Express Demo) | SceneFlow Studio',
  description:
    'Interactive Sample White-Label Client Storefront powered by SceneFlow Studio. Demonstrates how Video Service Providers retail $29 Blueprints and $149 Same-Day 4K Cinema Films under their own brand.',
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
