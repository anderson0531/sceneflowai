import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { loadLandingPageMessages } from '@/lib/i18n/loadLandingPageMessages'
import { SocialCreatorsSolutionPage } from '@/components/marketing/SocialCreatorsSolutionPage'

export const metadata: Metadata = {
  title: 'Social Media & YouTube Creators — 4K, Hybrid & Full-Motion Turnaround Engine | SceneFlow Studio',
  description:
    'Balance production cost and audience resonance on one timeline: combine real studio A-roll ($0 compute), stylized Express 4K editorial art, and selective Full Motion (~$61–$102 per 1-hour hybrid episode in 2–6 hours) with Audience Resonance QA and 70+ language dubbing.',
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
