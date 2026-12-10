'use client'

import React from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  PublishingPromoTab,
  type PublishingPromoTabProps,
} from './PublishingPromoTab'

export interface PromoStudioDialogProps extends PublishingPromoTabProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Promo authoring, separate from Publish. The tab body is unchanged. */
export function PromoStudioDialog({
  open,
  onOpenChange,
  ...tabProps
}: PromoStudioDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl w-[96vw] h-[88vh] flex flex-col gap-0 p-0 overflow-hidden bg-slate-950 border-slate-800">
        <DialogHeader className="px-6 pt-5 pb-3 shrink-0 border-b border-gray-800/80 bg-gradient-to-r from-fuchsia-950/30 via-slate-950 to-indigo-950/30">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <DialogTitle className="text-lg font-semibold text-white">Promo Builder</DialogTitle>
              <DialogDescription className="text-xs text-slate-400 mt-0.5">
                Compose promo cuts from story scenes plus original promo shots, auto-planned Narration cues, campaign-tailored Music, and live Studio syncing.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>
        <div className="flex-1 min-h-0 overflow-hidden px-6 pb-5 pt-3 flex flex-col gap-3">
          <PublishingPromoTab {...tabProps} />
        </div>
      </DialogContent>
    </Dialog>
  )
}
