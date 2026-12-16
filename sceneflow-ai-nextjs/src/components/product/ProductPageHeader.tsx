'use client'

import { cn } from '@/lib/utils'

export type ProductAccent = 'product' | 'series' | 'blueprint' | 'production' | 'ready'

const accentIconTile: Record<ProductAccent, string> = {
  product: 'bg-gradient-to-br from-cyan-500/25 to-indigo-600/25 border-cyan-500/30 text-cyan-300',
  blueprint: 'bg-gradient-to-br from-cyan-500/25 to-indigo-600/25 border-cyan-500/30 text-cyan-300',
  series: 'bg-gradient-to-br from-amber-500/25 to-orange-600/25 border-amber-500/30 text-amber-300',
  production: 'bg-gradient-to-br from-indigo-500/25 to-cyan-600/25 border-indigo-500/30 text-indigo-300',
  ready: 'bg-emerald-500/20 border-emerald-500/30 text-emerald-300',
}

const accentEyebrow: Record<ProductAccent, string> = {
  product: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  blueprint: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
  series: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  production: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  ready: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
}

export interface ProductPageHeaderProps {
  icon: React.ReactNode
  title: string
  subtitle?: string
  eyebrow?: string
  accent?: ProductAccent
  primaryAction?: React.ReactNode
  secondaryActions?: React.ReactNode
  className?: string
}

export function ProductPageHeader({
  icon,
  title,
  subtitle,
  eyebrow,
  accent = 'product',
  primaryAction,
  secondaryActions,
  className,
}: ProductPageHeaderProps) {
  return (
    <div
      className={cn(
        'mb-8 flex flex-col gap-4 md:flex-row md:items-center md:justify-between',
        className
      )}
    >
      <div className="flex items-start gap-4">
        <div
          className={cn(
            'flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border',
            accentIconTile[accent]
          )}
        >
          {icon}
        </div>
        <div>
          {eyebrow ? (
            <span
              className={cn(
                'mb-1 inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-semibold',
                accentEyebrow[accent]
              )}
            >
              {eyebrow}
            </span>
          ) : null}
          <h1 className="text-2xl font-bold text-white md:text-3xl">{title}</h1>
          {subtitle ? <p className="mt-1 text-gray-400">{subtitle}</p> : null}
        </div>
      </div>
      {(primaryAction || secondaryActions) && (
        <div className="flex w-full flex-col items-stretch gap-2 sm:flex-row sm:items-center md:w-auto">
          {secondaryActions}
          {primaryAction}
        </div>
      )}
    </div>
  )
}
