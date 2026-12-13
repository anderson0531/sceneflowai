import React from 'react'
import type { Metadata } from 'next'
import {
  getWalkthroughScreen,
  getWalkthroughStats,
  getWalkthroughSubScreen,
  isWalkthroughScreenId,
  type WalkthroughScreenId,
} from '@/config/walkthrough/catalog'
import { WalkthroughAtlasClient } from '@/components/walkthrough/WalkthroughAtlasClient'

type WalkthroughPageProps = {
  params: Promise<{ slug?: string[] }>
  searchParams?: Promise<{
    pin?: string | string[]
    mode?: string | string[]
    q?: string | string[]
  }>
}

function firstParam(value?: string | string[]): string | undefined {
  if (Array.isArray(value)) return value[0]
  return value
}

export async function generateMetadata({ params }: WalkthroughPageProps): Promise<Metadata> {
  const { slug } = await params
  const stats = getWalkthroughStats()
  const rawScreen = slug?.[0]
  const rawSub = slug?.[1]

  if (rawScreen && isWalkthroughScreenId(rawScreen)) {
    const screen = getWalkthroughScreen(rawScreen)
    const sub = getWalkthroughSubScreen(screen, rawSub)
    return {
      title: `${screen.title}: ${sub.shortTitle} — Interactive Studio Walkthrough | SceneFlow Studio`,
      description: `${sub.subtitle} Explore all ${stats.screenCount} SceneFlow screens and ${stats.hotspotCount} interactive controls.`,
    }
  }

  return {
    title: 'Interactive Studio Atlas — 7-Screen Platform Walkthrough | SceneFlow Studio',
    description: `Inspect every screen, sub-screen, and control across SceneFlow Studio: Dashboard, Projects, Series Room, Producer & Team, Blueprint Room, Production Stage, and Screening Room (${stats.subScreenCount} workspaces, ${stats.hotspotCount} annotated controls).`,
  }
}

export default async function WalkthroughPage({
  params,
  searchParams,
}: WalkthroughPageProps) {
  const { slug } = await params
  const resolvedSearch = searchParams ? await searchParams : undefined

  const rawScreen = slug?.[0]
  const initialScreenId: WalkthroughScreenId =
    rawScreen && isWalkthroughScreenId(rawScreen) ? rawScreen : 'dashboard'
  const initialSubScreenId = slug?.[1]

  const initialPin = firstParam(resolvedSearch?.pin)
  const rawMode = firstParam(resolvedSearch?.mode)
  const initialMode = rawMode === 'tour' ? 'tour' : 'explore'
  const initialSearchQuery = firstParam(resolvedSearch?.q)

  return (
    <WalkthroughAtlasClient
      initialScreenId={initialScreenId}
      initialSubScreenId={initialSubScreenId}
      initialPin={initialPin}
      initialMode={initialMode}
      initialSearchQuery={initialSearchQuery}
    />
  )
}
