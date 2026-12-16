'use client'

import React from 'react'
import { cn } from '@/lib/utils'
import type { ProductAccent } from './ProductPageHeader'

export type ProductTabAttention = 'missing' | 'stale' | 'ready'

export interface ProductTabItem {
  key: string
  label: string
  icon?: React.ReactNode
  count?: number
  attention?: ProductTabAttention
}

export interface ProductTabListProps {
  tabs: ProductTabItem[]
  activeKey: string
  onChange: (key: string) => void
  variant?: 'folder' | 'pill'
  accent?: ProductAccent
  className?: string
  trailing?: React.ReactNode
}

const activeCountBadge: Record<ProductAccent, string> = {
  product: 'bg-cyan-500/20 text-cyan-300',
  blueprint: 'bg-cyan-500/20 text-cyan-300',
  series: 'bg-amber-500/20 text-amber-300',
  production: 'bg-indigo-500/20 text-indigo-300',
  ready: 'bg-emerald-500/20 text-emerald-300',
}

const activePill: Record<ProductAccent, string> = {
  product: 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35',
  blueprint: 'bg-cyan-500/15 text-cyan-200 border-cyan-500/35',
  series: 'bg-amber-500/15 text-amber-200 border-amber-500/35',
  production: 'bg-indigo-500/15 text-indigo-200 border-indigo-500/35',
  ready: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/35',
}

const activeFolderIcon: Record<ProductAccent, string> = {
  product: 'text-cyan-400',
  blueprint: 'text-cyan-400',
  series: 'text-amber-400',
  production: 'text-indigo-400',
  ready: 'text-emerald-400',
}

const attentionDotClass: Record<ProductTabAttention, string> = {
  missing: 'bg-red-500',
  stale: 'bg-amber-400',
  ready: 'bg-emerald-500',
}

const attentionLabel: Record<ProductTabAttention, string> = {
  missing: 'Missing reference images',
  stale: 'Stale stills need refresh',
  ready: 'No remaining agent work',
}

function TabAttentionDot({ attention }: { attention?: ProductTabAttention }) {
  if (!attention) return null
  return (
    <span
      className={cn('h-1.5 w-1.5 rounded-full shrink-0', attentionDotClass[attention])}
      data-attention={attention}
      title={attentionLabel[attention]}
      aria-label={attentionLabel[attention]}
    />
  )
}

export function ProductTabList({
  tabs,
  activeKey,
  onChange,
  variant = 'folder',
  accent = 'product',
  className,
  trailing,
}: ProductTabListProps) {
  if (variant === 'pill') {
    return (
      <div role="tablist" className={cn('flex flex-wrap items-center gap-1', className)}>
        {tabs.map((tab) => {
          const isActive = activeKey === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors',
                isActive
                  ? activePill[accent]
                  : 'border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
              )}
            >
              {tab.icon}
              {tab.label}
              <TabAttentionDot attention={tab.attention} />
              {typeof tab.count === 'number' ? (
                <span
                  className={cn(
                    'rounded px-1.5 py-0.5 text-[10px]',
                    isActive ? activeCountBadge[accent] : 'bg-slate-800 text-slate-400'
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </button>
          )
        })}
        {trailing}
      </div>
    )
  }

  return (
    <div
      role="tablist"
      className={cn(
        'mb-3 flex flex-shrink-0 items-center overflow-x-auto border-b border-slate-700/60',
        className
      )}
    >
      <div className="flex flex-shrink-0 items-center">
        {tabs.map((tab) => {
          const isActive = activeKey === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(tab.key)}
              className={cn(
                'relative mr-0.5 flex-shrink-0 rounded-t-lg px-3 py-1.5 text-xs font-medium transition-all',
                isActive
                  ? '-mb-px border-x border-t border-slate-700/70 bg-slate-800/90 text-white'
                  : 'border-transparent bg-slate-900/50 text-slate-400 hover:bg-slate-800/60 hover:text-slate-200'
              )}
            >
              <div className="flex items-center gap-1.5">
                {tab.icon
                  ? React.cloneElement(tab.icon as React.ReactElement<{ className?: string }>, {
                      className: cn('w-3.5 h-3.5', isActive && activeFolderIcon[accent]),
                    })
                  : null}
                <span>{tab.label}</span>
                <TabAttentionDot attention={tab.attention} />
                {typeof tab.count === 'number' ? (
                  <span
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px]',
                      isActive ? activeCountBadge[accent] : 'bg-slate-800 text-slate-400'
                    )}
                  >
                    {tab.count}
                  </span>
                ) : null}
              </div>
            </button>
          )
        })}
      </div>
      {trailing ? <div className="ml-auto flex-shrink-0">{trailing}</div> : null}
    </div>
  )
}
