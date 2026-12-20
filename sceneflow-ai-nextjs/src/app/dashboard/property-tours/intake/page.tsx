'use client'

import React from 'react'
import Link from 'next/link'
import { ArrowLeft, Compass, Sparkles } from 'lucide-react'
import { ProductPageHeader, ProductPageShell } from '@/components/product'
import { AutomatedTourIntakeWizard } from '@/components/property-tours/AutomatedTourIntakeWizard'

export default function AutomatedPropertyTourIntakePage() {
  return (
    <ProductPageShell>
      <ProductPageHeader
        icon={<Sparkles className="h-6 w-6" />}
        eyebrow="Automated Blueprint-Style Tour Intake"
        title="Automated 360° Property Tour Intake"
        subtitle="Paste any MLS listing description, batch-drop 4 eye-level smartphone photos per room, review your exact SceneCredit quote ($150K condo to $10M estate), and build your 4K True-Space 360° tour in one click."
        secondaryActions={
          <Link
            href="/dashboard/property-tours"
            className="inline-flex items-center gap-2 rounded-xl border border-gray-700 bg-gray-900/80 px-4 py-2 text-xs font-semibold text-gray-200 hover:bg-gray-800 hover:text-white transition"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Property Tours</span>
          </Link>
        }
        primaryAction={
          <Link
            href="/tour/flagship"
            target="_blank"
            className="inline-flex items-center gap-2 rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25 transition"
          >
            <Compass className="h-4 w-4 text-cyan-300" />
            <span>View Live Flagship Output</span>
          </Link>
        }
      />

      <AutomatedTourIntakeWizard />
    </ProductPageShell>
  )
}
