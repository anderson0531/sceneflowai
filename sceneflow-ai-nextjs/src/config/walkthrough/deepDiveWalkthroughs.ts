/**
 * Deep-Dive Walkthrough Specifications for the SceneFlow AI Proof Suite:
 *   1. Automation & 4x Concurrent Agents (`automation`)
 *   2. Review & Collaboration (`review`)
 *   3. Director Control & Production Mixer (`director`)
 *
 * Each deep dive reuses the exact zero-drift 7-language YouTube Multi-Language Audio
 * (MLA) engine from `seriesToPromoWalkthrough.ts` (English-anchored + exact 5.0s
 * post-narration breather, pitch-preserving `atempo`, SRT + WebVTT captions, and
 * Vercel Blob CDN streaming for the Landing Page 4-Track Proof Showcase).
 */

import {
  CONTINUITY_TERMINOLOGY,
  STUDIO_AGENTS,
  STUDIO_DIRECTORS,
  STUDIO_DISPLAY_NAMES,
  STUDIO_QA,
} from '@/constants/studioTerminology'
import type {
  WalkthroughChapterSpec,
  WalkthroughRoomTag,
} from '@/config/walkthrough/seriesToPromoWalkthrough'

export type DeepDiveTrackId = 'automation' | 'review' | 'director'
export type ProofSuiteTrackId = 'overview' | DeepDiveTrackId

export interface DeepDiveTrackSpec {
  id: DeepDiveTrackId
  order: number
  title: string
  shortTabLabel: string
  badge: string
  tagline: string
  personaHighlight: string
  accent: 'indigo' | 'emerald' | 'cyan'
  youtubeTitle: string
  youtubeDescriptionIntro: string
  youtubeTags: readonly string[]
  chapters: readonly WalkthroughChapterSpec[]
}

export const DEEP_DIVE_TRACKS: readonly DeepDiveTrackSpec[] = [
  // ═══════════════════════════════════════════════════════════════════════════
  // DEEP DIVE 1 — AUTOMATION & 4× CONCURRENT AGENTS
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: 'automation',
    order: 1,
    title: 'Deep Dive: Automation & 4× Concurrent Agents',
    shortTabLabel: 'Automation & Agents',
    badge: 'DEEP DIVE 01 · AUTOMATION',
    tagline: 'Never start from a blank page — scale from baseline generation to 4× parallel agent runs.',
    personaHighlight: 'Built for Social & High-Velocity Creators: cut 20-shot processing time by 75% while staying canon-locked.',
    accent: 'indigo',
    youtubeTitle: 'SceneFlow AI Deep Dive: Baseline Automation & 4x Concurrent Agents (75% Faster Production)',
    youtubeDescriptionIntro:
      'Go inside SceneFlow AI’s Automation Engine. See how Baseline Automation eliminates the blank page from concept to Series Bible, Blueprint Film Treatment, and a 26-scene Production Script pre-loaded with scene direction, shot direction, still prompts, and clip prompts — then watch how Production Agent, Scene Agent, Audio Agent, Stills Agent, and Clips Agent scale output with Draft vs. Final quality, Standard vs. Creative modes, and 4x concurrent generations (75% reduction in wall-clock processing time).\n\nTry SceneFlow AI free: https://sceneflowai.studio\n\nSwitch YouTube Multi-Language Audio (Gear icon -> Audio track): English, Español, Português, हिन्दी, 中文, العربية, ภาษาไทย.',
    youtubeTags: [
      'SceneFlow AI',
      'AI Video Automation',
      'AI Production Agents',
      'Parallel AI Video Generation',
      'AI Script to Video',
      'Social Media Video Automation',
      'Batch Video Generation',
      'AI Filmmaking Workflow',
    ],
    chapters: [
      {
        id: 'auto-ch01-baseline-cascade',
        order: 1,
        slug: '01-never-start-from-a-blank-page',
        room: 'series' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: 'Baseline Automation: Concept → Series → Blueprint → Detailed Script',
        lowerThirdTitle: 'Baseline Automation — Zero Blank Pages',
        lowerThirdSubtitle: 'Concept → Series Bible → Blueprint Treatment → 26-Scene Directed Script',
        narrationScript:
          'In SceneFlow AI, you never start from a blank page. Baseline Automation cascades your creative intent cleanly from one room to the next without losing continuity. Start with a rough concept in the Series Room, and SceneFlow generates a five-episode Series Bible with locked Story Consistency and shared Visual Continuity references. Launch Episode One into the Blueprint Room, and your episode outline automatically expands into a full Film Treatment complete with pacing beats, hero art style, and continuity locks. Move to the Production Stage, and that Blueprint compiles into a twenty-six-scene shooting script — pre-populated with scene direction, shot-by-shot camera framing, keyframe still prompts, and motion clip prompts, every single detail aligned back to your Film Treatment.',
        visualCues: [
          'Open Series Room for The Meridian Protocol showing generated 5-episode Season Bible.',
          'Switch to Episode 1 Blueprint Room showing Core, Beats (13), and Continuity (13) inherited from Series.',
          'Switch to Production Stage showing Episode 1 full 26-scene script with pre-built scene direction, shot direction, still prompts, and clip prompts.',
        ],
      },
      {
        id: 'auto-ch02-production-agent',
        order: 2,
        slug: '02-production-agent-and-4x-concurrency',
        room: 'production' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: `${STUDIO_AGENTS.production}: Draft vs. Final & 4× Concurrent Runs`,
        lowerThirdTitle: `${STUDIO_AGENTS.production} — Full-Episode Automation`,
        lowerThirdSubtitle: 'Draft vs. Final Quality · 4× Parallel Concurrency (75% Time Reduction)',
        narrationScript:
          'Once your baseline script is in place, autonomous indigo Agents let you produce at social-media speed without sacrificing studio structure. Clicking Production Agent in the top bar opens the full-episode orchestrator. Select which scenes to build, choose Draft mode for rapid, cost-efficient iteration or Final mode for broadcast master quality, and set Concurrent Runs up to four parallel streams. Think about what four-x concurrency does on a twenty-shot scene: running four generations simultaneously cuts total wall-clock processing time by seventy-five percent — and if an upstream API ever rate-limits, SceneFlow automatically steps concurrency down safely so your run finishes cleanly.',
        visualCues: [
          'Click Production Agent in the top Production Stage bar to open ProductionBuilderDialog.',
          'Toggle Draft (Fast) vs. Final (Master) quality selector.',
          'Click across Concurrent Runs (1x -> 2x -> 4x parallel) highlighting the auto-step-down safeguard and Creative Clips policy fallback option.',
        ],
      },
      {
        id: 'auto-ch03-scene-and-stage-agents',
        order: 3,
        slug: '03-scene-audio-stills-and-clips-agents',
        room: 'production' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: 'Scene Agent, Audio Agent, Stills Agent & Clips Agent',
        lowerThirdTitle: 'Granular Batch Agents per Stage',
        lowerThirdSubtitle: 'Scene Agent · Audio Agent · Stills Agent · Clips Agent (Standard vs. Creative)',
        narrationScript:
          'Prefer to automate one scene or one media layer at a time? Every scene includes dedicated stage agents inside the five-step pipeline. Click Scene Agent to automate Prep, Sound, and Visuals for a single scene in one pass. Inside Sound, Audio Agent synthesizes all character dialogue lines, narration cues, sound effects, and score stems together. Inside Visuals, Stills Agent and Clips Agent let you switch cleanly between Draft and Final quality, choose Standard mode for speed or Creative mode for frame-anchored cinematic motion, and run up to four concurrent generations at once — giving social creators lightning-fast turnaround across an entire scene.',
        visualCues: [
          'Open populated Promo Scene in Studio to showcase Scene Agent in the scene header.',
          'Click 2. Sound to highlight Audio Agent & Multi-Language Agent audio batching.',
          'Click 3. Visuals to showcase Stills Agent & Clips Agent with Draft/Final, Standard/Creative, and 4x Concurrent controls.',
        ],
      },
      {
        id: 'auto-ch04-velocity-summary',
        order: 4,
        slug: '04-balancing-speed-and-craft',
        room: 'promo' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: 'From Automated Baseline to Selective Creative Control',
        lowerThirdTitle: '4× Productivity Without Lock-In',
        lowerThirdSubtitle: 'Automate the 90% Baseline · Direct the 10% Hero Moments',
        narrationScript:
          'The secret behind SceneFlow’s automation architecture is that every agent writes into the exact same editable studio data model. A social creator can take a baseline straight through Production Agent at four-x concurrency and ship a complete multi-language release in a fraction of the time. Even before producing all twenty-six scenes, you can open Screening Room and click Promo to play the rendered trailer generated up front as an additional preview tool — alongside your multi-language Streams. Nothing is ever locked in a black box: at any second you can pause automation, run Review tools, or step into Director Control to polish hero shots by hand.',
        visualCues: [
          'Hover over Promo Scene 5-stage bar showing Prep (5/5), Visuals (10/10), Review (Scene 73), Deliver (1).',
          'Open Streams and Screening Room, then click Promo inside Screening Room so the rendered Promo video displays live on the cinema screen.',
        ],
      },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // DEEP DIVE 2 — REVIEW & COLLABORATION
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: 'review',
    order: 2,
    title: 'Deep Dive: Review, FlowDirector & Collaboration',
    shortTabLabel: 'Review & Collaboration',
    badge: 'DEEP DIVE 02 · QUALITY & COLLABORATION',
    tagline: 'Audience Resonance one-click fixes, FlowDirector visual inspection, and frictionless stakeholder sharing.',
    personaHighlight: 'Catch weak beats, continuity drift, and lip-sync anomalies early — and get client or team sign-off in one link.',
    accent: 'emerald',
    youtubeTitle: 'SceneFlow AI Deep Dive: Audience Resonance, FlowDirector Visual Review & Team Collaboration',
    youtubeDescriptionIntro:
      'Discover how SceneFlow AI turns quality assurance and stakeholder approval into a built-in studio workflow. Walk through Audience Resonance Analysis with one-click fixes across Series Room, Blueprint Room, and Production Stage Writers Room; inspect live FlowDirector multimodal visual reviews across Stills, Clips, and Rendered Scenes with one-click Shot Director pickups; and share password-free Series, Blueprint, and Screening Room links for team feedback and client approval.\n\nTry SceneFlow AI free: https://sceneflowai.studio\n\nSwitch YouTube Multi-Language Audio (Gear icon -> Audio track): English, Español, Português, हिन्दी, 中文, العربية, ภาษาไทย.',
    youtubeTags: [
      'SceneFlow AI',
      'Audience Resonance Analysis',
      'FlowDirector AI',
      'AI Video Quality Control',
      'Filmmaking Collaboration',
      'Client Video Approval',
      'AI Script Review',
      'Screening Room',
    ],
    chapters: [
      {
        id: 'rev-ch01-ar-series-blueprint',
        order: 1,
        slug: '01-audience-resonance-series-and-blueprint',
        room: 'blueprint' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: `${STUDIO_QA.audienceResonance}: Series & Blueprint One-Click Fixes`,
        lowerThirdTitle: `${STUDIO_QA.audienceResonance} (Series & Blueprint)`,
        lowerThirdSubtitle: 'Detailed Scoring Breakdown · One-Click Fixes Towards 80+ Greenlight',
        narrationScript:
          'Great productions are won before rendering a single frame. SceneFlow’s Audience Resonance engine evaluates your story against your exact target viewer profile at every stage. In the Series Room, Audience Resonance scores your entire five-episode season arc for binge momentum and cliffhanger strength, surfacing prioritized improvements you can apply directly. Inside the Blueprint Room, Audience Resonance breaks down hook clarity, emotional escalation, pacing, and commercial appeal into a clear Greenlight score — complete with one-click fixes that route targeted revisions straight into your treatment so you can cross eighty-plus before committing production credits.',
        visualCues: [
          'Open Series Room Audience Resonance drawer showing season-level scoring & recommendations.',
          'Switch to Episode 1 Blueprint Room showing the right-hand Audience Resonance score panel, dimension breakdown, and one-click apply fix controls.',
        ],
      },
      {
        id: 'rev-ch02-ar-production-writers-room',
        order: 2,
        slug: '02-production-stage-scene-by-scene-fixes',
        room: 'production' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: 'Production Stage Writers Room: Scene-by-Scene Fixes',
        lowerThirdTitle: 'Production Stage — Scene-by-Scene Review',
        lowerThirdSubtitle: 'Writers Room Impact Cards · Polish Continuity Audit · Scene Director Agent',
        narrationScript:
          'Production Stage Audience Resonance is one of the strongest proofs that SceneFlow is designed for both inexperienced and experienced creators. Right in the header, you configure your Target Audience profile and project-wide Global Filming Style — giving newer creators built-in cinema grammar and audience guidance without needing film-school terminology, while letting seasoned directors enforce an exact house style. The Overview tab visualizes your overall resonance score, dimensional radar chart, and emotional impact at a glance. Analysis surfaces clear strengths and prioritized script improvements. And Scene Breakdown and Director pairs scene-by-scene scores with one-click fixes plus a Global Director Note — so one plain-language creative instruction updates every selected scene in parallel.',
        visualCues: [
          'On Production Stage, open Audience Resonance (pre-analyzed with live scores and scene breakdown).',
          'Open Target audience popover and Global Filming Style & Shot Grammar popover to highlight creator-friendly configuration.',
          'Walk through Overview (Overall Resonance Score + Radar Chart), Analysis (strengths & improvements), and Scene Breakdown & Director including the Global Director Note field.',
        ],
      },
      {
        id: 'rev-ch03-flowdirector-visual-review',
        order: 3,
        slug: '03-flowdirector-stills-clips-and-scenes',
        room: 'production' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: `${STUDIO_QA.flowDirector}: Visual Review of Stills, Clips & Rendered Scenes`,
        lowerThirdTitle: `${STUDIO_QA.flowDirector} — Intelligent Visual Review`,
        lowerThirdSubtitle: 'Inspect Stills, Clips & Scene MP4 · One-Click Shot Director Pickups',
        narrationScript:
          'Now meet FlowDirector — SceneFlow’s multimodal visual critic inside step four, Review. FlowDirector inspects your production at three progressive checkpoints: Start and End Stills, individual motion Clips, and your fully assembled Scene MP4 stream. Here on our live sixty-second Promo Scene, FlowDirector watched the rendered video and scored it seventy-three out of one hundred across Story Arc, Pacing, Audio-Visual Lip Sync, and World Continuity. Better yet, it broke down all ten shots individually — passing eight shots at eighty-two, isolating exact lip-sync drift on Shots Three and Eight, and generating a one-click Shot Director pickup projected to lift the cut by six points instantly.',
        visualCues: [
          'Open Promo Scene -> click 4. Review (Scene 73) showing the live FlowDirector Scene 73/100 -> 79 (+6) dashboard.',
          'Hover Stills | Clips | Scene tabs and Quality Bar (Social | Creator | Cinema).',
          'Scroll down smoothly through the 5-dimension visual breakdown, shot-by-shot scores, and the one-click Shot Director pickup card.',
        ],
      },
      {
        id: 'rev-ch04-collaboration-sharing',
        order: 4,
        slug: '04-collaboration-series-blueprint-screening-room',
        room: 'promo' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: 'Collaboration: Share Series, Blueprint & Screening Room Links',
        lowerThirdTitle: 'Team & Client Collaboration',
        lowerThirdSubtitle: 'Password-Free Share Links Across Series, Blueprint & Screening Room',
        narrationScript:
          'Whether you are collaborating with a creative team or delivering to a paying client, SceneFlow replaces messy file exports with clean, browser-native share links across all three rooms. Share your Series Room Bible under Overview to align writers on season canon. Inside Blueprint Room, open the Collaborate tab to generate a live review link complete with narrated treatment playback, Audience Resonance snapshots, and threaded feedback. And on the Production Stage, open Screening Room and select Promo — generated before full episode production as an additional preview tool so stakeholders can watch the tone and visual style up front — then click Share to send a password-free cinema link with full audio and multilingual translations, no SceneFlow account required.',
        visualCues: [
          'In Series Room, scroll to Share Series Room card.',
          'In Blueprint Room, click the Collaborate side-panel tab showing Share & Collaborate link + review controls.',
          'In Production Stage, switch to Screening Room, click Promo so the live rendered trailer appears on screen, then click Share to display the Share Screening Room dialog.',
        ],
      },
    ],
  },

  // ═══════════════════════════════════════════════════════════════════════════
  // DEEP DIVE 3 — DIRECTOR CONTROL & PRODUCTION MIXER
  // ═══════════════════════════════════════════════════════════════════════════
  {
    id: 'director',
    order: 3,
    title: 'Deep Dive: Director Control & Production Mixer',
    shortTabLabel: 'Director & Mixer',
    badge: 'DEEP DIVE 03 · CINEMATIC CRAFT',
    tagline: 'Direct every scene and shot by voice or text — lighting, action, emotion — then master in the Production Mixer.',
    personaHighlight: 'Built for Cinematic Creators: total creative authority over camera craft, performance, sound design, and final cut timing.',
    accent: 'cyan',
    youtubeTitle: 'SceneFlow AI Deep Dive: Director Control (Voice & Text) + Scene Production Mixer',
    youtubeDescriptionIntro:
      'See how SceneFlow AI gives cinematic filmmakers complete creative control without slowing down production. Explore interactive cyan Directors — Series Director, Blueprint Director, Scene Director, Shot Director, and Score Director — using either typed creative notes or hands-free Voice Dictation to shape lighting, camera blocking, action, and character emotion, then step into the Production Mixer to fine-tune dialogue, narration, SFX, score stems, and shot pacing before rendering.\n\nTry SceneFlow AI free: https://sceneflowai.studio\n\nSwitch YouTube Multi-Language Audio (Gear icon -> Audio track): English, Español, Português, हिन्दी, 中文, العربية, ภาษาไทย.',
    youtubeTags: [
      'SceneFlow AI',
      'AI Film Directing',
      'Shot Director AI',
      'Voice Dictation Filmmaking',
      'AI Video Mixer',
      'Cinematic AI Control',
      'Lighting and Emotion AI',
      'Production Mixer',
    ],
    chapters: [
      {
        id: 'dir-ch01-macro-directors',
        order: 1,
        slug: '01-series-blueprint-and-scene-directors',
        room: 'blueprint' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: `${STUDIO_DIRECTORS.series}, ${STUDIO_DIRECTORS.blueprint} & ${STUDIO_DIRECTORS.scene}`,
        lowerThirdTitle: 'Interactive Cyan Directors (Macro to Scene)',
        lowerThirdSubtitle: 'Series Director · Blueprint Director · Scene Director — Voice or Typed Notes',
        narrationScript:
          'Every time you see a cyan Director button in SceneFlow, you are in the creative driver’s seat. Unlike blind regeneration that wipes out what already works, SceneFlow Directors apply scoped, surgical creative notes while preserving your approved structure. Series Director reshapes season arcs or deepens an antagonist across specific episodes. Blueprint Director revises treatment beats, pacing, or tone from a single prompt. And on the Production Stage, Scene Director lets you redirect dialogue subtext, blocking, or tension inside any individual scene — and every single Director composer supports both typed notes and built-in Voice Dictation, so you can simply click the microphone and speak your creative direction naturally.',
        visualCues: [
          'In Series Room, open Series Director dialog highlighting scoped episode targeting + Voice Dictation mic.',
          'In Blueprint Room, click Blueprint Director highlighting targeted treatment revision + Voice Dictation mic.',
          'On Production Stage, click Scene Director on Scene 1 showing scene-scoped creative note composer & microphone button.',
        ],
      },
      {
        id: 'dir-ch02-shot-director-craft',
        order: 2,
        slug: '02-shot-director-lighting-action-emotion',
        room: 'production' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: `${STUDIO_DIRECTORS.shot}: Directing Lighting, Camera, Action & Character Emotion`,
        lowerThirdTitle: `${STUDIO_DIRECTORS.shot} — Beat-by-Beat Precision`,
        lowerThirdSubtitle: 'Shape Lighting, Camera Movement, Blocking, Action & Character Emotion',
        narrationScript:
          'For cinematic filmmakers who want frame-level craft, Shot Director puts you right beside the cinematographer. Open Shot Director on any beat inside Prep or Visuals to sculpt every photographic variable: camera lens and framing, push-in or tracking movement, lighting mood and key shadows, physical action beats, wardrobe and prop interaction, and nuanced character emotion and eyeline. Speak a quick note through Voice Dictation — like pushing into a tight moody silhouette with cold blue rim light and grim resolve — or type exact technical direction, and Shot Director updates both the still keyframe prompt and video motion direction cleanly while locking your character and location continuity references.',
        visualCues: [
          'Inside Promo Scene (3. Visuals / 1. Prep), click Shot Director on a hero Maya Lin shot.',
          'Scroll through the Shot Director controls showing camera/framing, lighting, action, character emotion, visual continuity reference locks, and Voice Dictation microphone input.',
        ],
      },
      {
        id: 'dir-ch03-production-mixer',
        order: 3,
        slug: '03-scene-production-mixer-audio-and-timing',
        room: 'production' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: 'Scene Production Mixer: Multi-Track Audio, Pacing & Master Output',
        lowerThirdTitle: 'Scene Production Mixer (5. Deliver)',
        lowerThirdSubtitle: 'Balance Dialogue, Narration, SFX & Score · Elastic Clip Pacing · Multi-Language Render',
        narrationScript:
          'Step five, Deliver, puts a unified Scene Production Mixer directly inside your browser. Here, every visual shot sits aligned above dedicated audio lanes for character dialogue, narration cues, sound effects, and Score Director music. Adjust individual clip durations with elastic timing, dial per-shot score levels and ducking so every whispered line cuts through clearly, switch output languages on the fly, and toggle between Animatic or Full Video stream renders. When your mix feels cinematic, one click renders a frame-accurate broadcast MP4 straight to your Screening Room and Streams library.',
        visualCues: [
          'Inside Promo Scene, click 5. Deliver (1) and expand SceneProductionMixer.',
          'Scroll smoothly across the multi-track timeline showing visual clips, dialogue/narration lanes, Score Director music levels, language output selector, and Render stream controls.',
        ],
      },
      {
        id: 'dir-ch04-balance-automation-and-control',
        order: 4,
        slug: '04-automation-plus-director-control-harmony',
        room: 'finale' as WalkthroughRoomTag,
        kind: 'screen-capture',
        youtubeChapterTitle: 'The Balance: Social Creator Velocity Meets Cinematic Director Craft',
        lowerThirdTitle: 'Automation + Director Control',
        lowerThirdSubtitle: 'Scale with 4× Agents · Perfect Hero Shots by Voice or Text · sceneflowai.studio',
        narrationScript:
          'That is what separates SceneFlow AI from prompt toys and rigid templates: true equilibrium between automation and artistic authorship — built for both inexperienced and experienced creators alike. Social creators can lean on automated baselines and four-x concurrent agents to publish consistent multi-language episodes at unprecedented velocity. Cinematic creators can step into any single frame with Shot Director, FlowDirector, and the Production Mixer to craft lighting, performance, and rhythm down to the millisecond — and preview the Promo right inside Screening Room, generated ahead of full production as an additional preview tool. Explore both modes in one studio today at sceneflowai.studio.',
        visualCues: [
          'Smoothly frame Production Stage showing cyan Directors alongside indigo Agents, open Screening Room, and click Promo so the live rendered trailer displays on the cinema screen.',
          'Hold cleanly on SceneFlow Screening Room for crisp closing transition.',
        ],
      },
    ],
  },
] as const

export function getDeepDiveTrack(id: DeepDiveTrackId): DeepDiveTrackSpec {
  const found = DEEP_DIVE_TRACKS.find((t) => t.id === id)
  if (!found) {
    throw new Error(`Unknown deep-dive track: ${id}`)
  }
  return found
}
