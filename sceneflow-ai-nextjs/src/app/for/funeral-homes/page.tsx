import type { Metadata } from 'next'
import { FuneralHomesVerticalPage } from '@/components/marketing/FuneralHomesVerticalPage'

export const metadata: Metadata = {
  title: 'White-Label Family Tribute Cinema for Independent Funeral Homes | SceneFlow Studio',
  description:
    'Turn family photos into an heirloom 4K Tribute Film, memorial service trailer, and QR-linked printed keepsake delivered same-day under your funeral home brand—with zero shared AI training.',
  alternates: { canonical: '/for/funeral-homes' },
}

export default function ForFuneralHomesPage() {
  return <FuneralHomesVerticalPage />
}
