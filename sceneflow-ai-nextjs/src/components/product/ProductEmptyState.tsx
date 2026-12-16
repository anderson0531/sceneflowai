'use client'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/Button'
import type { ProductAccent } from './ProductPageHeader'

const accentCta: Record<ProductAccent, string> = {
  product: '',
  blueprint: '',
  series: 'bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-slate-950 font-semibold border-0 shadow-amber-950/30',
  production: 'bg-gradient-to-r from-indigo-500 to-cyan-600 hover:from-indigo-400 hover:to-cyan-500 text-white font-semibold border-0',
  ready: 'bg-emerald-600 hover:bg-emerald-500 text-white border-0',
}

export interface ProductEmptyStateProps {
  icon: React.ReactNode
  title: string
  description?: string
  actionLabel?: string
  onAction?: () => void
  actionHref?: string
  secondaryAction?: React.ReactNode
  accent?: ProductAccent
  className?: string
}

export function ProductEmptyState({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryAction,
  accent = 'product',
  className,
}: ProductEmptyStateProps) {
  return (
    <div
      className={cn(
        'rounded-2xl border border-dashed border-slate-700/70 bg-slate-900/50 p-8 text-center md:p-12',
        className
      )}
    >
      <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-slate-700/60 bg-slate-800/70">
        {icon}
      </div>
      <h3 className="mb-2 text-lg font-semibold text-white">{title}</h3>
      {description ? (
        <p className="mx-auto mb-6 max-w-md text-sm text-slate-400">{description}</p>
      ) : null}
      <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
        {actionLabel && onAction ? (
          <Button
            variant={accent === 'product' || accent === 'blueprint' ? 'primary' : 'default'}
            onClick={onAction}
            className={cn(accent !== 'product' && accent !== 'blueprint' && accentCta[accent])}
          >
            {actionLabel}
          </Button>
        ) : null}
        {secondaryAction}
      </div>
    </div>
  )
}
