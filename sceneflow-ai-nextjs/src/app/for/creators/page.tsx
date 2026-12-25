import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { loadLandingPageMessages } from '@/lib/i18n/loadLandingPageMessages'
import { SocialCreatorsSolutionPage } from '@/components/marketing/SocialCreatorsSolutionPage'

export const metadata: Metadata = {
  title: 'Social Media & YouTube Creators — Automated 4K Content Engine | SceneFlow Studio',
  description:
    'Automate sustainable YouTube, podcast, documentary, and cross-platform video delivery at ~$21 per 15-min Smart 4K episode (~$66 per 50-min doc) with locked cast continuity, Audience Resonance QA, and 70+ language dubbing.',
  alternates: { canonical: '/for/creators' },
}

export default async function ForCreatorsPage() {
  const { locale, messages, dir } = await loadLandingPageMessages()
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div lang={locale} dir={dir} className={dir === 'rtl' ? 'rtl' : undefined}>
        <SocialCreatorsSolutionPage />
      </div>
    </NextIntlClientProvider>
  )
}
