import React, { Suspense } from 'react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import {
  buildPublicDemoPropertyTourDTO,
  isPublicDemoTourSlug,
} from '@/lib/propertyTours/hostingPolicy'
import { loadPublishedTourFromVercelBlob } from '@/lib/propertyTours/vercelBlobStore'
import type { PropertyTourDTO } from '@/lib/propertyTours/types'
import { StandalonePropertyTourClient } from './StandalonePropertyTourClient'

type TourPageProps = {
  params: Promise<{ slug: string }>
  searchParams?: Promise<{
    lang?: string | string[]
    room?: string | string[]
    unbranded?: string | string[]
    mls?: string | string[]
  }>
}

async function resolvePublicTourForMetadata(slug: string): Promise<PropertyTourDTO | null> {
  if (!slug) return null
  if (isPublicDemoTourSlug(slug)) {
    return buildPublicDemoPropertyTourDTO(slug)
  }
  try {
    return await loadPublishedTourFromVercelBlob(slug)
  } catch {
    return null
  }
}

export async function generateMetadata({ params, searchParams }: TourPageProps): Promise<Metadata> {
  const { slug } = await params
  const resolvedSearch = searchParams ? await searchParams : undefined
  const rawUnbranded = Array.isArray(resolvedSearch?.unbranded)
    ? resolvedSearch?.unbranded[0]
    : resolvedSearch?.unbranded
  const rawMls = Array.isArray(resolvedSearch?.mls) ? resolvedSearch?.mls[0] : resolvedSearch?.mls
  const isUnbranded =
    rawUnbranded === '1' ||
    rawUnbranded?.toLowerCase() === 'true' ||
    rawMls === '1' ||
    rawMls?.toLowerCase() === 'true'

  const tour = await resolvePublicTourForMetadata(slug)

  if (!tour) {
    return {
      title: 'Interactive Property Tour',
      description: 'Explore this interactive 360° property tour.',
    }
  }

  const firstRoom = [...(tour.rooms || [])].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))[0]
  const heroImg =
    firstRoom?.perspectives?.[firstRoom.anchorDirection ?? 'N']?.variants?.[0]?.imageUrl ||
    firstRoom?.perspectives?.N?.originalImageUrl ||
    '/images/property-tours/demo/aerial-coastal-approach.jpg'

  const absoluteHeroImg = heroImg.startsWith('http')
    ? heroImg
    : `https://sceneflowai.studio${heroImg.startsWith('/') ? heroImg : `/${heroImg}`}`

  const specs = tour.propertySpecs || {}
  const specParts = [
    specs.priceUsd ? `$${specs.priceUsd.toLocaleString('en-US')}` : null,
    specs.beds ? `${specs.beds} Beds` : null,
    specs.baths ? `${specs.baths} Baths` : null,
    specs.sqft ? `${specs.sqft.toLocaleString('en-US')} sq ft` : null,
    tour.propertyAddress || null,
  ].filter(Boolean)

  const title =
    !isUnbranded && tour.branding?.agencyName
      ? `${tour.title} | ${tour.branding.agencyName}`
      : `${tour.title} | Interactive 360° Property Tour`

  const description =
    specParts.length > 0
      ? `${specParts.join(' · ')} — Interactive 360° property tour with Before/After remodel views, multilingual guide & instant showing requests.`
      : 'Interactive 360° property tour with Before/After remodel views, multilingual guide & instant showing requests.'

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      url: `https://sceneflowai.studio/tour/${encodeURIComponent(slug)}`,
      images: [
        {
          url: absoluteHeroImg,
          width: 1280,
          height: 720,
          alt: tour.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [absoluteHeroImg],
    },
  }
}

export default async function StandalonePropertyTourPage({ params, searchParams }: TourPageProps) {
  const { slug } = await params
  const resolvedSearch = searchParams ? await searchParams : undefined
  const rawLang = Array.isArray(resolvedSearch?.lang)
    ? resolvedSearch?.lang[0]
    : resolvedSearch?.lang
  const rawRoom = Array.isArray(resolvedSearch?.room)
    ? resolvedSearch?.room[0]
    : resolvedSearch?.room
  const rawUnbranded = Array.isArray(resolvedSearch?.unbranded)
    ? resolvedSearch?.unbranded[0]
    : resolvedSearch?.unbranded
  const rawMls = Array.isArray(resolvedSearch?.mls) ? resolvedSearch?.mls[0] : resolvedSearch?.mls
  const unbrandedMode =
    rawUnbranded === '1' ||
    rawUnbranded?.toLowerCase() === 'true' ||
    rawMls === '1' ||
    rawMls?.toLowerCase() === 'true'

  // Consolidate legacy 2D Malibu /tour/demo URLs cleanly onto the unified True-Space 360° + Living Experiences showcase
  const normalizedSlug = (slug || '').trim().toLowerCase()
  if (normalizedSlug === 'demo' || normalizedSlug === 'malibu-demo' || normalizedSlug === 'sample') {
    const qs = new URLSearchParams()
    if (rawLang) qs.set('lang', rawLang)
    if (unbrandedMode) qs.set('unbranded', '1')
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    redirect(`/tour/flagship${suffix}`)
  }

  const initialTour = isPublicDemoTourSlug(slug) ? buildPublicDemoPropertyTourDTO(slug) : null

  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen w-full items-center justify-center bg-slate-950 text-slate-400">
          Loading Interactive Property Tour...
        </div>
      }
    >
      <StandalonePropertyTourClient
        initialSlug={slug}
        initialTour={initialTour}
        initialLanguageParam={rawLang ?? null}
        initialRoomParam={rawRoom ?? null}
        initialUnbrandedParam={unbrandedMode}
      />
    </Suspense>
  )
}
