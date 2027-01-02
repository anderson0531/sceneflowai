'use client'

import React, { useState } from 'react'
import {
  Copy,
  Check,
  Sparkles,
  Film,
  Users,
  Palette,
  Mic2,
  Video,
  Wand2,
  BookOpen,
  Layers,
  Clapperboard,
  MonitorPlay,
  Share2,
  Shield,
  Zap,
  Globe,
  Clock,
  DollarSign,
  ArrowRight,
  CheckCircle2,
  Compass,
} from 'lucide-react'
import { Button } from '@/components/ui/Button'
import Link from 'next/link'

const productDescription = `# SceneFlow Studio — Product & Architecture Overview

## Executive Summary

**SceneFlow Studio** is an automated AI film and white-label video production operating system built natively on Google Cloud and Vertex AI. Rather than generating disconnected 10-second clips, SceneFlow locks characters, locations, wardrobe, props, and 70+ language narration across feature-length films, multi-episode series, documentaries, automated video podcasts, and white-label client productions—from initial concept to 4K mastered delivery.

**Mission**: Put the continuity discipline, craft, and scale of a full production studio in the hands of every creator and video service studio.

**Two Automated Monetization Paths**:
1. **Social Media & Smart TV Monetization (With Automation)**: Cinematic Series & Full Movies, Documentary Series, and Automated Video Podcast Series built for YouTube Smart TV mid-roll RPM, 70+ language Multi-Language Audio (MLA), brand sponsorships, memberships, and FAST/Tubi catalog licensing.
2. **100% White-Label Client Studios (0% SceneFlow Revenue Share)**: Branded client intake portals, self-service 15-chapter Narrated Storyboard Players, and 80%–88% net margin delivery across Video Memoirs, Real Estate + 8K 360° Immersive Tours™, Corporate Training/SOPs, and Brand Films.

---

## Core Value Proposition

### The Problem
Traditional video production requires large crews and weeks of coordination, while fragmented AI clip generators break character continuity, burn compute on blind regenerations, and lack story structure, multi-track audio mastering, or client delivery workflows.

### The Solution
SceneFlow Studio unifies the entire production lifecycle in one cloud-native platform:
- **Concept to Shareable Storyboard in Under 30 Minutes**: Generates structured treatments, Audience Resonance™ story QA, and a playable 16:9 15-chapter Narrated Storyboard Player with background score before committing 4K motion spend.
- **Continuity Vault & Reference Libraries**: Locks character likenesses, wardrobes, locations, and props across 360+ shots and multi-episode seasons.
- **5-Stage Scene Production Pipeline**: Builds an expert cinema-grade baseline across 1. Prep (Direction & Continuity), 2. Sound (Dialogue & SFX, Narration, Music), 3. Visuals (Stills & Clips), 4. Review (FlowDirector), and 5. Deliver (Mixer & Streams), then lets directors refine any shot in plain language by voice or text.
- **Global Localization**: 14 interface languages and 70+ language neural voiceover & dubbing tracks without re-rendering video.
- **Optional SceneFlow Immersive Tour™ (Real Estate)**: Interactive 8K 360° WebGL room panoramas, pixel-locked mask staging, Before/After remodels, live events, and EN/ES/JA/TH agent sync grounded in listing photography.

---

## The Four Studio Rooms

### Room 1: Series Room (Multi-Episode & Shared Universe Canon)
- **Shared Reference Libraries**: Recurring characters, wardrobes, locations, props, and locked aesthetic tokens across up to 40 episodes per series.
- **Season Arc & Episode Blueprints**: Maintain narrative continuity and track episode progress from Blueprint through Screening Room.

### Room 2: Blueprint Room (Script, Storyboard & Audience Resonance™ QA)
- **AI Screenplay & Beat Sheets**: Structured acts, pacing, dialogue, and director notes generated via Google Gemini.
- **Audience Resonance™ QA**: Scores narrative hook, pacing, emotional arc, and viewer retention before full render spend.
- **Shared 15-Chapter Narrated Storyboard Player**: One protected read-only link for investor, family, or client signoff before upgrading to 4K motion.

### Room 3: Production Stage (5-Stage Scene Pipeline: Prep · Sound · Visuals · Review · Deliver)
- **Visual Grounding & Character Continuity**: Gemini 3 Image and Imagen 3 reference-locked keyframes, 4-wall room staging, and masked editing.
- **Full-Motion Video Synthesis**: Google Vertex AI Omni 1.2 Flash cinematic motion and native audio-video shots with frame-level segment control and pre-render credit previews.
- **Soundstage & Multi-Track Audio**: ElevenLabs neural voices, verified consent voice cloning, AI background score, contextual SFX, and 70+ language dubbing.

### Room 4: Screening Room & Mastering
- **Cloud-Scale 4K Mastering**: Cloud Run GPU pipeline with NVIDIA L4 NVENC encoding for fast 4K MP4/WebM masters and animatic exports.
- **Stakeholder Review & White-Label Delivery**: Shareable screening links, timestamped client feedback, custom-domain portals, and SceneFlow Immersive Tour™ embeds.

---

## Technical Architecture (Google Cloud Native)

### AI & Media Stack
- **Reasoning, Scripts & Story QA**: Google Vertex AI — Gemini 3.1 Pro & Gemini 2.5 Flash
- **Photorealistic Visuals, Continuity & 8K 360° Panoramas**: Google Vertex AI — Gemini 3 Image & Imagen 3
- **Cinematic Video Generation**: Google Vertex AI — Omni 1.2 Flash (with hybrid motion routing)
- **Localization & Translation**: Google Cloud Translation (Adaptive Translation LLM) across 14 UI locales and 70+ audio languages
- **Neural Audio & Voice**: ElevenLabs Neural Audio + Google Cloud Text-to-Speech
- **4K Video Mastering**: Google Cloud Run GPU (NVIDIA L4 · NVENC) + FFmpeg
- **Trust & Safety Stack**: Layered Google Vertex AI safety filters, consent-verified speaker validation for custom voices, forensic SHA-256 provenance metadata, and EXIF GPS stripping

### Platform Infrastructure
- **Application**: Next.js (App Router), React 19, TypeScript, Tailwind CSS
- **Database**: PostgreSQL with Sequelize ORM
- **Media Storage**: Google Cloud Storage & Vercel Blob CDN
- **Member Program**: NVIDIA Inception Member

---

## Two-Track Credit Pricing

| Tier | Track | Price | Included Credits | Storage & Highlights |
|------|-------|-------|------------------|----------------------|
| **Explorer** | Test Flight | $9 one-time | 750 cr ($0.0120/cr) | 5 GB trial vault · Full 4-Room test drive |
| **Creator Starter** | Track 1 · Creators | $29 PAYG | 2,000 cr (12 mo) | 25 GB Vault · 1 voice clone · No monthly bill |
| **Creator Studio** | Track 1 · Creators | $49/mo ($490/yr) | 4,500 cr/mo | 50 GB Vault · 2 voice clones · Episodic & Pre-Vis |
| **Operator Pro** | Track 2 · White-Label VSP | $149/mo ($1,490/yr) | 10,000 cr/mo | 150 GB Vault · 25 white-label portals · 3 seats · BYOK · 0% rev share |
| **Agency Scale** | Track 2 · White-Label VSP | $599/mo ($5,990/yr) | 45,000 cr/mo | 750 GB Vault · Unlimited portals · Custom domain · 10 PM seats |

*Subscriber bulk top-ups unlock at $0.0100/cr ($250 / 25,000 cr). Enterprise BYOK orchestration is available on Operator Pro and Agency Scale.*

---

*SceneFlow Studio — Direct Long-Form 4K Cinema With Locked Continuity.*

**Company**: SceneFlow LLC (Austin, TX)
**Website**: https://sceneflowai.studio
**Support**: support@sceneflowai.studio
`

const WORKFLOW_ROOMS = [
  {
    phase: 1,
    name: 'Series Room',
    icon: Users,
    cardClass: 'bg-gradient-to-r from-purple-900/20 to-gray-800/50 border-purple-700/30',
    badgeClass: 'bg-purple-500/20',
    desc: 'Shared reference libraries, character & location bibles, visual canon locks, and multi-episode arc management',
  },
  {
    phase: 2,
    name: 'Blueprint Room',
    icon: BookOpen,
    cardClass: 'bg-gradient-to-r from-cyan-900/20 to-gray-800/50 border-cyan-700/30',
    badgeClass: 'bg-cyan-500/20',
    desc: 'Gemini 3.1 Pro scripts, beat sheets, Audience Resonance™ QA, and shareable 15-chapter Narrated Storyboard Player in under 30 minutes',
  },
  {
    phase: 3,
    name: 'Production Stage (5-Stage Scene Pipeline)',
    icon: Clapperboard,
    cardClass: 'bg-gradient-to-r from-blue-900/20 to-gray-800/50 border-blue-700/30',
    badgeClass: 'bg-blue-500/20',
    desc: 'Gemini 3 Image & Imagen 3 reference-locked keyframes, Omni 1.2 Flash full-motion clips, neural voices, music, SFX, and plain-language direction',
  },
  {
    phase: 4,
    name: 'Screening Room & 4K Mastering',
    icon: MonitorPlay,
    cardClass: 'bg-gradient-to-r from-emerald-900/20 to-gray-800/50 border-emerald-700/30',
    badgeClass: 'bg-emerald-500/20',
    desc: 'Cloud Run NVIDIA L4 NVENC 4K mastering, 70+ language MLA audio tracks, stakeholder review, and 100% white-label client delivery',
  },
  {
    phase: 5,
    name: 'SceneFlow Immersive Tour™ (Real Estate Add-On)',
    icon: Compass,
    cardClass: 'bg-gradient-to-r from-amber-900/20 to-gray-800/50 border-amber-700/30',
    badgeClass: 'bg-amber-500/20',
    desc: 'Interactive 8K 360° WebGL room panoramas, pixel-locked masked remodels, live events, and EN/ES/JA/TH agent sync',
  },
] as const

const KEY_FEATURES = [
  {
    icon: Film,
    title: 'Gemini 3.1 Pro Blueprint & QA',
    desc: 'Complete screenplays, beat sheets, and Audience Resonance™ story QA before committing render credits.',
    badgeClass: 'bg-amber-500/20',
    iconClass: 'text-amber-400',
  },
  {
    icon: Palette,
    title: 'Gemini 3 Image & Continuity Vault',
    desc: 'Reference-locked characters, wardrobes, 4-wall staging, and seamless 8K 360° room panoramas.',
    badgeClass: 'bg-cyan-500/20',
    iconClass: 'text-cyan-400',
  },
  {
    icon: Video,
    title: 'Omni 1.2 Flash Full-Motion Cinema',
    desc: 'Frame-controlled cinematic video clips with native lip-sync, director overrides, and pre-render cost previews.',
    badgeClass: 'bg-blue-500/20',
    iconClass: 'text-blue-400',
  },
  {
    icon: Mic2,
    title: 'ElevenLabs & 70+ Language MLA',
    desc: 'Consent-verified voice cloning, multi-voice dialogue, score & SFX mixing, and 70+ language audio dubs.',
    badgeClass: 'bg-emerald-500/20',
    iconClass: 'text-emerald-400',
  },
  {
    icon: Users,
    title: 'Series Room Reference Libraries',
    desc: 'Multi-episode production with shared character, wardrobe, prop, and location canon across up to 40 episodes.',
    badgeClass: 'bg-purple-500/20',
    iconClass: 'text-purple-400',
  },
  {
    icon: Share2,
    title: 'White-Label Client Portals',
    desc: 'Custom-domain intake, self-service Blueprint signoff, Screening Room reviews, and 0% SceneFlow revenue share.',
    badgeClass: 'bg-pink-500/20',
    iconClass: 'text-pink-400',
  },
] as const

const PRICING_TIERS = [
  { name: 'Explorer', price: '$9', credits: '750 cr · one-time', best: 'Full 4-Room studio test drive' },
  { name: 'Creator Starter', price: '$29', credits: '2,000 cr · PAYG', best: 'Solo creators · 12-mo shelf life' },
  { name: 'Creator Studio', price: '$49/mo', credits: '4,500 cr/mo', best: 'Series, docs & automated podcasts' },
  { name: 'Operator Pro', price: '$149/mo', credits: '10,000 cr/mo', best: 'White-label VSP · 25 portals · BYOK', featured: true },
  { name: 'Agency Scale', price: '$599/mo', credits: '45,000 cr/mo', best: 'Custom domain · 10 PM seats · Unlimited portals' },
] as const

export default function ProductDescriptionPage() {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(productDescription)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (err) {
      console.error('Failed to copy:', err)
    }
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      {/* Header */}
      <div className="sticky top-0 z-20 bg-gray-900/95 backdrop-blur-sm border-b border-gray-800">
        <div className="max-w-5xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <Link href="/">
                <Button variant="ghost" size="sm" className="text-gray-400 hover:text-white">
                  ← Back to SceneFlow Studio
                </Button>
              </Link>
              <div className="h-6 w-px bg-gray-700" />
              <h1 className="text-lg sm:text-xl font-bold flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-cyan-400" />
                Product &amp; Architecture Overview
              </h1>
            </div>
            <Button
              onClick={handleCopy}
              className={
                copied
                  ? 'bg-emerald-600 hover:bg-emerald-700'
                  : 'bg-gradient-to-r from-cyan-500 to-teal-600 hover:from-cyan-600 hover:to-teal-700 text-slate-950 font-semibold'
              }
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 mr-2" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 mr-2" />
                  Copy Full Document
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {/* Hero Section */}
      <div className="relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-cyan-950/35 via-slate-900/30 to-gray-950" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-cyan-500/10 via-transparent to-transparent" />

        <div className="relative max-w-5xl mx-auto px-4 py-16 text-center">
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 text-sm font-medium mb-6">
            <Sparkles className="w-4 h-4" />
            Google Cloud &amp; Vertex AI Native Film Production OS
          </div>

          <h1 className="text-4xl sm:text-5xl lg:text-6xl font-bold mb-6">
            <span className="bg-gradient-to-r from-cyan-400 via-teal-300 to-purple-400 bg-clip-text text-transparent">
              SceneFlow Studio
            </span>
          </h1>

          <p className="text-lg sm:text-xl text-gray-300 max-w-3xl mx-auto mb-8">
            Direct continuity-locked 4K films, multi-episode series, documentaries, automated
            podcasts, and 100% white-label client productions—powered by Gemini 3.1 Pro, Gemini
            3 Image, Omni 1.2 Flash, and NVIDIA L4 NVENC mastering.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link href="/walkthrough">
              <Button
                size="lg"
                className="bg-gradient-to-r from-cyan-400 to-teal-500 hover:brightness-110 text-slate-950 font-semibold"
              >
                <Zap className="w-5 h-5 mr-2" />
                Explore Interactive Studio Atlas
              </Button>
            </Link>
            <Link href="/tour/flagship">
              <Button size="lg" variant="outline" className="border-cyan-500/40 text-cyan-200 hover:bg-cyan-500/10">
                <Compass className="w-5 h-5 mr-2" />
                Live True-Space 360° + Living Tour
              </Button>
            </Link>
            <Button
              size="lg"
              variant="outline"
              onClick={handleCopy}
              className="border-gray-600 hover:bg-gray-800"
            >
              <Copy className="w-5 h-5 mr-2" />
              Copy Overview
            </Button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-5xl mx-auto px-4 py-12">
        {/* Value Proposition */}
        <section className="mb-16">
          <h2 className="text-3xl font-bold mb-8 flex items-center gap-3">
            <div className="w-10 h-10 bg-cyan-500/20 rounded-lg flex items-center justify-center">
              <Wand2 className="w-5 h-5 text-cyan-400" />
            </div>
            Core Value Proposition
          </h2>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-gradient-to-br from-red-900/20 to-gray-800/50 rounded-xl p-6 border border-red-700/30">
              <h3 className="text-lg font-semibold text-red-400 mb-3">The Problem</h3>
              <p className="text-gray-300 leading-relaxed">
                Traditional film and client video production is slow and crew-heavy, while
                standalone AI clip tools lose character continuity across shots, waste compute on
                unguided regenerations, and offer no story QA, multi-language audio mastering, or
                white-label client workflows.
              </p>
            </div>
            <div className="bg-gradient-to-br from-emerald-900/20 to-gray-800/50 rounded-xl p-6 border border-emerald-700/30">
              <h3 className="text-lg font-semibold text-emerald-400 mb-3">The Solution</h3>
              <ul className="text-gray-300 space-y-2">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-1 flex-shrink-0" />
                  <span>Generate a playable 15-chapter Narrated Storyboard Player in under 30 minutes</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-1 flex-shrink-0" />
                  <span>Lock characters, wardrobes, and locations across 360+ shots via Continuity Vault</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-1 flex-shrink-0" />
                  <span>Produce 4K Omni 1.2 Flash cinema masters with 70+ language MLA dubbing and zero video re-render</span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 mt-1 flex-shrink-0" />
                  <span>Manage multi-episode series with shared reference libraries and white-label client portals</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Workflow */}
        <section className="mb-16">
          <h2 className="text-3xl font-bold mb-8 flex items-center gap-3">
            <div className="w-10 h-10 bg-cyan-500/20 rounded-lg flex items-center justify-center">
              <Layers className="w-5 h-5 text-cyan-400" />
            </div>
            Studio Architecture &amp; Rooms
          </h2>

          <div className="space-y-4">
            {WORKFLOW_ROOMS.map((item) => (
              <div
                key={item.phase}
                className={`${item.cardClass} rounded-xl p-5 border flex items-center gap-4`}
              >
                <div className={`w-12 h-12 ${item.badgeClass} rounded-xl flex items-center justify-center flex-shrink-0`}>
                  <span className="text-lg font-bold text-white">{item.phase}</span>
                </div>
                <div className="flex-1">
                  <h3 className="text-lg font-semibold text-white flex items-center gap-2">
                    <item.icon className="w-4 h-4 text-gray-300" />
                    {item.name}
                  </h3>
                  <p className="text-gray-300 text-sm mt-0.5">{item.desc}</p>
                </div>
                <ArrowRight className="w-5 h-5 text-gray-500 hidden sm:block" />
              </div>
            ))}
          </div>
        </section>

        {/* Key Features */}
        <section className="mb-16">
          <h2 className="text-3xl font-bold mb-8 flex items-center gap-3">
            <div className="w-10 h-10 bg-purple-500/20 rounded-lg flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-purple-400" />
            </div>
            Platform Capabilities
          </h2>

          <div className="grid md:grid-cols-3 gap-6">
            {KEY_FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="bg-gray-800/50 rounded-xl p-6 border border-gray-700/50 hover:border-gray-600 transition-colors"
              >
                <div className={`w-12 h-12 ${feature.badgeClass} rounded-xl flex items-center justify-center mb-4`}>
                  <feature.icon className={`w-6 h-6 ${feature.iconClass}`} />
                </div>
                <h3 className="text-lg font-semibold mb-2">{feature.title}</h3>
                <p className="text-gray-400 text-sm leading-relaxed">{feature.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section className="mb-16">
          <h2 className="text-3xl font-bold mb-8 flex items-center gap-3">
            <div className="w-10 h-10 bg-emerald-500/20 rounded-lg flex items-center justify-center">
              <DollarSign className="w-5 h-5 text-emerald-400" />
            </div>
            Two-Track Credit Pricing
          </h2>

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {PRICING_TIERS.map((tier) => (
              <div
                key={tier.name}
                className={`rounded-xl p-5 border ${
                  'featured' in tier && tier.featured
                    ? 'bg-gradient-to-br from-emerald-950/40 to-teal-900/20 border-emerald-500/50'
                    : 'bg-gray-800/50 border-gray-700/50'
                }`}
              >
                {'featured' in tier && tier.featured && (
                  <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 mb-2 inline-block">
                    Flagship VSP
                  </span>
                )}
                <h3 className="text-lg font-bold">{tier.name}</h3>
                <p className="text-2xl font-bold text-white mt-2">{tier.price}</p>
                <p className="text-cyan-300 text-xs font-mono mt-1">{tier.credits}</p>
                <p className="text-gray-400 text-xs mt-2 leading-snug">{tier.best}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Competitive Advantages */}
        <section className="mb-16">
          <h2 className="text-3xl font-bold mb-8 flex items-center gap-3">
            <div className="w-10 h-10 bg-blue-500/20 rounded-lg flex items-center justify-center">
              <Zap className="w-5 h-5 text-blue-400" />
            </div>
            Competitive Advantages
          </h2>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-gray-800/50 rounded-xl p-6 border border-gray-700/50">
              <h3 className="text-lg font-semibold mb-4 text-cyan-400">vs. Traditional Production</h3>
              <ul className="space-y-3 text-gray-200 text-sm">
                <li className="flex items-center gap-3">
                  <Clock className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span><strong>Under 30 minutes</strong> from concept to shareable 15-chapter narrated storyboard</span>
                </li>
                <li className="flex items-center gap-3">
                  <DollarSign className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span><strong>80%–88% net margins</strong> for white-label studios with 0% SceneFlow rev share</span>
                </li>
                <li className="flex items-center gap-3">
                  <Users className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span><strong>No camera crew or LiDAR rig</strong> required for 4K films or 8K 360° room tours</span>
                </li>
                <li className="flex items-center gap-3">
                  <Zap className="w-5 h-5 text-emerald-400 shrink-0" />
                  <span><strong>Plain-language direction</strong> across all 10 production stations</span>
                </li>
              </ul>
            </div>
            <div className="bg-gray-800/50 rounded-xl p-6 border border-gray-700/50">
              <h3 className="text-lg font-semibold mb-4 text-purple-400">vs. Point AI Clip Tools</h3>
              <ul className="space-y-3 text-gray-200 text-sm">
                <li className="flex items-center gap-3">
                  <Layers className="w-5 h-5 text-purple-400 shrink-0" />
                  <span><strong>End-to-end 4-Room Studio OS</strong> for long-form cinema and multi-episode series</span>
                </li>
                <li className="flex items-center gap-3">
                  <BookOpen className="w-5 h-5 text-purple-400 shrink-0" />
                  <span><strong>Continuity Vault &amp; Reference Libraries</strong> lock faces, wardrobes, and locations</span>
                </li>
                <li className="flex items-center gap-3">
                  <Shield className="w-5 h-5 text-purple-400 shrink-0" />
                  <span><strong>Layered Vertex AI safety, speaker consent &amp; SHA-256 provenance</strong></span>
                </li>
                <li className="flex items-center gap-3">
                  <Globe className="w-5 h-5 text-purple-400 shrink-0" />
                  <span><strong>14 UI languages &amp; 70+ language MLA dubbing</strong> built into the pipeline</span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* Footer */}
        <footer className="text-center text-gray-500 text-sm pt-8 border-t border-gray-800">
          <p>SceneFlow Studio — Operated by SceneFlow LLC · Built on Google Cloud &amp; Vertex AI.</p>
          <p className="mt-2">
            <Link href="/about" className="text-cyan-400 hover:underline">
              About &amp; Leadership
            </Link>{' '}
            ·{' '}
            <Link href="/trust-safety" className="text-cyan-400 hover:underline">
              Trust &amp; Safety
            </Link>{' '}
            ·{' '}
            <Link href="/#credit-pricing" className="text-cyan-400 hover:underline">
              Credit Pricing
            </Link>
          </p>
        </footer>
      </div>
    </div>
  )
}
