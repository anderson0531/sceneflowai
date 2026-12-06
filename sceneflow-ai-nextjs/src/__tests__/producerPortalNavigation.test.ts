import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import {
  hasProducerTeamAccess,
  PRODUCER_TEAM_TIERS,
} from '@/lib/billing/subscriptionAccess'
import { getJitContextIdForPath } from '@/config/help/helpAcademyConfig'

const ROOT = process.cwd()

describe('Producer & Team plan entitlement gating', () => {
  it('grants access only to active Producer & Team tiers (pro, studio, enterprise) or verified admins', () => {
    expect(PRODUCER_TEAM_TIERS).toEqual(['pro', 'studio', 'enterprise'])

    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'active', tierName: 'pro' })
    ).toBe(true)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'active', tierName: 'studio' })
    ).toBe(true)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'active', tierName: 'enterprise' })
    ).toBe(true)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'trial', tierName: 'studio_pro' })
    ).toBe(true)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: null, tierName: null, isAdmin: true })
    ).toBe(true)
  })

  it('hides Producer & Team for solo creator tiers and inactive subscriptions', () => {
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'active', tierName: 'explorer' })
    ).toBe(false)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'active', tierName: 'hobbyist' })
    ).toBe(false)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'active', tierName: 'starter' })
    ).toBe(false)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'cancelled', tierName: 'pro' })
    ).toBe(false)
    expect(
      hasProducerTeamAccess({ subscriptionStatus: 'expired', tierName: 'studio' })
    ).toBe(false)
    expect(hasProducerTeamAccess({})).toBe(false)
  })
})

describe('Studio Workspace navigation structure', () => {
  it('removes Property Tours from GlobalSidebarUnified and adds plan-gated Producer & Team', () => {
    const sidebarSrc = readFileSync(
      join(ROOT, 'src/components/layout/GlobalSidebarUnified.tsx'),
      'utf8'
    )

    expect(sidebarSrc).not.toContain('href="/property-tours"')
    expect(sidebarSrc).not.toContain("'Property Tours'")
    expect(sidebarSrc).toContain('href="/dashboard/producer"')
    expect(sidebarSrc).toContain('hasProducerTeamAccess')
    expect(sidebarSrc).toContain('canAccessProducerTeam')
  })

  it('removes Producer & Team from Settings navigation', () => {
    const settingsSrc = readFileSync(
      join(ROOT, 'src/app/dashboard/settings/SettingsLayoutClient.tsx'),
      'utf8'
    )

    expect(settingsSrc).not.toContain("href: '/dashboard/settings/producer'")
    expect(settingsSrc).not.toContain("key: 'producer'")
  })

  it('maps both /dashboard/producer and legacy /dashboard/settings/producer to producer JIT help', () => {
    expect(getJitContextIdForPath('/dashboard/producer')).toBe('producer')
    expect(getJitContextIdForPath('/dashboard/settings/producer')).toBe('producer')
  })

  it('renders ProducerStudioWorkspace using Production Stage product shell & folder tabs', () => {
    const workspaceSrc = readFileSync(
      join(ROOT, 'src/components/producer/ProducerStudioWorkspace.tsx'),
      'utf8'
    )

    expect(workspaceSrc).toContain('ProductPageShell')
    expect(workspaceSrc).toContain('ProductPageHeader')
    expect(workspaceSrc).toContain('ProductTabList')
    expect(workspaceSrc).toContain('hasProducerTeamAccess')
  })
})
