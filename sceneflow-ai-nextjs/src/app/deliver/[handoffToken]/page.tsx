import React, { Suspense } from 'react'
import { Loader2 } from 'lucide-react'
import { ClientPublishHandoffView } from '@/components/series/ClientPublishHandoffView'

export const dynamic = 'force-dynamic'

export default async function ClientDeliveryHandoffPage({
  params,
}: {
  params: Promise<{ handoffToken: string }>
}) {
  const { handoffToken } = await params
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
          <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
        </div>
      }
    >
      <ClientPublishHandoffView handoffToken={handoffToken} />
    </Suspense>
  )
}
