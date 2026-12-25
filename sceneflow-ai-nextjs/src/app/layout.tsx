import type { Metadata, Viewport } from 'next'
import './globals.css'

import AuthSessionProvider from '@/components/providers/AuthSessionProvider'
import AppUpdatePrompt from '@/components/pwa/AppUpdatePrompt'
import InstallPrompt from '@/components/pwa/InstallPrompt'
import { ConditionalLayout } from '@/components/layout/ConditionalLayout'
import { GlobalHeader } from '@/components/layout/GlobalHeader'
import { ThemeProvider } from '@/components/providers/ThemeProvider'
import { Toaster } from 'sonner'
import AnimatedProcessingOverlay from '../components/AnimatedProcessingOverlay'
import { CreditsProvider } from '@/contexts/CreditsContext'
import { CreditsPaywallHost } from '@/components/credits/CreditsPaywallHost'
import { CookieConsent } from '@/components/ui/CookieConsent'
import { DocumentLocaleScript } from '@/components/i18n/DocumentLocaleScript'
import { ClientAppMessagesProvider } from '@/components/i18n/ClientAppMessagesProvider'
import { LocaleSwitchOverlay } from '@/components/i18n/LocaleSwitchOverlay'
import { GlobalErrorGuard } from '@/components/providers/GlobalErrorGuard'
import AudioPlayerProvider from '@/context/AudioPlayerProvider'
import { Analytics } from '@vercel/analytics/next'
import { SpeedInsights } from '@vercel/speed-insights/next'
import {
  LEGAL_COMPANY_NAME,
  LEGAL_EIN,
  LEGAL_SERVICE_NAME,
  LEGAL_SUPPORT_EMAIL,
  LEGAL_WEBSITE,
} from '@/config/legal/legalCopy'
import { LEGAL_HUB_PAGE, LEGAL_PAGES } from '@/config/legal/legalPages'
import { HERO_VIDEO_BLOB_HOST, getLandingVideoCdnHost } from '@/config/landing/heroVideoLocales'
import {
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_PATH,
  DEFAULT_OG_IMAGE_WIDTH,
  resolveCanonicalSiteUrl,
} from '@/lib/seo/siteUrl'

const SITE_URL = resolveCanonicalSiteUrl()
const SITE_DESCRIPTION =
  'Direct feature-length AI films, multi-episode series, documentaries, and white-label client productions with locked character continuity, 8K 360° tours, and 70+ language dubbing.'

const structuredData = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'SceneFlow Studio',
  applicationCategory: 'MultimediaApplication',
  operatingSystem: 'Web',
  description: SITE_DESCRIPTION,
  url: 'https://sceneflowai.studio',
  image: `${SITE_URL}/brand/sf-logo-lockup.png`,
  author: {
    '@type': 'Organization',
    name: 'SceneFlow Studio',
  },
  offers: [
    {
      '@type': 'Offer',
      name: 'Explorer',
      price: '9.00',
      priceCurrency: 'USD',
      description: 'One-time purchase: 750 credits and 5 GB trial vault to test drive the studio',
    },
    {
      '@type': 'Offer',
      name: 'Creator Starter (PAYG)',
      price: '29.00',
      priceCurrency: 'USD',
      description: 'Pay-as-you-go credit pack: 2,000 credits (12-month shelf life) and 25 GB Active Continuity Vault storage with no monthly subscription',
    },
    {
      '@type': 'Offer',
      name: 'Creator Express',
      price: '29.00',
      priceCurrency: 'USD',
      description: 'Monthly creator membership: 1,000 starter credits/month, 1.40× wholesale compute, and 50 GB Continuity Vault for weekly 4K Express episodes',
    },
    {
      '@type': 'Offer',
      name: 'Creator Studio',
      price: '49.00',
      priceCurrency: 'USD',
      description: 'Monthly creator & filmmaker membership: 1,500 starter credits/month, 1.35× wholesale compute, 100 GB Vault, and full-motion hybrid production',
    },
    {
      '@type': 'Offer',
      name: 'Operator Pro — White-Label Business',
      price: '149.00',
      priceCurrency: 'USD',
      description: 'Flagship VSP monthly membership: 3,500 starter credits/month, 1.35× wholesale compute, 150 GB Client Vault, 25 white-label portals, and 0% revenue share',
    },
    {
      '@type': 'Offer',
      name: 'Agency Scale — Multi-PM Studio',
      price: '499.00',
      priceCurrency: 'USD',
      description: 'Scaled VSP monthly membership: 12,000 starter credits/month, 1.30× lowest agency compute, 750 GB Client Vault, custom domain, 10 PM seats, and 15% BYOK',
    },
  ],
}

const organizationStructuredData = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: LEGAL_COMPANY_NAME,
  legalName: LEGAL_COMPANY_NAME,
  taxID: LEGAL_EIN,
  brand: {
    '@type': 'Brand',
    name: LEGAL_SERVICE_NAME,
  },
  url: LEGAL_WEBSITE,
  email: LEGAL_SUPPORT_EMAIL,
  address: {
    '@type': 'PostalAddress',
    streetAddress: '2900 W Anderson Ln, Ste C200 #3134',
    addressLocality: 'Austin',
    addressRegion: 'TX',
    postalCode: '78757',
    addressCountry: 'US',
  },
  contactPoint: [
    {
      '@type': 'ContactPoint',
      contactType: 'customer support',
      email: LEGAL_SUPPORT_EMAIL,
      url: `${LEGAL_WEBSITE}/contact`,
    },
  ],
  hasPart: [
    ...LEGAL_PAGES.map((page) => ({
      '@type': 'WebPage',
      name: page.title,
      url: `${LEGAL_WEBSITE}${page.href}`,
    })),
    {
      '@type': 'WebPage',
      name: LEGAL_HUB_PAGE.title,
      url: `${LEGAL_WEBSITE}${LEGAL_HUB_PAGE.href}`,
    },
  ],
}

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'SceneFlow Studio - AI-Powered Video Creation',
    template: '%s | SceneFlow Studio',
  },
  description: SITE_DESCRIPTION,
  applicationName: 'SceneFlow Studio',
  manifest: '/manifest.json',
  formatDetection: {
    telephone: false,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'SceneFlow Studio',
  },
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/brand/sf-badge.png', sizes: '88x88', type: 'image/png' },
    ],
    apple: [
      { url: '/apple-touch-icon.png' },
      { url: '/icons/icon-152x152.png', sizes: '152x152' },
      { url: '/apple-touch-icon.png', sizes: '180x180' },
      { url: '/icons/icon-192x192.png', sizes: '192x192' },
    ],
    shortcut: '/favicon-32.png',
  },
  openGraph: {
    type: 'website',
    siteName: 'SceneFlow Studio',
    title: 'SceneFlow Studio — AI Film & White-Label Video Production OS',
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    images: [
      {
        url: DEFAULT_OG_IMAGE_PATH,
        width: DEFAULT_OG_IMAGE_WIDTH,
        height: DEFAULT_OG_IMAGE_HEIGHT,
        alt: DEFAULT_OG_IMAGE_ALT,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'SceneFlow Studio — AI Film & White-Label Video Production OS',
    description: SITE_DESCRIPTION,
    creator: '@sceneflowai',
    images: [DEFAULT_OG_IMAGE_PATH],
  },
  other: {
    'mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-capable': 'yes',
    'apple-mobile-web-app-status-bar-style': 'default',
    'apple-mobile-web-app-title': 'SceneFlow Studio',
    'msapplication-TileColor': '#050A18',
    'msapplication-tap-highlight': 'no',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#050A18',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" dir="ltr" suppressHydrationWarning>
      <head>
        <DocumentLocaleScript />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@100..900&family=Lora:wght@400;600&family=Montserrat:wght@400;600;700&family=Roboto+Mono:wght@400;700&display=swap"
          rel="stylesheet"
        />
        <link rel="preconnect" href={HERO_VIDEO_BLOB_HOST} crossOrigin="anonymous" />
        {getLandingVideoCdnHost() ? (
          <link rel="preconnect" href={getLandingVideoCdnHost()} crossOrigin="anonymous" />
        ) : null}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationStructuredData) }}
        />
      </head>
      <body
        suppressHydrationWarning
      >
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:z-[200] focus:top-4 focus:left-4 focus:px-4 focus:py-2 focus:bg-slate-900 focus:text-white focus:rounded-lg focus:outline focus:outline-2 focus:outline-cyan-500 focus:shadow-lg"
        >
          Skip to main content
        </a>
        <ThemeProvider>
          <AuthSessionProvider>
            <AudioPlayerProvider>
              <CreditsProvider>
                <CreditsPaywallHost />
                {/* Root-level chrome (header, translate control) needs the
                    client-side catalog because the root layout cannot resolve
                    the locale on the server without making every static page
                    dynamic. Route groups nest their own server-resolved
                    provider inside, which replaces this one for their subtree. */}
                <ClientAppMessagesProvider>
                  <GlobalHeader />
                  <ConditionalLayout>{children}</ConditionalLayout>
                </ClientAppMessagesProvider>
                {/* Outside the catalog provider on purpose: it renders while the
                    old catalog is still loaded, and labels itself with the
                    target language's endonym instead. */}
                <LocaleSwitchOverlay />
                <InstallPrompt />
                <AppUpdatePrompt />
                <Toaster
                  position="top-right"
                  richColors
                  theme="dark"
                  closeButton
                  toastOptions={{
                    style: {
                      background: '#1f2937',
                      color: '#f3f4f6',
                      border: '1px solid #374151',
                      opacity: 1,
                    },
                    className:
                      'bg-gray-800 text-gray-100 border-gray-700 shadow-lg !opacity-100 whitespace-pre-wrap',
                  }}
                />
                <AnimatedProcessingOverlay />
                <CookieConsent />
                <GlobalErrorGuard />
              </CreditsProvider>
            </AudioPlayerProvider>
          </AuthSessionProvider>
        </ThemeProvider>
        <Analytics />
        <SpeedInsights />
      </body>
    </html>
  )
}
