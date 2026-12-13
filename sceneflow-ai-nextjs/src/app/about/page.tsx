import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowLeft, Building2, Cloud, ExternalLink, Mail, ShieldCheck } from 'lucide-react'
import { FounderSection } from '@/app/components/FounderSection'
import { SceneFlowStudioBrand } from '@/components/layout/SceneFlowStudioBrand'
import {
  NVIDIA_INCEPTION_TRADEMARK_NOTICE,
  NvidiaInceptionBadge,
} from '@/components/landing/NvidiaInceptionBadge'
import {
  LEGAL_ADDRESS,
  LEGAL_COMPANY_NAME,
  LEGAL_EIN,
  LEGAL_FORMATION_DATE,
  LEGAL_SERVICE_NAME,
  LEGAL_STATE_OF_FORMATION,
  LEGAL_SUPPORT_EMAIL,
  LEGAL_WEBSITE,
} from '@/config/legal/legalCopy'
import { getDefaultOgImage } from '@/lib/seo/siteUrl'

export const metadata: Metadata = {
  title: 'About & Founding Team',
  description:
    'Meet the founding team and leadership behind SceneFlow LLC and SceneFlow Studio — an AI film & series production platform built natively on Google Cloud.',
  alternates: {
    canonical: `${LEGAL_WEBSITE}/about`,
  },
  openGraph: {
    title: 'About & Founding Team | SceneFlow Studio',
    description:
      'Founded by Brian Anderson (Founder & CEO, SceneFlow LLC). Built natively on Google Cloud and Vertex AI.',
    url: `${LEGAL_WEBSITE}/about`,
    siteName: LEGAL_SERVICE_NAME,
    type: 'website',
    images: [getDefaultOgImage(LEGAL_WEBSITE)],
  },
}

export default function AboutPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-white">
      <header className="border-b border-gray-800 bg-gray-950/90 sticky top-0 z-30 backdrop-blur">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <SceneFlowStudioBrand href="/" variant="landing" nameClassName="text-white" />
          <nav className="flex items-center gap-4 sm:gap-6 text-sm">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-gray-300 hover:text-white transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to Home
            </Link>
            <Link
              href="/contact"
              className="text-gray-400 hover:text-white transition-colors hidden sm:inline"
            >
              Contact
            </Link>
            <Link
              href="/legal"
              className="text-gray-400 hover:text-white transition-colors hidden sm:inline"
            >
              Legal
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <FounderSection />

        <section className="py-12 sm:py-16 bg-slate-900/60 border-t border-white/10">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="bg-slate-900/90 border border-white/10 rounded-2xl p-6 sm:p-8 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-white/10 pb-6">
                <div>
                  <h2 className="text-2xl font-bold text-white">Company &amp; Platform Overview</h2>
                  <p className="text-gray-400 text-sm mt-1">
                    {LEGAL_COMPANY_NAME} operates {LEGAL_SERVICE_NAME} at{' '}
                    <a
                      href={LEGAL_WEBSITE}
                      className="text-cyan-400 hover:text-cyan-300 underline underline-offset-2"
                    >
                      sceneflowai.studio
                    </a>
                  </p>
                </div>
                <NvidiaInceptionBadge variant="footer" />
              </div>

              <div className="grid sm:grid-cols-2 gap-6 text-sm">
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-cyan-400 font-semibold">
                    <Building2 className="w-4 h-4" />
                    Corporate Details
                  </div>
                  <dl className="space-y-1.5 text-gray-300">
                    <div>
                      <dt className="inline text-gray-500">Legal Entity: </dt>
                      <dd className="inline font-medium text-white">{LEGAL_COMPANY_NAME}</dd>
                    </div>
                    <div>
                      <dt className="inline text-gray-500">Structure: </dt>
                      <dd className="inline">
                        {LEGAL_STATE_OF_FORMATION} LLC (Formed {LEGAL_FORMATION_DATE})
                      </dd>
                    </div>
                    <div>
                      <dt className="inline text-gray-500">EIN: </dt>
                      <dd className="inline">{LEGAL_EIN}</dd>
                    </div>
                    <div>
                      <dt className="inline text-gray-500">Leadership: </dt>
                      <dd className="inline">Brian Anderson, Founder &amp; CEO (Solo Founder)</dd>
                    </div>
                    <div>
                      <dt className="inline text-gray-500">Address: </dt>
                      <dd className="inline">{LEGAL_ADDRESS}</dd>
                    </div>
                  </dl>
                </div>

                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-purple-400 font-semibold">
                    <Cloud className="w-4 h-4" />
                    Cloud Architecture &amp; Verification
                  </div>
                  <p className="text-gray-300 leading-relaxed">
                    {LEGAL_SERVICE_NAME} is engineered natively on Google Cloud and Vertex AI—combining
                    Gemini, Imagen, Veo, Cloud Translation, Cloud Text-to-Speech, Cloud Run, and Cloud SQL
                    to deliver end-to-end 4K pre-vis, multi-language localization, and full-motion studio
                    production.
                  </p>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <a
                      href="https://www.linkedin.com/in/brianeanderson1"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-cyan-400 hover:text-cyan-300 font-medium"
                    >
                      Founder LinkedIn
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <a
                      href={`mailto:${LEGAL_SUPPORT_EMAIL}`}
                      className="inline-flex items-center gap-1.5 text-purple-300 hover:text-purple-200 font-medium"
                    >
                      <Mail className="w-3.5 h-3.5" />
                      {LEGAL_SUPPORT_EMAIL}
                    </a>
                  </div>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-gray-500">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-400 flex-shrink-0" />
                  <span>{NVIDIA_INCEPTION_TRADEMARK_NOTICE}</span>
                </div>
                <div className="flex flex-wrap gap-4">
                  <Link href="/contact" className="text-gray-400 hover:text-white">
                    Contact
                  </Link>
                  <Link href="/privacy" className="text-gray-400 hover:text-white">
                    Privacy
                  </Link>
                  <Link href="/terms" className="text-gray-400 hover:text-white">
                    Terms
                  </Link>
                  <Link href="/trust-safety" className="text-gray-400 hover:text-white">
                    Trust &amp; Safety
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  )
}
