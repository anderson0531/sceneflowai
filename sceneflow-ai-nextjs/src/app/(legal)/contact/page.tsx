import type { Metadata } from 'next'
import Link from 'next/link'
import { Shield, HelpCircle, CreditCard, Scale, GraduationCap, ArrowRight } from 'lucide-react'
import {
  LEGAL_ABUSE_EMAIL,
  LEGAL_ADDRESS,
  LEGAL_COMPANY_NAME,
  LEGAL_LEGAL_EMAIL,
  LEGAL_SUPPORT_EMAIL,
  LEGAL_TRUST_EMAIL,
} from '@/config/legal/legalCopy'
import { buildLegalMetadata, getLegalPageById } from '@/config/legal/legalPages'

export const metadata: Metadata = buildLegalMetadata(getLegalPageById('contact'))

const contactChannels = [
    {
      id: 'support',
      icon: HelpCircle,
      title: 'Support and General Inquiries',
      email: LEGAL_SUPPORT_EMAIL,
      description: 'Help with using SceneFlow Studio, technical issues, feature questions, privacy requests, and billing.',
      responseTime: 'Within 24 hours',
      color: 'purple'
    },
    {
      id: 'trust',
      icon: Shield,
      title: 'Trust & Safety',
      email: LEGAL_TRUST_EMAIL,
      description: 'Report misuse of our platform, content violations, voice verification issues, or safety concerns.',
      responseTime: 'Within 24 hours',
      color: 'red'
    },
    {
      id: 'abuse',
      icon: Scale,
      title: 'Abuse Reports and Appeals',
      email: LEGAL_ABUSE_EMAIL,
      description: 'Report abuse, submit suspension appeals, or escalate enforcement decisions.',
      responseTime: 'Within 24 hours',
      color: 'amber'
    },
    {
      id: 'legal',
      icon: CreditCard,
      title: 'Legal Inquiries',
      email: LEGAL_LEGAL_EMAIL,
      description: 'Law enforcement requests, legal notices, and other formal legal correspondence.',
      responseTime: 'Within 2 business days',
      color: 'blue'
    }
]

function getColorClasses(color: string) {
    const colors: Record<string, { bg: string; border: string; icon: string; text: string }> = {
      purple: { bg: 'bg-purple-500/20', border: 'border-purple-500/30', icon: 'text-purple-400', text: 'text-purple-300' },
      emerald: { bg: 'bg-emerald-500/20', border: 'border-emerald-500/30', icon: 'text-emerald-400', text: 'text-emerald-300' },
      red: { bg: 'bg-red-500/20', border: 'border-red-500/30', icon: 'text-red-400', text: 'text-red-300' },
      amber: { bg: 'bg-amber-500/20', border: 'border-amber-500/30', icon: 'text-amber-400', text: 'text-amber-300' },
      cyan: { bg: 'bg-cyan-500/20', border: 'border-cyan-500/30', icon: 'text-cyan-400', text: 'text-cyan-300' },
      blue: { bg: 'bg-blue-500/20', border: 'border-blue-500/30', icon: 'text-blue-400', text: 'text-blue-300' }
    }
  return colors[color] || colors.purple
}

export default function ContactPage() {
  return (
    <>
        <h1 className="text-4xl font-bold text-white mb-2">Contact Us</h1>
        <p className="text-gray-400 mb-8">We&apos;re here to help. Choose the right channel for your inquiry.</p>
        
        <div className="space-y-8">
          {/* Self-Service Studio Academy Banner */}
          <section className="rounded-xl border border-cyan-500/35 bg-gradient-to-r from-cyan-950/40 via-slate-900/80 to-purple-950/30 p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-lg bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center flex-shrink-0">
                  <GraduationCap className="w-6 h-6 text-cyan-400" />
                </div>
                <div>
                  <h2 className="text-lg font-semibold text-white">
                    Looking for Instant Answers or Studio Walkthroughs?
                  </h2>
                  <p className="text-sm text-gray-300 mt-1">
                    Ask the Intelligent Chat Assistant any platform or production question—from how-to guidance to production strategy—or browse 13 searchable guides, 6 interactive tutorials, Visual Screen Maps with 7-language room video tours, Creator &amp; White-Label VSP Playbooks, and the Unified Credit &amp; 360° Tour Calculator inside Studio Academy.
                  </p>
                </div>
              </div>
              <Link
                href="/dashboard/help"
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors shrink-0"
              >
                <span>Open Studio Academy</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </section>

          {/* Contact Cards */}
          <section className="grid gap-4 md:grid-cols-2">
            {contactChannels.map((channel) => {
              const Icon = channel.icon
              const colors = getColorClasses(channel.color)
              
              return (
                <div 
                  key={channel.id}
                  className={`bg-gray-800/50 rounded-xl p-6 border ${colors.border} hover:border-opacity-60 transition-all duration-200`}
                >
                  <div className="flex items-start gap-4">
                    <div className={`w-12 h-12 ${colors.bg} rounded-lg flex items-center justify-center flex-shrink-0`}>
                      <Icon className={`w-6 h-6 ${colors.icon}`} />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-lg font-semibold text-white mb-1">{channel.title}</h3>
                      <a 
                        href={`mailto:${channel.email}`}
                        className={`${colors.text} hover:underline text-sm font-medium`}
                      >
                        {channel.email}
                      </a>
                      <p className="text-gray-400 text-sm mt-2">{channel.description}</p>
                      <p className="text-gray-500 text-xs mt-2">
                        Response time: {channel.responseTime}
                      </p>
                    </div>
                  </div>
                </div>
              )
            })}
          </section>

          {/* Company Information */}
          <section className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
            <h2 className="text-xl font-semibold text-white mb-4">Company Information</h2>
            <div className="space-y-3 text-gray-300">
              <p><strong className="text-gray-200">Company Name:</strong> {LEGAL_COMPANY_NAME}</p>
              <p><strong className="text-gray-200">Website:</strong> sceneflowai.studio</p>
              <p><strong className="text-gray-200">Service:</strong> AI-Powered Video Production Platform</p>
            </div>
          </section>

          <section className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
            <h2 className="text-xl font-semibold text-white mb-4">Mailing Address</h2>
            <address className="text-gray-300 not-italic leading-relaxed">
              {LEGAL_COMPANY_NAME}<br />
              {LEGAL_ADDRESS}<br />
            </address>
            <p className="text-gray-400 text-sm mt-4">
              Please note that we do not accept walk-in visitors. For the fastest response, please use email.
            </p>
          </section>

          {/* Before You Contact */}
          <section className="bg-gray-800/30 rounded-xl p-6 border border-gray-700">
            <h2 className="text-xl font-semibold text-white mb-4">Before You Contact Us</h2>
            <ul className="space-y-3 text-gray-300">
              <li className="flex items-start gap-2">
                <span className="text-purple-400 mt-1">•</span>
                <span>Review the platform walkthrough on our landing page for an overview of how SceneFlow works.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-purple-400 mt-1">•</span>
                <span>For billing questions, have your account email and transaction ID ready.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-purple-400 mt-1">•</span>
                <span>For technical issues, include your browser, operating system, and steps to reproduce the issue.</span>
              </li>
              <li className="flex items-start gap-2">
                <span className="text-purple-400 mt-1">•</span>
                <span>Review our <Link href="/refunds" className="text-purple-400 hover:underline">Refund Policy</Link> before requesting a refund.</span>
              </li>
            </ul>
          </section>

          {/* Response Commitment */}
          <section className="bg-gradient-to-r from-purple-500/10 to-cyan-500/10 rounded-xl p-6 border border-purple-500/20">
            <h2 className="text-xl font-semibold text-white mb-3">Our Commitment</h2>
            <p className="text-gray-300">
              We aim to respond to all inquiries within the timeframes listed above. For urgent safety or abuse reports, 
              we prioritize faster response times. Your satisfaction and trust are our top priorities.
            </p>
          </section>

          {/* Related Policies */}
          <section>
            <h2 className="text-xl font-semibold text-white mb-4">Related Policies</h2>
            <div className="flex flex-wrap gap-3">
              <Link href="/privacy" className="px-4 py-2 bg-gray-800 rounded-lg text-gray-300 hover:text-white hover:bg-gray-700 transition-colors text-sm">
                Privacy Policy
              </Link>
              <Link href="/terms" className="px-4 py-2 bg-gray-800 rounded-lg text-gray-300 hover:text-white hover:bg-gray-700 transition-colors text-sm">
                Terms of Service
              </Link>
              <Link href="/trust-safety" className="px-4 py-2 bg-gray-800 rounded-lg text-gray-300 hover:text-white hover:bg-gray-700 transition-colors text-sm">
                Trust & Safety
              </Link>
              <Link href="/refunds" className="px-4 py-2 bg-gray-800 rounded-lg text-gray-300 hover:text-white hover:bg-gray-700 transition-colors text-sm">
                Refund Policy
              </Link>
            </div>
          </section>
        </div>
    </>
  )
}
