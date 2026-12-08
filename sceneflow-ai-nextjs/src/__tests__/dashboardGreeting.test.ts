import { describe, expect, it, vi } from 'vitest'

vi.mock('next-auth/react', () => ({ useSession: () => ({ data: null }) }))
vi.mock('next-intl', () => ({ useTranslations: () => (k: string) => k }))
vi.mock('framer-motion', () => ({
  motion: new Proxy({}, { get: () => () => null }),
}))

import { resolveGreetingDisplayName } from '@/app/dashboard/components/CueCommandBar'

describe('resolveGreetingDisplayName', () => {
  it('prefers live DB firstName over stale session handle/username', () => {
    expect(
      resolveGreetingDisplayName({
        firstName: 'Brian',
        sessionUser: {
          id: 'fd7a2e06-f15b-4734-a9b5-4de1419aac4d',
          name: 'anderson0531',
          email: 'anderson0531@gmail.com',
          username: 'anderson0531',
          first_name: null,
        },
        fallbackName: 'Creator',
      })
    ).toBe('Brian')
  })

  it('prefers sessionUser.first_name when live firstName is not yet loaded', () => {
    expect(
      resolveGreetingDisplayName({
        firstName: null,
        sessionUser: {
          name: 'anderson0531',
          email: 'anderson0531@gmail.com',
          first_name: 'Brian',
        },
        fallbackName: 'Creator',
      })
    ).toBe('Brian')
  })

  it('uses first word of human display name when first_name is absent', () => {
    expect(
      resolveGreetingDisplayName({
        firstName: null,
        sessionUser: {
          name: 'Brian Anderson',
          email: 'anderson0531@gmail.com',
        },
        fallbackName: 'Creator',
      })
    ).toBe('Brian')
  })

  it('falls back to fallbackName instead of displaying email prefix, username, or user id', () => {
    expect(
      resolveGreetingDisplayName({
        firstName: null,
        sessionUser: {
          id: 'user-123',
          name: 'anderson0531',
          email: 'anderson0531@gmail.com',
          username: 'anderson0531',
        },
        fallbackName: 'Creator',
      })
    ).toBe('Creator')

    expect(
      resolveGreetingDisplayName({
        firstName: null,
        sessionUser: {
          id: 'user-123',
          name: 'anderson0531@gmail.com',
          email: 'anderson0531@gmail.com',
        },
        fallbackName: 'Creator',
      })
    ).toBe('Creator')
  })
})
