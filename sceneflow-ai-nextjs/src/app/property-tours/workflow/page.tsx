import React from 'react'
import type { Metadata } from 'next'
import { RealEstateWorkflowPresentation } from '@/components/property-tours/RealEstateWorkflowPresentation'
import type { PropertyLanguageCode } from '@/lib/propertyTours/types'

export const metadata: Metadata = {
  title: '4K Real Estate Production Workflow Presentation ($29 Blueprint → Custom Property Tour) | SceneFlow Studio',
  description:
    'Interactive 8-stage 4K Real Estate production workflow deck in EN, ES, JA, and Thai — from $29 Blueprint purchase and 4K AR visual review through Motion Video Master and the end-of-production Seller Tour Customizer.',
  openGraph: {
    title: 'SceneFlow · 4K Real Estate Production Workflow Presentation',
    description:
      'Step through the complete 8-stage Real Estate pipeline (2-Bedroom Condos to Estates) with 4K visuals and EN/ES/JA/TH presenter guidance — zero credits required.',
    images: [
      {
        url: 'https://sceneflowai.studio/images/property-tours/workflow/slide-01-4k.webp',
        width: 3840,
        height: 2160,
        alt: 'SceneFlow 4K Real Estate Production Workflow Presentation',
      },
    ],
  },
}

type WorkflowPageProps = {
  searchParams?: Promise<{ lang?: string | string[] }>
}

function normalizeLang(raw?: string): PropertyLanguageCode {
  const lower = (raw || '').trim().toLowerCase()
  if (lower === 'es' || lower === 'ja' || lower === 'th') return lower
  return 'en'
}

export default async function RealEstateWorkflowPresentationPage({
  searchParams,
}: WorkflowPageProps) {
  const resolved = searchParams ? await searchParams : undefined
  const rawLang = Array.isArray(resolved?.lang) ? resolved?.lang[0] : resolved?.lang
  return <RealEstateWorkflowPresentation initialLanguage={normalizeLang(rawLang)} />
}
