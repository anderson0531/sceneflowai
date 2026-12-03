import type { Metadata } from 'next'
import { RealEstateVerticalPage } from '@/components/marketing/RealEstateVerticalPage'

export const metadata: Metadata = {
  title: 'SceneFlow Immersive Tour™ for Real Estate Brokers & Media VSPs',
  description:
    'Deliver Social Reels, a 4K Master Walkthrough, and an interactive 360° buyer microsite with Before/After Remodels and EN/ES/JA/TH Agent Sync from 1 run—100% white-label with 0% revenue share.',
  alternates: { canonical: '/for/real-estate' },
}

export default function ForRealEstatePage() {
  return <RealEstateVerticalPage />
}
