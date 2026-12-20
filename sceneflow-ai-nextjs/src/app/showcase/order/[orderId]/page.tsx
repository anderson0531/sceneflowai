import React, { Suspense } from 'react'
import { ShowcaseOrderStatusClient } from '@/components/showcase/ShowcaseOrderStatusClient'

type PageProps = {
  params: Promise<{ orderId: string }>
}

export default async function ShowcaseOrderStatusPage({ params }: PageProps) {
  const { orderId } = await params
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#05080F] flex items-center justify-center text-slate-300 text-sm">
          Loading your Vantage Video Studio order...
        </div>
      }
    >
      <ShowcaseOrderStatusClient orderId={orderId} />
    </Suspense>
  )
}
