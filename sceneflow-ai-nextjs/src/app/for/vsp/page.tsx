import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { loadLandingPageMessages } from '@/lib/i18n/loadLandingPageMessages'
import { VspSolutionPage } from '@/components/marketing/VspSolutionPage'

export const metadata: Metadata = {
  title: 'White-Label Video Service Providers (VSPs) — SceneFlow Studio',
  description:
    'Launch a high-margin white-label AI video production business serving one-project clients ($149–$1,499+) with 0% SceneFlow rev share, wholesale compute (1.30×–1.35×), concurrent Production Agents, and Flow Director QA.',
  alternates: { canonical: '/for/vsp' },
}

export default async function ForVspPage() {
  const { locale, messages, dir } = await loadLandingPageMessages()
  return (
    <NextIntlClientProvider locale={locale} messages={messages}>
      <div lang={locale} dir={dir} className={dir === 'rtl' ? 'rtl' : undefined}>
        <VspSolutionPage />
      </div>
    </NextIntlClientProvider>
  )
}
