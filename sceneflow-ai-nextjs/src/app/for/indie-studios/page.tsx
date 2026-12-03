import type { Metadata } from 'next'
import { IndieStudiosVerticalPage } from '@/components/marketing/IndieStudiosVerticalPage'

export const metadata: Metadata = {
  title: 'Solo AI Film Studios & Living-Room Smart TV Longform | SceneFlow Studio',
  description:
    'Lock character and world continuity across 360+ 4K shots, ship 70+ language YouTube Multi-Language Audio tracks, and pass YPP monetization while retaining 100% IP ownership.',
  alternates: { canonical: '/for/indie-studios' },
}

export default function ForIndieStudiosPage() {
  return <IndieStudiosVerticalPage />
}
