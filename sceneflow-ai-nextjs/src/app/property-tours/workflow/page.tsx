import React from 'react'
import type { Metadata } from 'next'
import { RealEstateWorkflowPresentation } from '@/components/property-tours/RealEstateWorkflowPresentation'
import {
  WORKFLOW_DECK_UI_STRINGS,
  WORKFLOW_PRESENTATION_SLIDES,
  getWorkflowCurrencyForLang,
  getWorkflowSlideImageUrl,
} from '@/lib/propertyTours/workflowPresentationData'
import type { PropertyLanguageCode } from '@/lib/propertyTours/types'

type WorkflowPageProps = {
  searchParams?: Promise<{ lang?: string | string[] }>
}

function normalizeLang(raw?: string): PropertyLanguageCode {
  const lower = (raw || '').trim().toLowerCase()
  if (lower === 'es' || lower === 'ja' || lower === 'th') return lower
  return 'en'
}

export async function generateMetadata({ searchParams }: WorkflowPageProps): Promise<Metadata> {
  const resolved = searchParams ? await searchParams : undefined
  const rawLang = Array.isArray(resolved?.lang) ? resolved?.lang[0] : resolved?.lang
  const lang = normalizeLang(rawLang)
  const ui = WORKFLOW_DECK_UI_STRINGS[lang] ?? WORKFLOW_DECK_UI_STRINGS.en
  const currency = getWorkflowCurrencyForLang(lang)
  const ogImagePath = getWorkflowSlideImageUrl(WORKFLOW_PRESENTATION_SLIDES[0], lang)

  return {
    title: `${ui.pageTitle} (${currency.blueprintPass}) | SceneFlow Studio`,
    description: ui.pageSubtitle,
    openGraph: {
      title: `${ui.pageTitle} | SceneFlow Studio`,
      description: ui.pageSubtitle,
      images: [
        {
          url: `https://sceneflowai.studio${ogImagePath}`,
          width: 3840,
          height: 2160,
          alt: ui.pageTitle,
        },
      ],
    },
  }
}

export default async function RealEstateWorkflowPresentationPage({
  searchParams,
}: WorkflowPageProps) {
  const resolved = searchParams ? await searchParams : undefined
  const rawLang = Array.isArray(resolved?.lang) ? resolved?.lang[0] : resolved?.lang
  return <RealEstateWorkflowPresentation initialLanguage={normalizeLang(rawLang)} />
}
