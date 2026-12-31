'use client';

import { motion } from 'framer-motion';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import {
  ArrowRight,
  Award,
  Building2,
  Cloud,
  GraduationCap,
  Linkedin,
  Mail,
  Play,
  Youtube,
  Zap,
} from 'lucide-react';
import { FOUNDER_PODCAST_META } from '@/config/landing/founderAvatarPodcast';
import { FOUNDER_AVATAR_PODCAST_MANIFEST } from '@/config/landing/founderAvatarPodcastManifest';

export function FounderSection() {
  const t = useTranslations('founderSection');
  const tr = (key: string, fallback: string) => (t.has(key) ? t(key) : fallback);

  const highlights = [
    {
      icon: Cloud,
      title: tr('highlights.0.title', '6 Years at AWS'),
      description: tr(
        'highlights.0.description',
        'Services Business Development Leader & Practice Manager'
      ),
    },
    {
      icon: Building2,
      title: tr('highlights.1.title', 'Enterprise Scale'),
      description: tr(
        'highlights.1.description',
        'Led national consulting practices for State & Local Government'
      ),
    },
    {
      icon: Award,
      title: tr('highlights.2.title', 'Award-Winning'),
      description: tr(
        'highlights.2.description',
        '2010 Community Broadband Wireless Network of the Year'
      ),
    },
    {
      icon: GraduationCap,
      title: tr('highlights.3.title', 'Advanced Education'),
      description: tr(
        'highlights.3.description',
        'MS Organizational Dynamics (Penn) • BS IT (Drexel)'
      ),
    },
  ];

  return (
    <section id="team" className="py-16 sm:py-20 lg:py-24 bg-gradient-to-b from-slate-950 to-slate-900">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6 }}
          className="text-center mb-12"
        >
          <div className="inline-flex items-center px-4 py-2 bg-purple-500/10 border border-purple-500/20 rounded-full mb-4">
            <Zap className="w-4 h-4 text-purple-400 mr-2" />
            <span className="text-purple-300 text-sm font-medium">
              {tr('badge', 'Leadership')}
            </span>
          </div>
          <h2 className="text-3xl sm:text-4xl font-bold text-white mb-4">
            {tr('titleLead', 'Built by an')}{' '}
            <span className="bg-gradient-to-r from-cyan-400 to-purple-400 bg-clip-text text-transparent">
              {tr('titleAccent', 'Enterprise Cloud Veteran')}
            </span>
          </h2>
          <p className="text-gray-400 max-w-2xl mx-auto">
            {tr(
              'subtitle',
              '30+ years of technology leadership, now focused on putting a complete film & series studio in every creator’s hands'
            )}
          </p>
        </motion.div>

        {/* Founder Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.1 }}
          className="max-w-4xl mx-auto"
        >
          <div className="bg-gradient-to-br from-slate-800/60 to-slate-900/60 rounded-3xl p-6 sm:p-8 lg:p-10 border border-white/10 relative overflow-hidden">
            {/* Background Accent */}
            <div className="absolute top-0 right-0 w-64 h-64 bg-gradient-to-br from-cyan-500/10 to-purple-500/10 rounded-full blur-3xl" />

            <div className="relative">
              {/* Profile Header */}
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 mb-8">
                {/* Avatar */}
                <div className="relative">
                  <div className="w-28 h-28 sm:w-32 sm:h-32 bg-gradient-to-br from-cyan-500 to-purple-500 rounded-2xl flex items-center justify-center shadow-xl shadow-purple-500/20">
                    <span className="text-4xl sm:text-5xl font-bold text-white">BA</span>
                  </div>
                  {/* AWS Badge */}
                  <div className="absolute -bottom-2 -right-2 w-10 h-10 bg-orange-500 rounded-lg flex items-center justify-center border-2 border-slate-900 shadow-lg">
                    <Cloud className="w-5 h-5 text-white" />
                  </div>
                </div>

                {/* Name & Title */}
                <div className="text-center sm:text-left">
                  <h3 className="text-2xl sm:text-3xl font-bold text-white mb-1">Brian Anderson</h3>
                  <p className="text-cyan-400 font-medium mb-2">
                    {tr('role', 'Founder & CEO')}
                  </p>
                  <p className="text-gray-400 text-sm">SceneFlow LLC</p>

                  {/* Social Links */}
                  <div className="flex justify-center sm:justify-start gap-3 mt-4">
                    <a
                      href="https://www.linkedin.com/in/brianeanderson1"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-10 h-10 bg-slate-700/50 hover:bg-blue-600/50 rounded-lg flex items-center justify-center text-gray-400 hover:text-white transition-all border border-slate-600/50 hover:border-blue-500/50"
                      aria-label="LinkedIn Profile"
                    >
                      <Linkedin className="w-5 h-5" />
                    </a>
                    <a
                      href="mailto:support@sceneflowai.studio"
                      className="w-10 h-10 bg-slate-700/50 hover:bg-cyan-600/50 rounded-lg flex items-center justify-center text-gray-400 hover:text-white transition-all border border-slate-600/50 hover:border-cyan-500/50"
                      aria-label="Email Contact"
                    >
                      <Mail className="w-5 h-5" />
                    </a>
                  </div>
                </div>
              </div>

              {/* Bio */}
              <div className="mb-8 space-y-4">
                <p className="text-gray-300 leading-relaxed">
                  {tr(
                    'bio1',
                    'Brian is a veteran technology leader with 30+ years of experience specializing in IT transformation and large-scale systems architecture. Most recently, he spent 6 years at Amazon Web Services (AWS) as a Services Business Development Leader and Practice Manager, where he led national consulting practices for State and Local Government, driving cloud adoption and digital transformation strategies for enterprise-level customers.'
                  )}
                </p>
                <p className="text-gray-300 leading-relaxed">
                  {tr(
                    'bio2',
                    'Prior to AWS, Brian served as a Principal Consultant for the City of Houston, where he designed and directed the implementation of the world’s largest municipal wireless broadband network—a project recognized as the 2010 Community Broadband Wireless Network of the Year.'
                  )}
                </p>
                <p className="text-gray-300 leading-relaxed">
                  {tr(
                    'bio3',
                    'He holds a Master of Science in Organizational Dynamics from the University of Pennsylvania and a BS in IT from Drexel University. With SceneFlow Studio, Brian is leveraging his deep expertise in cloud-native architecture and AI-powered productivity to deliver studio-grade film and series production at cloud scale.'
                  )}
                </p>
              </div>

              {/* Live Founder Avatar Podcast Proof Callout */}
              <div
                data-testid="founder-avatar-podcast-callout"
                className="mb-8 rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-950/35 via-slate-900/90 to-cyan-950/35 p-4 sm:p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-emerald-200">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" aria-hidden />
                      {tr('podcastProofBadge', 'Live Founder Avatar Proof · Episode 01')}
                    </span>
                    <h4 className="text-base font-bold text-white sm:text-lg">
                      {tr(
                        'podcastProofTitle',
                        'Watch Brian’s Digital Avatar Host the 15-Minute SceneFlow Podcast'
                      )}
                    </h4>
                    <p className="text-xs leading-relaxed text-slate-300 sm:text-sm">
                      {tr(
                        'podcastProofBody',
                        'See a consistent match of Brian’s likeness and voice across 90 modular 10-second cuts (native studio Avatar shots + Google Flow B-roll + cloned narration) alongside its 50-second YouTube Shorts promo.'
                      )}
                    </p>
                  </div>

                  <div className="flex flex-col gap-2 shrink-0">
                    <Link
                      href="/#host-avatar-continuity"
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2.5 text-xs font-bold text-slate-950 shadow-lg shadow-emerald-500/15 transition hover:brightness-110 whitespace-nowrap"
                    >
                      <Play className="h-3.5 w-3.5 fill-current shrink-0" aria-hidden />
                      <span>{tr('podcastProofCta', 'Watch 15-Min Episode & 50s Short')}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 rtl:rotate-180" aria-hidden />
                    </Link>
                    <a
                      href={
                        FOUNDER_AVATAR_PODCAST_MANIFEST.youtube.episodeUrl ||
                        FOUNDER_PODCAST_META.youtubeChannelUrl
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-2 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/20 hover:text-white whitespace-nowrap"
                    >
                      <Youtube className="h-3.5 w-3.5 text-rose-400 shrink-0" aria-hidden />
                      <span>{tr('podcastYoutubeCta', 'SceneFlow YouTube Channel')}</span>
                    </a>
                  </div>
                </div>
              </div>

              {/* Highlights Grid */}
              <div className="grid sm:grid-cols-2 gap-4">
                {highlights.map((item, index) => (
                  <motion.div
                    key={index}
                    initial={{ opacity: 0, y: 10 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.4, delay: 0.2 + index * 0.1 }}
                    className="flex items-start gap-3 p-4 bg-slate-800/40 rounded-xl border border-slate-700/50"
                  >
                    <div className="w-10 h-10 bg-gradient-to-br from-cyan-500/20 to-purple-500/20 rounded-lg flex items-center justify-center flex-shrink-0">
                      <item.icon className="w-5 h-5 text-cyan-400" />
                    </div>
                    <div>
                      <h4 className="text-white font-medium text-sm">{item.title}</h4>
                      <p className="text-slate-400 text-xs mt-0.5">{item.description}</p>
                    </div>
                  </motion.div>
                ))}
              </div>
            </div>
          </div>
        </motion.div>

        {/* Vision Statement */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.6, delay: 0.3 }}
          className="text-center mt-12 max-w-3xl mx-auto"
        >
          <blockquote className="text-xl sm:text-2xl text-gray-300 italic">
            {tr(
              'quote',
              '“SceneFlow Studio is the commercial showcase for Google’s generative AI video capabilities. Our success directly validates Veo 3.1, Imagen 3, and Gemini 3.1 Pro as production-ready creative tools.”'
            )}
          </blockquote>
          <p className="text-slate-400 mt-4">{tr('attribution', '— Brian Anderson, Founder')}</p>
        </motion.div>
      </div>
    </section>
  );
}
