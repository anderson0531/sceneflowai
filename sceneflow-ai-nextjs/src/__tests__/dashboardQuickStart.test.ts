import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  STUDIO_INTENT_STORAGE_KEY,
  resolveQuickStartActionIds,
} from '@/app/dashboard/components/DashboardQuickStart'
import { LANDING_TRANSLATE_LANGUAGES } from '@/config/landingTranslateLanguages'

describe('DashboardQuickStart — Focused Launchpad & Intent Personalization', () => {
  it('removes BYOK API key setup from Home Quick Start while keeping it in BudgetHealthWidget', () => {
    const quickStart = readFileSync(
      join(process.cwd(), 'src/app/dashboard/components/DashboardQuickStart.tsx'),
      'utf8'
    )
    expect(quickStart).not.toContain('byok-keys')
    expect(quickStart).not.toContain('/dashboard/settings/byok')
    expect(quickStart).toContain(STUDIO_INTENT_STORAGE_KEY)
    expect(quickStart).toContain('data-testid="quickstart-mode-creator"')
    expect(quickStart).toContain('data-testid="quickstart-mode-studio"')

    const budgetWidget = readFileSync(
      join(process.cwd(), 'src/app/dashboard/components/BudgetHealthWidget.tsx'),
      'utf8'
    )
    expect(budgetWidget).toContain('/dashboard/settings/byok')
  })

  it('returns 4 focused Creator cards or 4 White-Label Studio cards based on intent', () => {
    expect(resolveQuickStartActionIds('creator')).toEqual([
      'new-project',
      'import-script',
      'series-room',
      'studio-academy',
    ])
    expect(resolveQuickStartActionIds('studio')).toEqual([
      'producer-service',
      'client-projects',
      'new-project',
      'studio-academy',
    ])
  })

  it('ships localized Quick Start intent keys across all 14 app locales', () => {
    for (const lang of LANDING_TRANSLATE_LANGUAGES) {
      const json = JSON.parse(
        readFileSync(
          join(process.cwd(), 'messages', 'app', lang.code, 'dashboard.json'),
          'utf8'
        )
      ) as { quickStart?: Record<string, string> }
      expect(json.quickStart?.creatorMode, `${lang.code} creatorMode`).toBeTruthy()
      expect(json.quickStart?.studioMode, `${lang.code} studioMode`).toBeTruthy()
      expect(json.quickStart?.clientProjectsTitle, `${lang.code} clientProjectsTitle`).toBeTruthy()
      expect(json.quickStart?.clientProjectsDesc, `${lang.code} clientProjectsDesc`).toBeTruthy()
      expect(
        json.quickStart?.newClientBlueprintTitle,
        `${lang.code} newClientBlueprintTitle`
      ).toBeTruthy()
    }
  })
})
