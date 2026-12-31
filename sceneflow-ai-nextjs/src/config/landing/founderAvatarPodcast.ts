/**
 * Canonical production specification for Episode 1 of the SceneFlow Podcast
 * ("Top 10 AI Milestones of 2026 & 2027 Outlook" — hosted by SceneFlow Founder Brian Anderson).
 *
 * Powers:
 *  - Landing Page Dual-Format Avatar Proof Theater (`FounderAvatarPodcastTheater.tsx`)
 *  - Real-time 10-second Beat X-Ray HUD (Native Avatar Audio vs. Flow B-Roll + Cloned Voice)
 *  - Segmented chapter scrubber, curated Proof Jumps, WebVTT caption generation & YouTube chapters
 */

export type PodcastClipKind = 'avatar' | 'broll' | 'promo-avatar' | 'promo-broll'

export type PodcastAudioMode = 'native-avatar' | 'cloned-vo'

export type PodcastChapterAccent = 'cyan' | 'emerald' | 'amber' | 'indigo' | 'violet' | 'sky'

export interface PodcastRawClip {
  id: string
  clipLabel: string
  orderNumber: number | null
  kind: PodcastClipKind
  audioMode: PodcastAudioMode
  chapterId: string
  durationSec: number
  spokenText: string
  visualCue: string
  musicCue: string
}

export interface PodcastTimelineClip extends PodcastRawClip {
  index: number
  startSec: number
  endSec: number
}

export interface PodcastChapterSpec {
  id: string
  order: number
  title: string
  shortLabel: string
  subtitle: string
  accent: PodcastChapterAccent
  milestoneTag?: string
  isMidRoll?: boolean
}

export interface PodcastTimelineChapter extends PodcastChapterSpec {
  startSec: number
  endSec: number
  durationSec: number
  clipCount: number
  avatarClipCount: number
  brollClipCount: number
}

export interface PodcastProofJump {
  id: string
  label: string
  shortBadge: string
  description: string
  clipId: string
  startSec: number
  accent: PodcastChapterAccent
}

export const FOUNDER_PODCAST_META = {
  seriesName: 'SceneFlow Podcast',
  episodeNumber: 1,
  episodeTitle: 'Top 10 AI Milestones of 2026 & The 2027 Outlook',
  hostName: 'Brian Anderson',
  hostRole: 'Founder & CEO, SceneFlow Studio',
  youtubeChannelUrl: 'https://www.youtube.com/channel/UCSXGf2gMfCRtktBCrFBDc0g/',
  youtubeChannelHandle: '@sceneflowaistudio',
  studioSeedRef: 'SceneFlow_Studio_Seed',
  voiceCloneRef: 'Brian_Clone_Master',
  bpmTempo: '108 BPM · D minor / D Dorian / F major (4 Stems)',
} as const

export const PODCAST_CHAPTER_SPECS: readonly PodcastChapterSpec[] = [
  {
    id: 'cold-open',
    order: 1,
    title: 'Cold Open & Framing — 2026 Cracked the Ceiling',
    shortLabel: 'Cold Open',
    subtitle: 'Founder studio lock, capabilities, receipts & real constraints',
    accent: 'cyan',
  },
  {
    id: 'm10-enzymes',
    order: 2,
    title: '#10 · Generative Enzyme & Protein Co-Design',
    shortLabel: '#10 Enzymes',
    subtitle: 'Silicon narrows the haystack fast, wet-lab physics holds veto power',
    accent: 'emerald',
    milestoneTag: '#10',
  },
  {
    id: 'm9-orbital',
    order: 3,
    title: '#9 · Orbital Sensing & Microgravity Bio-Telemetry',
    shortLabel: '#9 Orbital',
    subtitle: 'Zero-chat AI running quietly inside planetary infrastructure',
    accent: 'sky',
    milestoneTag: '#9',
  },
  {
    id: 'm8-cyber',
    order: 4,
    title: '#8 · Dual-Use Cyber Offense & Automated Defense',
    shortLabel: '#8 Cyber',
    subtitle: 'Machine-speed patch auditing meets automated exploit symmetry',
    accent: 'indigo',
    milestoneTag: '#8',
  },
  {
    id: 'm7-power',
    order: 5,
    title: '#7 · Data Center Power & Grid Bottlenecks',
    shortLabel: '#7 Grid Power',
    subtitle: 'Megawatts, transformer lead times & regional interconnect queues',
    accent: 'amber',
    milestoneTag: '#7',
  },
  {
    id: 'm6-robotics',
    order: 6,
    title: '#6 · World Models & Narrow Robotics Momentum',
    shortLabel: '#6 Robotics',
    subtitle: 'Sim-to-real warehouse wins vs. staged humanoid sizzle reels',
    accent: 'violet',
    milestoneTag: '#6',
  },
  {
    id: 'mid-roll-promo',
    order: 7,
    title: 'SceneFlow Studio · 30s Autonomous Production Break',
    shortLabel: '30s Promo',
    subtitle: 'Start an agent and walk away — concept to publish-ready 4K',
    accent: 'amber',
    isMidRoll: true,
  },
  {
    id: 'm5-open-weights',
    order: 8,
    title: '#5 · Sovereign & Open-Weight Model Push',
    shortLabel: '#5 Open Weights',
    subtitle: 'Hybrid stacks balancing firewall inspectability with frontier APIs',
    accent: 'cyan',
    milestoneTag: '#5',
  },
  {
    id: 'm4-formal-proofs',
    order: 9,
    title: '#4 · Formal Proof Assistants in Math & Code',
    shortLabel: '#4 Lean Proofs',
    subtitle: 'Deterministic axiom checking beyond statistical plausibility',
    accent: 'emerald',
    milestoneTag: '#4',
  },
  {
    id: 'm3-agent-swarms',
    order: 10,
    title: '#3 · Multi-Agent Research Swarms',
    shortLabel: '#3 Agent Swarms',
    subtitle: 'Parallel hypothesis clusters vs. runaway 10× compute bills',
    accent: 'indigo',
    milestoneTag: '#3',
  },
  {
    id: 'm2-medicine',
    order: 11,
    title: '#2 · Clinical & Precision Medicine Acceleration',
    shortLabel: '#2 Medicine',
    subtitle: 'Multimodal biomarker stratification with physician command',
    accent: 'sky',
    milestoneTag: '#2',
  },
  {
    id: 'm1-mathematics',
    order: 12,
    title: '#1 · AI-Driven Mathematics & Verification Reckoning',
    shortLabel: '#1 AI Math',
    subtitle: 'A telescope for pure reason meets the paradox of galactic proofs',
    accent: 'violet',
    milestoneTag: '#1',
  },
  {
    id: 'outlook-2027',
    order: 13,
    title: 'The 2027 Outlook — 3 Operational Shifts',
    shortLabel: '2027 Outlook',
    subtitle: 'End of pilot theater, role rebundling & verifiable agent boundaries',
    accent: 'cyan',
  },
  {
    id: 'behind-architecture',
    order: 14,
    title: 'Behind This Episode — 10s Avatar + Flow + Cloned VO',
    shortLabel: 'How It Was Made',
    subtitle: 'Brian breaks down the exact modular pipeline powering this episode',
    accent: 'emerald',
  },
  {
    id: 'recap-signoff',
    order: 15,
    title: 'Final Synthesis & Founder Sign-Off',
    shortLabel: 'Sign-Off',
    subtitle: 'Physical reality & verification separate breakthroughs from noise',
    accent: 'amber',
  },
] as const

const MAIN_CLIPS_BEFORE_MIDROLL: readonly PodcastRawClip[] = [
  {
    id: 'clip-01',
    clipLabel: 'CLIP 01',
    orderNumber: 1,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'cold-open',
    durationSec: 10,
    spokenText:
      "Welcome to the SceneFlow Podcast. I'm Brian Anderson. Twenty twenty-six didn't just upgrade our AI workflows—it cracked the ceiling on machine reasoning.",
    visualCue: 'Studio Seed · Brian leans forward toward SM7B mic, open-palm chest gesture, warm half-smile',
    musicCue: 'Stem A · 108 BPM · D minor (-24dB felt-piano hook)',
  },
  {
    id: 'clip-02',
    clipLabel: 'CLIP 02',
    orderNumber: 2,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'cold-open',
    durationSec: 10,
    spokenText:
      'From long-standing mathematical conjectures to de novo enzyme synthesis, artificial intelligence pushed into territory many researchers thought was still years away.',
    visualCue: 'Macro obsidian glass: chalk-white math topology weaving into translucent 3D protein helix',
    musicCue: 'Stem A · 108 BPM · D minor (-18dB analog arpeggio)',
  },
  {
    id: 'clip-03',
    clipLabel: 'CLIP 03',
    orderNumber: 3,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'cold-open',
    durationSec: 10,
    spokenText:
      'Yet every leap forward sparked an equally intense debate over formal verification, physical bottlenecks, and how much humans actually understand.',
    visualCue: 'Low-orbit telemetry grid morphing into glassmorphic verification lattice with amber/emerald nodes',
    musicCue: 'Stem A · 108 BPM · D minor (-18dB synth pulse + cello)',
  },
  {
    id: 'clip-04',
    clipLabel: 'CLIP 04',
    orderNumber: 4,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'cold-open',
    durationSec: 10,
    spokenText:
      "At SceneFlow, we build production tools every day, so I'm allergic to hype. Today, we're looking at capabilities, receipts, and real constraints.",
    visualCue: 'Studio Seed · Pragmatic head tilt, two-finger walnut desk tap on "receipts"',
    musicCue: 'Stem A · 108 BPM · D minor (-25dB low-pass bass)',
  },
  {
    id: 'clip-05',
    clipLabel: 'CLIP 05',
    orderNumber: 5,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'cold-open',
    durationSec: 10,
    spokenText:
      "We're counting down the top ten AI milestones of twenty twenty-six—before mapping out how these shifts will likely reshape twenty twenty-seven.",
    visualCue: 'Broadcast title sequence: frosted glass cards 01 MATH–10 BIO orbiting SCENEFLOW PODCAST mark',
    musicCue: 'Stem A · 108 BPM · D minor (-17dB signature theme crest)',
  },
  {
    id: 'clip-06',
    clipLabel: 'CLIP 06',
    orderNumber: 6,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'cold-open',
    durationSec: 10,
    spokenText:
      "For each milestone, I'll lay out what happened alongside what the skeptics are flagging—so you can weigh the evidence and decide for yourself.",
    visualCue: 'Studio Seed · Firm nod, brief desk-level left hand gesture for "both sides"',
    musicCue: 'Stem A · 108 BPM · D minor (-25dB felt-piano sustain)',
  },
  {
    id: 'clip-07',
    clipLabel: 'CLIP 07',
    orderNumber: 7,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'cold-open',
    durationSec: 10,
    spokenText:
      "Let's kick off at number ten, where AI stepped out of the chat window and moved straight into the wet lab.",
    visualCue: 'Studio Seed · Shifts forward with curiosity spark, subtle chin lift cueing countdown',
    musicCue: 'Stem A→B · 108 BPM · D Dorian (-23dB marimba pickup)',
  },
  {
    id: 'clip-08',
    clipLabel: 'CLIP 08',
    orderNumber: 8,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm10-enzymes',
    durationSec: 10,
    spokenText:
      'Number ten: generative enzyme design. Biological foundation models are proposing novel amino-acid sequences built to catalyze targeted medical and industrial reactions from scratch.',
    visualCue: 'Microfluidic chamber macro: folded enzyme pocket flexing as luminous amber molecules dock',
    musicCue: 'Stem B · 108 BPM · D Dorian (-18dB glass marimba)',
  },
  {
    id: 'clip-09',
    clipLabel: 'CLIP 09',
    orderNumber: 9,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm10-enzymes',
    durationSec: 10,
    spokenText:
      'Proponents point out this can compress months of early screening into days, giving biochemists candidate structures nature never had a reason to evolve.',
    visualCue: 'Studio Seed · Genuine fascination, hands framing compact space above walnut desk',
    musicCue: 'Stem B · 108 BPM · D Dorian (-25dB cello harmonic)',
  },
  {
    id: 'clip-10',
    clipLabel: 'CLIP 10',
    orderNumber: 10,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm10-enzymes',
    durationSec: 10,
    spokenText:
      'That discovery speed earned computational biology a top-ten spot, shifting AI from summarizing published papers to actively co-designing candidate molecules.',
    visualCue: 'Protein-folding workstation: emerald binding-affinity curves rising on dark viewport',
    musicCue: 'Stem B · 108 BPM · D Dorian (-18dB synth arpeggio)',
  },
  {
    id: 'clip-11',
    clipLabel: 'CLIP 11',
    orderNumber: 11,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm10-enzymes',
    durationSec: 10,
    spokenText:
      'Still, bench scientists caution that promising computer scores frequently hit physical attrition—failing expression, stability, or toxicity checks during real wet-lab assays.',
    visualCue: 'Wet-lab macro: automated multi-channel pipette dispensing clear reagents into 96-well plate',
    musicCue: 'Stem B · 108 BPM · D minor (-18dB clinical ticks)',
  },
  {
    id: 'clip-12',
    clipLabel: 'CLIP 12',
    orderNumber: 12,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm10-enzymes',
    durationSec: 10,
    spokenText:
      'In short, silicon narrows the haystack fast, but wet-lab physics still holds veto power. Now look miles overhead for number nine.',
    visualCue: 'Studio Seed · Wry knowing nod, relaxed smile transitioning to upward glance',
    musicCue: 'Stem B · 108 BPM · D Dorian (-25dB upward shimmer)',
  },
  {
    id: 'clip-13',
    clipLabel: 'CLIP 13',
    orderNumber: 13,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm10-enzymes',
    durationSec: 10,
    spokenText:
      'That interplay between digital prediction and physical testing carries straight into orbit, where satellites and microgravity labs feed unified scientific models.',
    visualCue: 'Vertical camera tilt upward from biotech incubator rack through clouds into low Earth orbit',
    musicCue: 'Stem B · 108 BPM · F major (-18dB orbital pad swell)',
  },
  {
    id: 'clip-14',
    clipLabel: 'CLIP 14',
    orderNumber: 14,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm9-orbital',
    durationSec: 10,
    spokenText:
      'Number nine: space-to-Earth scientific sensing. Multimodal pipelines fuse orbital imagery with microgravity bio-telemetry, surfacing climate and cellular-aging signals earlier than legacy systems.',
    visualCue: 'LEO view over Greenland ice shelves; HUD vectors tracing thermal plumes as satellite passes',
    musicCue: 'Stem B · 108 BPM · F major (-18dB sonar pings)',
  },
  {
    id: 'clip-15',
    clipLabel: 'CLIP 15',
    orderNumber: 15,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm9-orbital',
    durationSec: 10,
    spokenText:
      "Why top ten? Because some of twenty twenty-six's highest-value AI has zero chat interface—it runs quietly inside planetary infrastructure.",
    visualCue: 'Studio Seed · Right forearm lean, precise index-finger desk point on "planetary infrastructure"',
    musicCue: 'Stem B · 108 BPM · F major (-25dB warm pad)',
  },
  {
    id: 'clip-16',
    clipLabel: 'CLIP 16',
    orderNumber: 16,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm9-orbital',
    durationSec: 10,
    spokenText:
      'Advocates view orbital telemetry as an early-warning radar for environmental hazards and accelerated human tissue-aging research.',
    visualCue: 'Orbital lab module: violet-lit microfluidic organ-on-a-chip cartridges floating in zero-G rack',
    musicCue: 'Stem B · 108 BPM · F major (-18dB Rhodes + marimba)',
  },
  {
    id: 'clip-17',
    clipLabel: 'CLIP 17',
    orderNumber: 17,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm9-orbital',
    durationSec: 10,
    spokenText:
      'Skeptics counter that orbital sample sizes stay small, sensor calibration drifts, and downlink bottlenecks still demand extensive ground verification.',
    visualCue: 'Ground-station dish array at dusk while engineers inspect noisy signal waveforms',
    musicCue: 'Stem B→C · 108 BPM · D minor (-18dB static texture)',
  },
  {
    id: 'clip-18',
    clipLabel: 'CLIP 18',
    orderNumber: 18,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm9-orbital',
    durationSec: 10,
    spokenText:
      'Keeping critical telemetry trustworthy brings us straight to number eight—where sharper machine reasoning became a double-edged sword for security teams.',
    visualCue: 'Studio Seed · Expression shifts to serious focus, posture straightening toward cyber vigilance',
    musicCue: 'Stem C · 108 BPM · D minor (-24dB sub-bass drone)',
  },
  {
    id: 'clip-19',
    clipLabel: 'CLIP 19',
    orderNumber: 19,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm9-orbital',
    durationSec: 10,
    spokenText:
      'As models grew adept at tracing deep logic paths through legacy code, both defenders and adversaries gained automated vulnerability hunters.',
    visualCue: 'Dark visualization of global fiber-optic trunks pulsing as automated gates isolate an amber fault',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB modular ostinato)',
  },
  {
    id: 'clip-20',
    clipLabel: 'CLIP 20',
    orderNumber: 20,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm8-cyber',
    durationSec: 10,
    spokenText:
      'Number eight: automated cyber reasoning. Security teams deployed AI agents in twenty twenty-six to audit dependencies and verify candidate patches at machine speed.',
    visualCue: 'Over-the-shoulder dark security display: red vulnerability pathways sealed by cyan locks',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB staccato synth)',
  },
  {
    id: 'clip-21',
    clipLabel: 'CLIP 21',
    orderNumber: 21,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm8-cyber',
    durationSec: 10,
    spokenText:
      'Defenders call this a major leap for code hygiene. Critics point out similar capabilities also lower the barrier for automated exploit discovery.',
    visualCue: 'Studio Seed · Steady sober eye contact, both hands palms-up weighing offense vs defense',
    musicCue: 'Stem C · 108 BPM · D minor (-25dB restrained pulse)',
  },
  {
    id: 'clip-22',
    clipLabel: 'CLIP 22',
    orderNumber: 22,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm8-cyber',
    durationSec: 10,
    spokenText:
      'That offensive-defensive symmetry pushed cybersecurity into the top ten, turning resilience from an IT checklist into a boardroom priority.',
    visualCue: 'Macro sandbox server blade running automated red-team probe vectors against geometric shields',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB call-and-response)',
  },
  {
    id: 'clip-23',
    clipLabel: 'CLIP 23',
    orderNumber: 23,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm8-cyber',
    durationSec: 10,
    spokenText:
      'Rather than trusting perimeter walls alone, security leaders spent twenty twenty-six rehearsing rapid containment drills for machine-speed outages.',
    visualCue: 'Enterprise server aisle: rack LEDs cycling green-amber-green during live failover drill',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB resolving groove)',
  },
  {
    id: 'clip-24',
    clipLabel: 'CLIP 24',
    orderNumber: 24,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm8-cyber',
    durationSec: 10,
    spokenText:
      'Running all those defensive and research agents around the clock exposed an even harder physical bottleneck at number seven: megawatts.',
    visualCue: 'Studio Seed · Pragmatic smile returning, thumb gesture toward glowing studio monitor',
    musicCue: 'Stem C · 108 BPM · D minor (-24dB industrial pivot)',
  },
  {
    id: 'clip-25',
    clipLabel: 'CLIP 25',
    orderNumber: 25,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm7-power',
    durationSec: 10,
    spokenText:
      'Number seven: the compute-and-grid reckoning. Frontier AI schedules collided directly with power transmission, cooling loops, and regional utility permits.',
    visualCue: 'Golden-hour drone push-in over hyperscale AI compute campus bordered by electrical substations',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB industrial bass)',
  },
  {
    id: 'clip-26',
    clipLabel: 'CLIP 26',
    orderNumber: 26,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm7-power',
    durationSec: 10,
    spokenText:
      'In twenty twenty-six, megawatts and transformer lead times started governing deployment timelines right alongside parameter counts.',
    visualCue: 'Close-up liquid cooling towers beside heavy electrical switchgear busbars at twilight',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB electrical hum)',
  },
  {
    id: 'clip-27',
    clipLabel: 'CLIP 27',
    orderNumber: 27,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm7-power',
    durationSec: 10,
    spokenText:
      'Infrastructure optimists highlight gains in custom silicon, liquid cooling, and co-located power—arguing AI capital is accelerating overdue grid modernization.',
    visualCue: 'Macro direct-to-chip copper liquid-cooling manifolds mounted onto dense AI accelerator blades',
    musicCue: 'Stem C · 108 BPM · F major (-18dB fluid arpeggio)',
  },
  {
    id: 'clip-28',
    clipLabel: 'CLIP 28',
    orderNumber: 28,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm7-power',
    durationSec: 10,
    spokenText:
      'Meanwhile, utility planners and local ratepayers point to multi-year interconnect queues, hardware backlogs, and intensifying competition for regional baseload power.',
    visualCue: 'Studio Seed · Pragmatic raised eyebrow, sideways nod acknowledging grid friction',
    musicCue: 'Stem C · 108 BPM · D minor (-25dB felt-piano vamp)',
  },
  {
    id: 'clip-29',
    clipLabel: 'CLIP 29',
    orderNumber: 29,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm7-power',
    durationSec: 10,
    spokenText:
      'Scaling intelligence now hinges as much on heavy electrical hardware on the utility pole as attention layers on silicon.',
    visualCue: 'Dusk construction: utility crews guiding massive substation transformer onto concrete pads',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB heavy percussion)',
  },
  {
    id: 'clip-30',
    clipLabel: 'CLIP 30',
    orderNumber: 30,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm7-power',
    durationSec: 10,
    spokenText:
      'That physical grounding earned energy architecture a top-ten slot—and set the stage for physical robotics.',
    visualCue: 'Wide shot of high-voltage transmission lines descending toward a glowing robotics plant',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB kinetic hi-hats)',
  },
  {
    id: 'clip-31',
    clipLabel: 'CLIP 31',
    orderNumber: 31,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm7-power',
    durationSec: 10,
    spokenText:
      'And once AI meets physical constraints in the power grid, watch what happens when it tries to move physical atoms at number six.',
    visualCue: 'Studio Seed · Energized lean forward, hands rotating an invisible physical object mid-air',
    musicCue: 'Stem C · 108 BPM · D Dorian (-24dB agile pluck)',
  },
  {
    id: 'clip-32',
    clipLabel: 'CLIP 32',
    orderNumber: 32,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm6-robotics',
    durationSec: 10,
    spokenText:
      'Number six: world models and narrow robotics. Investment surged into spatial models teaching machines friction, occlusion, and force before touching hardware.',
    visualCue: 'Match-cut wipe: wireframe 3D robotic gripper simulation dissolving into brushed-aluminum arm',
    musicCue: 'Stem C · 108 BPM · D Dorian (-18dB sim-to-real beat)',
  },
  {
    id: 'clip-33',
    clipLabel: 'CLIP 33',
    orderNumber: 33,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm6-robotics',
    durationSec: 10,
    spokenText:
      'Proponents highlight practical sim-to-real gains inside structured warehouses, where tactile sensors and spatial models handle variable items with less brittle coding.',
    visualCue: 'Fulfillment facility: twin articulated robotic arms sorting soft pouches and rigid cartons',
    musicCue: 'Stem C · 108 BPM · D Dorian (-18dB factory groove)',
  },
  {
    id: 'clip-34',
    clipLabel: 'CLIP 34',
    orderNumber: 34,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm6-robotics',
    durationSec: 10,
    spokenText:
      'Still, veteran roboticists keep it blunt: plenty of viral humanoid sizzle reels online still lean on teleoperation, controlled sets, or cherry-picked takes.',
    visualCue: 'Studio Seed · Natural dry chuckle & amused skeptical grin pulling back the curtain',
    musicCue: 'Stem C · 108 BPM · D Dorian (-25dB sparse pizzicato)',
  },
  {
    id: 'clip-35',
    clipLabel: 'CLIP 35',
    orderNumber: 35,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm6-robotics',
    durationSec: 10,
    spokenText:
      'Measurable returns are taking hold inside narrow industrial cells, whereas dependable general-purpose household robots remain a multi-year engineering climb.',
    visualCue: 'Unvarnished robotics lab: bipedal robot stepping carefully over foam obstacles on safety gantry',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB grounded piano)',
  },
  {
    id: 'clip-36',
    clipLabel: 'CLIP 36',
    orderNumber: 36,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm6-robotics',
    durationSec: 10,
    spokenText:
      'Bridging pixels to physical actuators earned number six—even as open-world dexterity remains an unsolved frontier.',
    visualCue: 'Macro robotic fingertips adjusting grip pressure on deformable parcel with force-vector UI',
    musicCue: 'Stem C · 108 BPM · D minor (-18dB clean cadence)',
  },
] as const

const MIDROLL_PROMO_CLIPS: readonly PodcastRawClip[] = [
  {
    id: 'promo-a',
    clipLabel: 'PROMO A',
    orderNumber: null,
    kind: 'promo-avatar',
    audioMode: 'native-avatar',
    chapterId: 'mid-roll-promo',
    durationSec: 10,
    spokenText:
      'Quick thirty-second pause before the top five. Want to produce episodes like this automatically? With SceneFlow Studio, you start an agent and walk away.',
    visualCue: 'Studio Seed · Confident founder smile on "walk away", casual open-hand release gesture',
    musicCue: 'Stem A Promo Lift · 108 BPM · F major (-24dB)',
  },
  {
    id: 'promo-b',
    clipLabel: 'PROMO B',
    orderNumber: null,
    kind: 'promo-broll',
    audioMode: 'cloned-vo',
    chapterId: 'mid-roll-promo',
    durationSec: 10,
    spokenText:
      'Our agents automate everything from concept to master—including scriptwriting, avatar cloning, and concurrent clip generation—rendering entire scenes in parallel while you step away.',
    visualCue: 'Ultra-wide dark studio display: 12 parallel video render tiles generating in glowing emerald sync',
    musicCue: 'Stem A Promo Crest · 108 BPM · F major (-17dB)',
  },
  {
    id: 'promo-c',
    clipLabel: 'PROMO C',
    orderNumber: null,
    kind: 'promo-broll',
    audioMode: 'cloned-vo',
    chapterId: 'mid-roll-promo',
    durationSec: 10,
    spokenText:
      'Automated story, production, and timeline editing—taking your raw idea straight to publish-ready 4K video. Automate your studio today at sceneflowai dot studio.',
    visualCue: 'Multi-track timeline self-assembling into 4K master → SCENEFLOW STUDIO // sceneflowai.studio slate',
    musicCue: 'Stem A→D Tag · 108 BPM · F major → D minor (-17dB)',
  },
] as const

const MAIN_CLIPS_AFTER_MIDROLL: readonly PodcastRawClip[] = [
  {
    id: 'clip-37',
    clipLabel: 'CLIP 37',
    orderNumber: 37,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      'That wraps numbers ten through six. Stepping into the top five, governance, formal proof, and pure reasoning take center stage.',
    visualCue: 'Studio Seed · Resets posture, clean forward hand sweep marking the halfway point',
    musicCue: 'Stem A→D · 108 BPM · D minor (-23dB string swell)',
  },
  {
    id: 'clip-38',
    clipLabel: 'CLIP 38',
    orderNumber: 38,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      'At number five, enterprises and public agencies pushed back against black-box API lock-in—accelerating auditable, open-weight deployments.',
    visualCue: 'Architectural on-premise enterprise compute enclave with frosted glass vault doors',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB chamber strings)',
  },
  {
    id: 'clip-39',
    clipLabel: 'CLIP 39',
    orderNumber: 39,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      'Model procurement shifted from chasing novelty endpoints toward architectural control, inspectability, and sovereign compliance.',
    visualCue: 'Macro internal fiber trunks locking into private air-gapped server rack with emerald indicators',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB clockwork pulse)',
  },
  {
    id: 'clip-40',
    clipLabel: 'CLIP 40',
    orderNumber: 40,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      'Number five: open-weight parity. Throughout twenty twenty-six, inspectable open-weight releases narrowed capability gaps with proprietary APIs across coding and regional languages.',
    visualCue: 'Illuminated glass drafting table: neural schematics inspected under optical loupe',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB glassy plucks)',
  },
  {
    id: 'clip-41',
    clipLabel: 'CLIP 41',
    orderNumber: 41,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      'For hospitals, financial firms, and production studios, running inspectable weights inside your own firewall eases major data-residency and vendor-lock concerns.',
    visualCue: 'Studio Seed · Empathetic nod leaning toward SM7B mic, left palm flat on walnut desk',
    musicCue: 'Stem D · 108 BPM · D minor (-25dB warm cello pad)',
  },
  {
    id: 'clip-42',
    clipLabel: 'CLIP 42',
    orderNumber: 42,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      "On the flip side, infrastructure leads note open weights aren't free—shifting GPU provisioning, red-teaming, and maintenance directly onto internal budgets.",
    visualCue: 'Infrastructure engineers reviewing GPU thermal loads and security patch queues in ops center',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB dark bass)',
  },
  {
    id: 'clip-43',
    clipLabel: 'CLIP 43',
    orderNumber: 43,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      'Most mature teams landed on hybrid stacks—pairing local inspectable models with frontier hosted reasoning where needed.',
    visualCue: 'Dark glass diagram routing between local open-weight racks and encrypted frontier APIs',
    musicCue: 'Stem D · 108 BPM · F major (-18dB dual synth lines)',
  },
  {
    id: 'clip-44',
    clipLabel: 'CLIP 44',
    orderNumber: 44,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm5-open-weights',
    durationSec: 10,
    spokenText:
      'Whether a model is open or hosted, you still hit the core bottleneck at number four: how do you verify a complex answer is actually sound?',
    visualCue: 'Studio Seed · Sharp intellectual focus, slight lean-in with index finger on "verify"',
    musicCue: 'Stem D · 108 BPM · D minor (-24dB clockwork tick)',
  },
  {
    id: 'clip-45',
    clipLabel: 'CLIP 45',
    orderNumber: 45,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm4-formal-proofs',
    durationSec: 10,
    spokenText:
      'Number four: formal proof assistants entering mainstream research. Tools like Lean moved from niche academia into high-assurance math and software workflows.',
    visualCue: 'Dark-studio macro: branching deduction chains snapping into brass and emerald geometric locks',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB precision marimba)',
  },
  {
    id: 'clip-46',
    clipLabel: 'CLIP 46',
    orderNumber: 46,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm4-formal-proofs',
    durationSec: 10,
    spokenText:
      'Unlike language models scoring statistical plausibility, formal proof kernels reject any deduction step that violates strict machine-checkable axioms.',
    visualCue: 'Verification kernel pruning unverified amber branches while locking validated emerald tree',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB neo-classical)',
  },
  {
    id: 'clip-47',
    clipLabel: 'CLIP 47',
    orderNumber: 47,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm4-formal-proofs',
    durationSec: 10,
    spokenText:
      "If a model hands you a fifty-thousand-line argument, you don't want confident prose—you want a deterministic checker confirming every step holds.",
    visualCue: 'Studio Seed · Genuine builder smile, crisp knuckle tap on walnut desk for solidity',
    musicCue: 'Stem D · 108 BPM · D minor (-25dB muted strings)',
  },
  {
    id: 'clip-48',
    clipLabel: 'CLIP 48',
    orderNumber: 48,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm4-formal-proofs',
    durationSec: 10,
    spokenText:
      'Practitioners highlight a catch: formalizing messy real-world specs takes steep effort, and one misstated premise can certify the wrong theorem.',
    visualCue: 'Mathematician beside sunlit chalkboard comparing hand-drawn sketches against formal spec',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB solo piano)',
  },
  {
    id: 'clip-49',
    clipLabel: 'CLIP 49',
    orderNumber: 49,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm4-formal-proofs',
    durationSec: 10,
    spokenText:
      'Even with that friction, formal verifiers supplied the deterministic trust layer automated reasoning needed to scale.',
    visualCue: 'Macro green verification checkmarks cascading rapidly down clean dark-mode compiler log',
    musicCue: 'Stem D · 108 BPM · F major (-18dB bright lift)',
  },
  {
    id: 'clip-50',
    clipLabel: 'CLIP 50',
    orderNumber: 50,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm4-formal-proofs',
    durationSec: 10,
    spokenText:
      'Now pair automated verifiers with hundreds of specialized agents running in parallel—and you arrive at milestone number three.',
    visualCue: 'Studio Seed · Animated energy, spreads both hands outward suggesting parallel branching',
    musicCue: 'Stem D · 108 BPM · D minor (-23dB stereo crescendo)',
  },
  {
    id: 'clip-51',
    clipLabel: 'CLIP 51',
    orderNumber: 51,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm3-agent-swarms',
    durationSec: 10,
    spokenText:
      'Number three: multi-agent research swarms. Frontier R&D shifted from single prompt turns toward orchestrated agent clusters running multi-day search loops.',
    visualCue: 'Dark-field data viz: hundreds of luminous filaments exploring 3D search trees in parallel',
    musicCue: 'Stem D · 108 BPM · D minor (-17dB wide stereo swarm)',
  },
  {
    id: 'clip-52',
    clipLabel: 'CLIP 52',
    orderNumber: 52,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm3-agent-swarms',
    durationSec: 10,
    spokenText:
      'Proponents show how splitting roles—proposing hypotheses, writing tests, and attacking edge cases—uncovers solutions across massive codebases that solo prompts miss.',
    visualCue: 'Isometric pipeline: Generator, Critic, Simulator & Verifier nodes exchanging glowing packets',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB 4-part motif)',
  },
  {
    id: 'clip-53',
    clipLabel: 'CLIP 53',
    orderNumber: 53,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm3-agent-swarms',
    durationSec: 10,
    spokenText:
      "Here's the catch engineering leads learned fast: without hard checks, agent swarms can compound subtle errors at ten times the compute bill.",
    visualCue: 'Studio Seed · Cautionary raised eyebrow, subtle palm-down "pump the brakes" gesture',
    musicCue: 'Stem D · 108 BPM · D minor (-25dB stripped bass)',
  },
  {
    id: 'clip-54',
    clipLabel: 'CLIP 54',
    orderNumber: 54,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm3-agent-swarms',
    durationSec: 10,
    spokenText:
      'Without strict evaluation harnesses and spend caps, multi-agent handoffs quietly drift off target across long autonomous runs.',
    visualCue: 'Runaway amber feedback loops halted sharply as a crisp cyan evaluation gate drops in',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB disciplined snap)',
  },
  {
    id: 'clip-55',
    clipLabel: 'CLIP 55',
    orderNumber: 55,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm3-agent-swarms',
    durationSec: 10,
    spokenText:
      "That reality turned human orchestration and test architecture into two of twenty twenty-six's highest-leverage engineering disciplines.",
    visualCue: 'Lead architect reviewing convergence telemetry on wide studio display, pausing errant branch',
    musicCue: 'Stem D→B · 108 BPM · D Dorian (-18dB warm strings)',
  },
  {
    id: 'clip-56',
    clipLabel: 'CLIP 56',
    orderNumber: 56,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm3-agent-swarms',
    durationSec: 10,
    spokenText:
      'And nowhere do strict verification guardrails carry deeper human stakes than milestone number two: clinical and precision medicine.',
    visualCue: 'Studio Seed · Softened earnest gravity, sincere gaze acknowledging human stakes',
    musicCue: 'Stem B · 108 BPM · F major (-25dB chamber cello)',
  },
  {
    id: 'clip-57',
    clipLabel: 'CLIP 57',
    orderNumber: 57,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm2-medicine',
    durationSec: 10,
    spokenText:
      'Number two: multimodal clinical stratification. Models combining pathology slides, longitudinal records, and biomarkers helped flag rare subtypes and narrow trial cohorts.',
    visualCue: 'Calm hospital diagnostic screen aligning imaging slices, genomic markers & lab curves',
    musicCue: 'Stem B · 108 BPM · F major (-18dB luminous piano)',
  },
  {
    id: 'clip-58',
    clipLabel: 'CLIP 58',
    orderNumber: 58,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm2-medicine',
    durationSec: 10,
    spokenText:
      'Medical researchers highlight earlier risk triage that can shorten diagnostic odysseys and spare patients ineffective trial regimens.',
    visualCue: 'Scattered biomarker data organizing into color-coded therapeutic response clusters',
    musicCue: 'Stem B · 108 BPM · F major (-18dB glass harp swell)',
  },
  {
    id: 'clip-59',
    clipLabel: 'CLIP 59',
    orderNumber: 59,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm2-medicine',
    durationSec: 10,
    spokenText:
      'At the same time, clinicians and regulators stress that speed means little without auditability, dataset fairness, and clear bedside accountability.',
    visualCue: 'Studio Seed · Composed serious demeanor, slow nod, hands loosely clasped on walnut desk',
    musicCue: 'Stem B · 108 BPM · D minor (-25dB reflective drone)',
  },
  {
    id: 'clip-60',
    clipLabel: 'CLIP 60',
    orderNumber: 60,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm2-medicine',
    durationSec: 10,
    spokenText:
      'Skeptics warn opaque confidence scores and population blind spots still constrain autonomous calls—keeping human physicians firmly in command.',
    visualCue: 'Two physicians reviewing a diagnostic tablet, pointing directly to underlying source scan',
    musicCue: 'Stem B · 108 BPM · D minor (-18dB measured strings)',
  },
  {
    id: 'clip-61',
    clipLabel: 'CLIP 61',
    orderNumber: 61,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm2-medicine',
    durationSec: 10,
    spokenText:
      'Where audit trails stay transparent, supervised clinical AI is steadily earning trust across translational medicine.',
    visualCue: 'Clinical audit console linking diagnostic flags back to raw cellular slide regions',
    musicCue: 'Stem B→D · 108 BPM · D minor (-18dB sub-harmonic)',
  },
  {
    id: 'clip-62',
    clipLabel: 'CLIP 62',
    orderNumber: 62,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm2-medicine',
    durationSec: 10,
    spokenText:
      "Which brings us to number one—the milestone where machine reasoning didn't just assist human specialists, it stretched past easy human comprehension.",
    visualCue: 'Studio Seed · Dramatic half-beat pause, leans closer to SM7B mic with quiet awe',
    musicCue: 'Stem D · 108 BPM · D minor (-23dB hushed build)',
  },
  {
    id: 'clip-63',
    clipLabel: 'CLIP 63',
    orderNumber: 63,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'Number one: AI-driven mathematics and the verification reckoning. Reasoning systems generated novel proofs and counterexamples on open problems, earning landmark scientific recognition.',
    visualCue: 'Monumental dark space: luminous geometric manifolds and prime lattices unfolding mid-air',
    musicCue: 'Stem D Peak · 108 BPM · D minor (-17dB grand strings)',
  },
  {
    id: 'clip-64',
    clipLabel: 'CLIP 64',
    orderNumber: 64,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'For years, critics argued neural models merely remixed familiar text. Twenty twenty-six challenged that consensus across vast combinatorial search spaces.',
    visualCue: 'Chalk equations on slate morphing into millions of cascading digital proof nodes',
    musicCue: 'Stem D Peak · 108 BPM · D minor (-18dB minimalist pulse)',
  },
  {
    id: 'clip-65',
    clipLabel: 'CLIP 65',
    orderNumber: 65,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'Supporters call this a telescope for pure reason—uncovering counterexamples and intermediate lemmas that stalled top mathematicians for years.',
    visualCue: 'Studio Seed · Opens both hands in genuine amazement, subtle head shake at the scale',
    musicCue: 'Stem D · 108 BPM · D Dorian (-24dB shimmering strings)',
  },
  {
    id: 'clip-66',
    clipLabel: 'CLIP 66',
    orderNumber: 66,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'Yet prominent mathematicians raised a profound concern: several machine-generated arguments span millions of opaque steps—so-called galactic proofs.',
    visualCue: 'University library table: thick stack of printed proof pages beside laptop under warm lamp',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB solo cello)',
  },
  {
    id: 'clip-67',
    clipLabel: 'CLIP 67',
    orderNumber: 67,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'When arguments grow that dense, peer reviewers face protracted verification bottlenecks and struggle to extract human intuition.',
    visualCue: 'Macro pan zooming out across dense formal proof trees into starry mathematical constellation',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB cosmic pads)',
  },
  {
    id: 'clip-68',
    clipLabel: 'CLIP 68',
    orderNumber: 68,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      "Think about that split: for centuries, proving a theorem and understanding why it's true were almost inseparable. Now those two paths are diverging.",
    visualCue: 'Studio Seed · Both palms resting steadily on walnut desk, intense reflective eye contact',
    musicCue: 'Stem D · 108 BPM · D minor (-25dB sparse felt piano)',
  },
  {
    id: 'clip-69',
    clipLabel: 'CLIP 69',
    orderNumber: 69,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'Proponents trust formal verifiers to bridge that gap; skeptics warn science loses direction when answers outrun human comprehension.',
    visualCue: 'Dual frame: automated proof lattice on left mirroring hand-drawn geometric sketches on right',
    musicCue: 'Stem D · 108 BPM · Modal (-18dB piano + glass synth)',
  },
  {
    id: 'clip-70',
    clipLabel: 'CLIP 70',
    orderNumber: 70,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'That unresolved tension makes AI-driven mathematics the defining intellectual milestone of twenty twenty-six.',
    visualCue: 'Slow camera pull-back from luminous mathematical manifold on dark plinth',
    musicCue: 'Stem D · 108 BPM · D major (-17dB resonant cadence)',
  },
  {
    id: 'clip-71',
    clipLabel: 'CLIP 71',
    orderNumber: 71,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      "Ten milestones—each pairing extraordinary new reach with hard verification or physical trade-offs. Now let's look ahead to twenty twenty-seven.",
    visualCue: 'Studio Seed · Sits back slightly, calm breath, appreciative nod pivoting forward',
    musicCue: 'Stem A Return · 108 BPM · D minor (-24dB fresh pulse)',
  },
  {
    id: 'clip-72',
    clipLabel: 'CLIP 72',
    orderNumber: 72,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'm1-mathematics',
    durationSec: 10,
    spokenText:
      'As research breakthroughs collide with enterprise budgets, three operational shifts are taking center stage for twenty twenty-seven.',
    visualCue: 'Editorial chapter slate: frosted glass card "OUTLOOK // 2027" sliding into sharp focus',
    musicCue: 'Stem A+D · 108 BPM · D Dorian (-17dB bumper)',
  },
  {
    id: 'clip-73',
    clipLabel: 'CLIP 73',
    orderNumber: 73,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'First up in twenty twenty-seven: the end of pilot theater. Boards are retiring novelty demos and asking directly for audited P&L impact.',
    visualCue: 'Studio Seed · Crisp CEO/strategist posture, raises one finger cleanly with confidence',
    musicCue: 'Stem D · 108 BPM · D Dorian (-24dB executive groove)',
  },
  {
    id: 'clip-74',
    clipLabel: 'CLIP 74',
    orderNumber: 74,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'Enterprise CFOs are pressing teams for unified data pipelines, predictable inference unit economics, and measurable workflow cycle-time gains.',
    visualCue: 'Executive display transitioning from vanity pilot meters to unit-margin & ledger curves',
    musicCue: 'Stem D · 108 BPM · D Dorian (-18dB Rhodes stabs)',
  },
  {
    id: 'clip-75',
    clipLabel: 'CLIP 75',
    orderNumber: 75,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'Bulls expect strong productivity gains where data is unified; skeptics expect sharp budget cuts wherever AI stayed a siloed science project.',
    visualCue: 'Studio Seed · Seasoned founder conviction, slight wry smile on "science project"',
    musicCue: 'Stem D · 108 BPM · D Dorian (-25dB understated bed)',
  },
  {
    id: 'clip-76',
    clipLabel: 'CLIP 76',
    orderNumber: 76,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'Shift number two: role rebundling. Organizations are folding narrow execution tasks into broader roles centered on system design, taste, and verification.',
    visualCue: 'Motion-graphic overlay: fragmented task boxes merging into cross-functional ownership rings',
    musicCue: 'Stem D · 108 BPM · F major (-18dB unified motif)',
  },
  {
    id: 'clip-77',
    clipLabel: 'CLIP 77',
    orderNumber: 77,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'Founders argue lean teams can now ship studio-caliber production once reserved for giants by orchestrating specialized generative pipelines.',
    visualCue: 'Creative-tech bay: producer directing multi-stream AI storyboards & waveforms by hand',
    musicCue: 'Stem D · 108 BPM · F major (-18dB studio groove)',
  },
  {
    id: 'clip-78',
    clipLabel: 'CLIP 78',
    orderNumber: 78,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'Labor researchers caution that automating routine junior tasks forces companies to rethink how entry-level talent builds deep domain judgment.',
    visualCue: 'Mentor and junior engineer reviewing automated code-verification diffs side by side',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB reflective piano)',
  },
  {
    id: 'clip-79',
    clipLabel: 'CLIP 79',
    orderNumber: 79,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'That connects directly to shift number three for twenty twenty-seven: verifiable agent boundaries and operational resilience by design.',
    visualCue: 'Studio Seed · Sincere intensity, crisp index-finger desk tap on "resilience"',
    musicCue: 'Stem D · 108 BPM · D minor (-24dB focused pulse)',
  },
  {
    id: 'clip-80',
    clipLabel: 'CLIP 80',
    orderNumber: 80,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'As software agents transact across company boundaries, teams are prioritizing permission sandboxes, provenance logs, and deterministic circuit breakers.',
    visualCue: 'Multi-agent workflows passing cryptographic checkpoints; unverified calls quarantined',
    musicCue: 'Stem D · 108 BPM · D minor (-18dB staccato grid)',
  },
  {
    id: 'clip-81',
    clipLabel: 'CLIP 81',
    orderNumber: 81,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'Advocates see a fault-tolerant hybrid stack maturing, while legal analysts note cross-vendor liability rules will likely trail deployment.',
    visualCue: 'Hybrid-cloud split routing loads smoothly between frontier APIs and local open-weight racks',
    musicCue: 'Stem D · 108 BPM · D Dorian (-18dB cello + synth)',
  },
  {
    id: 'clip-82',
    clipLabel: 'CLIP 82',
    orderNumber: 82,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'outlook-2027',
    durationSec: 10,
    spokenText:
      'Designing workflows that survive upstream outages gracefully is rapidly becoming table stakes for serious operators.',
    visualCue: 'Control-room dashboard switching cleanly to local backup weights during cloud spike',
    musicCue: 'Stem D→A · 108 BPM · F major (-18dB warm swell)',
  },
  {
    id: 'clip-83',
    clipLabel: 'CLIP 83',
    orderNumber: 83,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'behind-architecture',
    durationSec: 10,
    spokenText:
      'At SceneFlow, that synthesis is why we build: giving storytellers fast generative pipelines while keeping human creative direction squarely in charge.',
    visualCue: 'Studio Seed · Authentic builder pride, relaxed gesture toward studio on "SceneFlow"',
    musicCue: 'Stem A · 108 BPM · F major (-24dB signature theme)',
  },
  {
    id: 'clip-84',
    clipLabel: 'CLIP 84',
    orderNumber: 84,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'behind-architecture',
    durationSec: 10,
    spokenText:
      'Even this episode uses that architecture—combining ten-second native studio avatar shots with ten-second Google Flow illustrations and matched voice synthesis.',
    visualCue: 'AI media timeline: 10s avatar host blocks, 10s Flow visual clips & cloned VO snapping to grid',
    musicCue: 'Stem A · 108 BPM · F major (-18dB creator beat)',
  },
  {
    id: 'clip-85',
    clipLabel: 'CLIP 85',
    orderNumber: 85,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'behind-architecture',
    durationSec: 10,
    spokenText:
      'Tight modular clips keep visual continuity sharp while letting human editors control pacing, evidence, and narrative tone.',
    visualCue: 'Color-graded storyboard canvas aligning emotion tags, music cues & continuity wardrobe refs',
    musicCue: 'Stem A · 108 BPM · F major (-18dB polyphonic groove)',
  },
  {
    id: 'clip-86',
    clipLabel: 'CLIP 86',
    orderNumber: 86,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'recap-signoff',
    durationSec: 10,
    spokenText:
      'Every milestone we explored today carries compelling evidence on both sides—unprecedented capability right alongside hard verification and physical limits.',
    visualCue: 'Studio Seed · Inviting head tilt, warm open-palm gesture toward camera',
    musicCue: 'Stem A · 108 BPM · D Dorian (-24dB warm pad)',
  },
  {
    id: 'clip-87',
    clipLabel: 'CLIP 87',
    orderNumber: 87,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'recap-signoff',
    durationSec: 10,
    spokenText:
      'From wet-lab enzymes and substation megawatts to industrial robotics, physical reality remains the ultimate proving ground.',
    visualCue: 'Recap mosaic pt. 1: five glass tiles (enzymes, satellites, cyber, grid, robotics)',
    musicCue: 'Stem A+D Finale · 108 BPM · D Dorian (-17dB strings)',
  },
  {
    id: 'clip-88',
    clipLabel: 'CLIP 88',
    orderNumber: 88,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'recap-signoff',
    durationSec: 10,
    spokenText:
      'And across open weights, research swarms, medicine, and mathematics, verification will likely separate durable breakthroughs from noise.',
    visualCue: 'Recap mosaic pt. 2: five glass tiles (open weights, Lean, swarms, medicine, math)',
    musicCue: 'Stem A+D Finale · 108 BPM · F major (-17dB crest)',
  },
  {
    id: 'clip-89',
    clipLabel: 'CLIP 89',
    orderNumber: 89,
    kind: 'avatar',
    audioMode: 'native-avatar',
    chapterId: 'recap-signoff',
    durationSec: 10,
    spokenText:
      "I'm Brian Anderson. Share where you stand in the comments, explore our workflow at SceneFlow AI dot studio, and I'll catch you next episode.",
    visualCue: 'Studio Seed · Warm appreciative sign-off smile, slight nod, comfortable eye contact',
    musicCue: 'Stem A Outro · 108 BPM · F major (-23dB → -16dB)',
  },
  {
    id: 'clip-90',
    clipLabel: 'CLIP 90',
    orderNumber: 90,
    kind: 'broll',
    audioMode: 'cloned-vo',
    chapterId: 'recap-signoff',
    durationSec: 10,
    spokenText:
      'Thanks for watching the SceneFlow Podcast. Visit sceneflowai dot studio—and decide for yourself where the frontier heads next.',
    visualCue: 'Broadcast end-slate: cyan/amber waveform under SCENEFLOW PODCAST // sceneflowai.studio',
    musicCue: 'Stem A Outro Tag · 108 BPM · D major warm fade-out',
  },
] as const

export function formatPodcastTimestamp(seconds: number): string {
  const safe = Math.max(0, Math.floor(Number.isFinite(seconds) ? seconds : 0))
  const mins = Math.floor(safe / 60)
  const secs = safe % 60
  return `${mins}:${String(secs).padStart(2, '0')}`
}

function formatVttTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0)
  const hrs = Math.floor(safe / 3600)
  const mins = Math.floor((safe % 3600) / 60)
  const secs = Math.floor(safe % 60)
  const ms = Math.round((safe - Math.floor(safe)) * 1000)
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(ms).padStart(3, '0')}`
}

export interface FounderPodcastTimeline {
  includesMidRollPromo: boolean
  totalDurationSec: number
  clips: readonly PodcastTimelineClip[]
  chapters: readonly PodcastTimelineChapter[]
  proofJumps: readonly PodcastProofJump[]
  stats: {
    totalClips: number
    avatarClips: number
    brollClips: number
    chapterCount: number
  }
}

export function buildFounderPodcastTimeline(options?: {
  includesMidRollPromo?: boolean
  actualDurationSec?: number
}): FounderPodcastTimeline {
  const includesMidRollPromo = Boolean(options?.includesMidRollPromo)
  const rawClips: readonly PodcastRawClip[] = includesMidRollPromo
    ? [...MAIN_CLIPS_BEFORE_MIDROLL, ...MIDROLL_PROMO_CLIPS, ...MAIN_CLIPS_AFTER_MIDROLL]
    : [...MAIN_CLIPS_BEFORE_MIDROLL, ...MAIN_CLIPS_AFTER_MIDROLL]

  const scriptedDurationSec = rawClips.reduce((sum, c) => sum + c.durationSec, 0)
  const scale =
    options?.actualDurationSec &&
    options.actualDurationSec > 60 &&
    Math.abs(options.actualDurationSec - scriptedDurationSec) > 1.5
      ? options.actualDurationSec / scriptedDurationSec
      : 1

  let cursor = 0
  const clips: PodcastTimelineClip[] = rawClips.map((raw, index) => {
    const dur = raw.durationSec * scale
    const startSec = Number(cursor.toFixed(2))
    const endSec = Number((cursor + dur).toFixed(2))
    cursor += dur
    return {
      ...raw,
      index,
      startSec,
      endSec,
    }
  })

  const totalDurationSec = Number(
    (options?.actualDurationSec && options.actualDurationSec > 60
      ? options.actualDurationSec
      : scriptedDurationSec
    ).toFixed(2)
  )

  const activeChapterSpecs = PODCAST_CHAPTER_SPECS.filter(
    (spec) => includesMidRollPromo || !spec.isMidRoll
  )

  const chapters: PodcastTimelineChapter[] = activeChapterSpecs.map((spec, idx) => {
    const chapterClips = clips.filter((c) => c.chapterId === spec.id)
    const startSec = chapterClips[0]?.startSec ?? 0
    const endSec = chapterClips[chapterClips.length - 1]?.endSec ?? startSec
    const avatarClipCount = chapterClips.filter(
      (c) => c.kind === 'avatar' || c.kind === 'promo-avatar'
    ).length
    const brollClipCount = chapterClips.length - avatarClipCount
    return {
      ...spec,
      order: idx + 1,
      startSec,
      endSec,
      durationSec: Number(Math.max(0, endSec - startSec).toFixed(2)),
      clipCount: chapterClips.length,
      avatarClipCount,
      brollClipCount,
    }
  })

  const byId = new Map(clips.map((c) => [c.id, c]))
  const jumpCandidates: Array<{
    id: string
    label: string
    shortBadge: string
    description: string
    clipId: string
    accent: PodcastChapterAccent
  }> = [
    {
      id: 'cold-open',
      label: 'Face & Voice Lock',
      shortBadge: 'Avatar Open',
      description: 'Clip 01 · Instant founder likeness & studio mic framing',
      clipId: 'clip-01',
      accent: 'cyan',
    },
    {
      id: 'natural-chuckle',
      label: 'Natural Chuckle',
      shortBadge: 'Micro-Expression',
      description: 'Clip 34 · Dry humor, wry grin & realistic jaw cadence',
      clipId: 'clip-34',
      accent: 'violet',
    },
    ...(includesMidRollPromo
      ? [
          {
            id: 'mid-roll',
            label: '30s Studio Mid-Roll',
            shortBadge: 'Mid-Roll Ad',
            description: 'Promo A–C · Autonomous multi-agent studio break',
            clipId: 'promo-a',
            accent: 'amber' as const,
          },
        ]
      : [
          {
            id: 'founder-candor',
            label: 'Voice Match Cut',
            shortBadge: 'Avatar → VO',
            description: 'Clip 04 · Hear Native Avatar cut seamlessly into Cloned VO',
            clipId: 'clip-04',
            accent: 'amber' as const,
          },
        ]),
    {
      id: 'math-climax',
      label: '#1 Math Climax',
      shortBadge: 'Dramatic Pause',
      description: 'Clip 62 · Hushed gravitas & deliberate pacing restraint',
      clipId: 'clip-62',
      accent: 'indigo',
    },
    {
      id: 'behind-architecture',
      label: 'How This Was Made',
      shortBadge: 'Behind Episode',
      description: 'Clips 83–85 · Brian explains the 10s Avatar + Flow + Cloned VO stack',
      clipId: 'clip-83',
      accent: 'emerald',
    },
  ]

  const proofJumps: PodcastProofJump[] = jumpCandidates
    .map((candidate) => {
      const clip = byId.get(candidate.clipId)
      if (!clip) return null
      return {
        ...candidate,
        startSec: clip.startSec,
      }
    })
    .filter((item): item is PodcastProofJump => Boolean(item))

  const avatarClips = clips.filter(
    (c) => c.kind === 'avatar' || c.kind === 'promo-avatar'
  ).length

  return {
    includesMidRollPromo,
    totalDurationSec,
    clips,
    chapters,
    proofJumps,
    stats: {
      totalClips: clips.length,
      avatarClips,
      brollClips: clips.length - avatarClips,
      chapterCount: chapters.length,
    },
  }
}

export function findActivePodcastClip(
  clips: readonly PodcastTimelineClip[],
  currentSec: number
): PodcastTimelineClip | undefined {
  if (clips.length === 0) return undefined
  for (let i = clips.length - 1; i >= 0; i--) {
    if (currentSec >= clips[i].startSec - 0.1) {
      return clips[i]
    }
  }
  return clips[0]
}

export function findActivePodcastChapter(
  chapters: readonly PodcastTimelineChapter[],
  currentSec: number
): PodcastTimelineChapter | undefined {
  if (chapters.length === 0) return undefined
  for (let i = chapters.length - 1; i >= 0; i--) {
    if (currentSec >= chapters[i].startSec - 0.15) {
      return chapters[i]
    }
  }
  return chapters[0]
}

export interface PodcastPromoClip {
  id: string
  clipLabel: string
  startSec: number
  endSec: number
  spokenText: string
}

/**
 * Canonical 5-clip (50s) script for the 9:16 Vertical YouTube Shorts Promo
 * of SceneFlow Podcast Episode 1. Powers English + 6-language dubbed audio
 * and synced WebVTT captions.
 */
export const FOUNDER_PODCAST_PROMO_CLIPS: readonly PodcastPromoClip[] = [
  {
    id: 'promo-short-01',
    clipLabel: 'PROMO 01',
    startSec: 0,
    endSec: 10,
    spokenText:
      "2026 didn't just upgrade AI—it cracked the ceiling on machine reasoning. From de novo enzymes to proofs humans can barely read.",
  },
  {
    id: 'promo-short-02',
    clipLabel: 'PROMO 02',
    startSec: 10,
    endSec: 20,
    spokenText:
      'In this episode, we count down the top ten AI milestones—and put every single breakthrough next to what the skeptics are flagging.',
  },
  {
    id: 'promo-short-03',
    clipLabel: 'PROMO 03',
    startSec: 20,
    endSec: 30,
    spokenText:
      'At number one: AI-driven mathematics. Models produced novel proofs spanning millions of steps—forcing science to separate proving a theorem from understanding it.',
  },
  {
    id: 'promo-short-04',
    clipLabel: 'PROMO 04',
    startSec: 30,
    endSec: 40,
    spokenText:
      'Then we map out 2027: the end of pilot theater, role rebundling, and why verifiable agent boundaries are becoming table stakes.',
  },
  {
    id: 'promo-short-05',
    clipLabel: 'PROMO 05',
    startSec: 40,
    endSec: 50,
    spokenText:
      'No hype—just capabilities, receipts, and real constraints. Watch the full episode of the SceneFlow Podcast now, and explore our workflow at sceneflowai.studio.',
  },
] as const

export function generatePodcastWebVtt(options?: {
  includesMidRollPromo?: boolean
  actualDurationSec?: number
  spokenTextByClipId?: Record<string, string>
}): string {
  const timeline = buildFounderPodcastTimeline(options)
  const lines: string[] = ['WEBVTT', '']
  for (const clip of timeline.clips) {
    const start = formatVttTimestamp(clip.startSec + 0.15)
    const end = formatVttTimestamp(Math.max(clip.startSec + 1, clip.endSec - 0.35))
    const text = options?.spokenTextByClipId?.[clip.id]?.trim() || clip.spokenText
    lines.push(`${clip.clipLabel}`)
    lines.push(`${start} --> ${end}`)
    lines.push(text)
    lines.push('')
  }
  return lines.join('\n')
}

export function generatePromoWebVtt(options?: {
  spokenTextByClipId?: Record<string, string>
}): string {
  const lines: string[] = ['WEBVTT', '']
  for (const clip of FOUNDER_PODCAST_PROMO_CLIPS) {
    const start = formatVttTimestamp(clip.startSec + 0.15)
    const end = formatVttTimestamp(Math.max(clip.startSec + 1, clip.endSec - 0.25))
    const text = options?.spokenTextByClipId?.[clip.id]?.trim() || clip.spokenText
    lines.push(`${clip.clipLabel}`)
    lines.push(`${start} --> ${end}`)
    lines.push(text)
    lines.push('')
  }
  return lines.join('\n')
}

export function generateYoutubeChaptersText(options?: {
  includesMidRollPromo?: boolean
  actualDurationSec?: number
}): string {
  const timeline = buildFounderPodcastTimeline(options)
  return timeline.chapters
    .map((ch) => `${formatPodcastTimestamp(ch.startSec)} ${ch.title}`)
    .join('\n')
}
