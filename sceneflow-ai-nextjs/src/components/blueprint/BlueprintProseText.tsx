'use client'

import React from 'react'
import { cn } from '@/lib/utils'
import {
  parseBlueprintProse,
  parseInlineProseRuns,
} from '@/lib/blueprint/formatBlueprintProse'

type Props = {
  text?: string | null
  size?: 'default' | 'compact' | 'lead'
  className?: string
  paragraphClassName?: string
}

function renderInline(text: string) {
  const runs = parseInlineProseRuns(text)
  return runs.map((run, idx) => {
    if (run.type === 'strong') {
      return (
        <strong key={idx} className="font-semibold text-white">
          {run.text}
        </strong>
      )
    }
    if (run.type === 'em') {
      return (
        <em key={idx} className="italic text-slate-100">
          {run.text}
        </em>
      )
    }
    return <React.Fragment key={idx}>{run.text}</React.Fragment>
  })
}

export function BlueprintProseText({
  text,
  size = 'default',
  className,
  paragraphClassName,
}: Props) {
  const blocks = parseBlueprintProse(text)
  if (blocks.length === 0) return null

  const spacingClass = size === 'compact' ? 'space-y-2' : 'space-y-3'
  const textClass =
    size === 'lead'
      ? 'text-[15px] sm:text-base leading-[1.7] text-slate-100'
      : size === 'compact'
        ? 'text-[13.5px] sm:text-sm leading-[1.65] text-slate-200'
        : 'text-[15px] sm:text-base leading-[1.7] text-slate-200'

  return (
    <div
      className={cn(
        spacingClass,
        textClass,
        'break-words [overflow-wrap:anywhere]',
        className
      )}
    >
      {blocks.map((block, idx) => {
        if (block.type === 'heading') {
          return (
            <h4
              key={idx}
              className="text-xs font-semibold uppercase tracking-wider text-slate-300 pt-1 first:pt-0"
            >
              {block.text}
            </h4>
          )
        }

        if (block.type === 'bullet-list') {
          return (
            <ul
              key={idx}
              className="list-disc pl-5 space-y-1.5 marker:text-slate-500"
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className={cn('pl-0.5', paragraphClassName)}>
                  {renderInline(item)}
                </li>
              ))}
            </ul>
          )
        }

        if (block.type === 'ordered-list') {
          return (
            <ol
              key={idx}
              className="list-decimal pl-5 space-y-1.5 marker:text-slate-400 marker:font-medium"
            >
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className={cn('pl-0.5', paragraphClassName)}>
                  {renderInline(item)}
                </li>
              ))}
            </ol>
          )
        }

        return (
          <p key={idx} className={paragraphClassName}>
            {renderInline(block.text)}
          </p>
        )
      })}
    </div>
  )
}
