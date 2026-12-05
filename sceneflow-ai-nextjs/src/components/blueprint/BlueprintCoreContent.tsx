'use client'

import {
  formatBlueprintRuntime,
  getBlueprintCoreFields,
} from '@/lib/blueprint/formatBlueprintCore'
import { BlueprintFieldCard } from '@/components/blueprint/BlueprintFieldCard'
import { getBlueprintShareFieldCopy } from '@/lib/blueprint/blueprintShareFieldCopy'

type Props = {
  variant: Record<string, unknown>
  omitTitleInCore?: boolean
  omitLoglineInCore?: boolean
  locale?: string
}

export function BlueprintCoreContent({
  variant,
  omitTitleInCore,
  omitLoglineInCore,
  locale = 'en',
}: Props) {
  const labels = getBlueprintShareFieldCopy(locale)
  const fields = getBlueprintCoreFields(variant)
  const runtime = formatBlueprintRuntime(fields.formatLength)
  const showTitle = !omitTitleInCore && !!fields.title
  const showLogline = !omitLoglineInCore && !!fields.logline
  const hasAny =
    showTitle ||
    showLogline ||
    !!fields.genre ||
    !!runtime.display ||
    !!fields.targetAudience ||
    !!fields.authorWriter ||
    !!fields.date

  if (!hasAny) {
    return <p className="sf-review-body-muted">{labels.noCoreInfo}</p>
  }

  return (
    <div className="space-y-3">
      {showTitle ? (
        <BlueprintFieldCard
          sectionId="core"
          label={labels.title}
          value={fields.title}
          emphasis="prominent"
        />
      ) : null}
      {showLogline ? (
        <BlueprintFieldCard
          sectionId="core"
          label={labels.logline}
          value={fields.logline}
          valueClassName="italic text-gray-300"
        />
      ) : null}
      <BlueprintFieldCard sectionId="core" label={labels.genre} value={fields.genre} />
      <BlueprintFieldCard
        sectionId="core"
        label={labels.format}
        hideWhenEmpty={!runtime.display}
      >
        <span className="sf-review-body font-medium" title={runtime.raw || undefined}>
          {runtime.display}
        </span>
      </BlueprintFieldCard>
      <BlueprintFieldCard
        sectionId="core"
        label={labels.targetAudience}
        value={fields.targetAudience}
      />
      <BlueprintFieldCard sectionId="core" label={labels.writer} value={fields.authorWriter} />
      <BlueprintFieldCard sectionId="core" label={labels.date} value={fields.date} />
    </div>
  )
}
