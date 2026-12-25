import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { loadLandingPageMessages } from '@/lib/i18n/loadLandingPageMessages'
import { FilmmakersSolutionPage } from '@/components/marketing/FilmmakersSolutionPage'

export const metadata: Metadata = {
  title: 'Independent Filmmakers — Hybrid Live-Action + AI Production | SceneFlow Studio',
  description:
    'Bring Hollywood’s hybrid live-action + AI workflow to indie film. Cut location, action-unit, period-set, VFX, and reshoot costs by up to 75% by seamlessly combining SceneFlow AI scenes with filmed principal photography.',
  alternates: { canonical: '/for/filmmakers' },
}

export default async function ForFilmmakersPage() {
  const { locale, messages, dir } = await loadLandingPageMessages()
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div lang={locale} dir={dir} className={dir === 'rtl' ? 'rtl' : undefined}>
        <FilmmakersSolutionPage />
      </div>
    </NextIntlClientProvider>
  )
}
