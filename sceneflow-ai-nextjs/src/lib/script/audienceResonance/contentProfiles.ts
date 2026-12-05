/**
 * Format- and Vertical-Aware Analysis Profiles for Production Stage Audience Resonance.
 *
 * Ensures the Production AR model understands *what* it is analyzing (e.g.,
 * Cinematic Drama vs. Multi-Module Training vs. Video Memoir vs. Documentary vs.
 * Podcast vs. Commercial vs. Real Estate Tour) and scores scenes + cross-script
 * synthesis against domain-accurate criteria rather than grading every project
 * as a fictional Hollywood three-act screenplay.
 */

import {
  isRealEstateGenreOrText,
  resolveContentIntent,
  type ContentIntent,
} from '@/lib/content/contentIntent'

export type ProductionProfileId =
  | 'cinematic_drama'
  | 'animated_comedy'
  | 'documentary'
  | 'training_education'
  | 'video_memoir'
  | 'creator_podcast'
  | 'commercial_demo'
  | 'real_estate_tour'

export interface ProfileCategorySpec {
  name: string
  weight: number
  description: string
}

export interface SceneMetricSemantics {
  storyWeight: string
  pacing: string
  tension: string
  characterDevelopment: string
  visualPotential: string
}

export interface ProductionAnalysisProfile {
  id: ProductionProfileId
  label: string
  contentIntent: ContentIntent
  /** True when voiceover / host narration is native to the format and must NOT trigger the fiction Show-vs-Tell auto-cap. */
  exemptFromShowVsTellCap: boolean
  sceneAnalystPersona: string
  sceneGuardrail: string
  sceneMetricSemantics: SceneMetricSemantics
  synthesisPersona: string
  synthesisGuardrail: string
  categories: readonly ProfileCategorySpec[]
  calibrationNotes: string
  targetDemographicHint: string
  emotionalImpactHint: string
}

export const PRODUCTION_ANALYSIS_PROFILES: Record<ProductionProfileId, ProductionAnalysisProfile> = {
  cinematic_drama: {
    id: 'cinematic_drama',
    label: 'Cinematic Drama & Narrative Fiction',
    contentIntent: 'fiction',
    exemptFromShowVsTellCap: false,
    sceneAnalystPersona:
      'You are an expert narrative screenplay analyst scoring individual scenes of a CINEMATIC DRAMA / FICTION SCRIPT against a calibrated craft rubric.',
    sceneGuardrail:
      'Evaluate dramatic turn, character motivation, subtext, visual storytelling, and scene-to-scene momentum. Avoid recommending omniscient voiceover unless the Blueprint defines a Narrator.',
    sceneMetricSemantics: {
      storyWeight: 'Narrative importance: climax or major turning point 80-100, standard scene 40-70, brief transition 10-30.',
      pacing: 'Scene rhythm, dialogue density, and beat escalation (slow | moderate | fast).',
      tension: 'Dramatic conflict, stakes, and subtextual friction (low | medium | high).',
      characterDevelopment: 'Character reveals, choices under pressure, and arc progression (minimal | moderate | strong).',
      visualPotential: 'Cinematographic staging, visual metaphors, and show-dont-tell imagery (low | medium | high).',
    },
    synthesisPersona:
      'You are a veteran screenplay development executive producing a script-level Audience Resonance verdict for a CINEMATIC DRAMA / FICTION SCRIPT.',
    synthesisGuardrail:
      'Focus on cross-scene dramatic architecture: setup/payoff coherence, act turns, character arcs, subtext, visual storytelling, and emotional escalation.',
    categories: [
      { name: 'Dialogue Subtext', weight: 20, description: 'Do characters speak with distinct voices and subtext rather than on-the-nose exposition?' },
      { name: 'Structural Integrity', weight: 20, description: 'Do act turns, setups, payoffs, and scene causality hold together across the full script?' },
      { name: 'Emotional Arc', weight: 20, description: 'Is the emotional journey earned, escalating cleanly to a resonant payoff?' },
      { name: 'Visual Storytelling', weight: 15, description: 'Does the script communicate meaning through action, framing, and imagery?' },
      { name: 'Pacing & Rhythm', weight: 15, description: 'Does the script breathe with varied scene durations and sustained momentum?' },
      { name: 'Show vs Tell Ratio', weight: 10, description: 'Is the story dramatized visually rather than over-explained through narration?' },
    ],
    calibrationNotes:
      '90-100: Exceptional, production-ready screenplay. 80-89: Very strong craft with targeted polish opportunities. 75-79: Solid draft with identifiable structural or subtext gaps. 65-74: Developing draft with clear craft issues. Below 65: Needs structural rework.',
    targetDemographicHint: 'Primary film/series audience segment',
    emotionalImpactHint: 'Expected emotional journey and dramatic takeaway',
  },

  animated_comedy: {
    id: 'animated_comedy',
    label: 'Animated Series & Comedy',
    contentIntent: 'fiction',
    exemptFromShowVsTellCap: false,
    sceneAnalystPersona:
      'You are an expert animation showrunner and comedy script analyst scoring individual scenes of an ANIMATED / COMEDY PRODUCTION.',
    sceneGuardrail:
      'Evaluate comedic timing, escalation of absurd or character-driven gags, visual comedy unique to animation, distinct character voices, and episodic energy. Do NOT force grim prestige-drama angst onto light or stylized animation.',
    sceneMetricSemantics: {
      storyWeight: 'Episode importance: centerpiece set-piece or comic climax 80-100, main beat 40-70, quick gag/transition 10-30.',
      pacing: 'Comedic timing, snap of exchanges, and visual beat rhythm (slow | moderate | fast).',
      tension: 'Comedic stakes, escalating chaos, or playful conflict (low | medium | high).',
      characterDevelopment: 'Expressive character quirks, comic chemistry, and heart (minimal | moderate | strong).',
      visualPotential: 'Animation-worthy sight gags, expressive staging, and stylized action (low | medium | high).',
    },
    synthesisPersona:
      'You are an animation showrunner and comedy story editor producing a script-level Audience Resonance verdict for an ANIMATED / COMEDY PRODUCTION.',
    synthesisGuardrail:
      'Judge humor density, visual gag payoff, character chemistry, heart, and episodic pacing rather than live-action melodrama.',
    categories: [
      { name: 'Comedic Timing & Wit', weight: 25, description: 'Do jokes, callbacks, and character banter land cleanly without dragging?' },
      { name: 'Visual Comedy & World Craft', weight: 20, description: 'Does the script leverage animation with expressive sight gags and imaginative visuals?' },
      { name: 'Character Chemistry & Voice', weight: 20, description: 'Are characters immediately distinct, endearing, and fun to spend an episode with?' },
      { name: 'Episodic Structure & Escalation', weight: 15, description: 'Does the premise escalate cleanly from hook to comic climax and button?' },
      { name: 'Pacing & Energy', weight: 10, description: 'Does the rhythm stay snappy with strong transitions between beats?' },
      { name: 'Heart & Audience Appeal', weight: 10, description: 'Is there genuine warmth and replayable appeal for the target age/audience?' },
    ],
    calibrationNotes:
      '90-100: Broadcast/streaming-ready episode with sharp jokes and strong visual comedy. 80-89: Very fun and engaging with minor punch-up opportunities. 75-79: Solid premise with uneven gag density or pacing. 65-74: Developing draft needing sharper setups and visual gags. Below 65: Needs comedic and structural rework.',
    targetDemographicHint: 'Target viewer age group and animation/comedy fan segment',
    emotionalImpactHint: 'Expected laughs, delight, and character attachment',
  },

  training_education: {
    id: 'training_education',
    label: 'Multi-Module Training & Education',
    contentIntent: 'informational',
    exemptFromShowVsTellCap: true,
    sceneAnalystPersona:
      'You are a senior instructional designer and corporate/educational video producer scoring individual lesson segments of a TRAINING / EDUCATIONAL VIDEO (NOT a fictional screenplay).',
    sceneGuardrail:
      'CRITICAL GUARDRAIL (TRAINING / EDUCATION): Do NOT critique for fictional screenplay subtext, dramatic antagonists, plot twists, or "too much telling/narration". Direct instructor narration, clear step-by-step explanation, on-screen callouts, and structured repetition are ESSENTIAL strengths in training content. Evaluate instructional clarity, cognitive load, concrete demonstrations, visual reinforcement, and learner retention.',
    sceneMetricSemantics: {
      storyWeight: 'Instructional importance: core skill demonstration or key takeaway 80-100, supporting example 40-70, brief intro/transition 10-30.',
      pacing: 'Cognitive pacing: enough breathing room to absorb steps without dragging or rushing (slow | moderate | fast).',
      tension: 'Learner curiosity & stakes: does the segment motivate WHY this skill/rule matters? (low | medium | high).',
      characterDevelopment: 'Instructor credibility, warmth, and learner-relatable scenario framing (minimal | moderate | strong).',
      visualPotential: 'Visual reinforcement: diagrams, demos, screen/object callouts, and concrete examples matching voiceover (low | medium | high).',
    },
    synthesisPersona:
      'You are a principal instructional designer and learning-video strategist producing a script-level Audience Resonance verdict for a TRAINING / EDUCATIONAL VIDEO (NOT a fictional screenplay).',
    synthesisGuardrail:
      'CRITICAL GUARDRAIL (TRAINING / EDUCATION): NEVER penalize clear instructor voiceover or direct teaching as "telling instead of showing", and NEVER suggest inventing fictional villains or soap-opera drama. Judge learning-objective alignment, logical scaffolding, practical examples, visual aids, cognitive load, and actionable retention.',
    categories: [
      { name: 'Instructional Clarity & Structure', weight: 25, description: 'Are learning objectives explicit, logically scaffolded, and easy to follow step by step?' },
      { name: 'Practical Examples & Application', weight: 20, description: 'Are concepts grounded in realistic scenarios, demonstrations, or concrete do/don\'t examples?' },
      { name: 'Visual & Demonstration Alignment', weight: 20, description: 'Do on-screen visuals, demos, and callouts reinforce the spoken instruction rather than merely decorating it?' },
      { name: 'Learner Engagement & Pacing', weight: 15, description: 'Is cognitive load well managed with hooks, chunked segments, and engaging rhythm?' },
      { name: 'Instructor Credibility & Tone', weight: 10, description: 'Does the host/narrator sound authoritative, clear, respectful, and appropriate for the learners?' },
      { name: 'Retention & Actionable Takeaway', weight: 10, description: 'Are key takeaways recapped clearly with knowledge checks or clear next steps?' },
    ],
    calibrationNotes:
      '90-100: Publication-ready training module—crystal clear, engaging, and immediately actionable. 80-89: Strong instructional flow with minor visual or recap polish. 75-79: Clear core content but needs tighter chunking, better examples, or stronger visual reinforcement. 65-74: Dense or loosely structured; learners may lose focus. Below 65: Needs instructional redesign.',
    targetDemographicHint: 'Target learner role, skill level, and workplace/study context',
    emotionalImpactHint: 'Expected learner confidence, comprehension, and on-the-job application',
  },

  video_memoir: {
    id: 'video_memoir',
    label: 'Video Memoir & Family Legacy',
    contentIntent: 'informational',
    exemptFromShowVsTellCap: true,
    sceneAnalystPersona:
      'You are an acclaimed biographical filmmaker and family-legacy storyteller scoring individual chapters/scenes of a VIDEO MEMOIR / TRIBUTE FILM (NOT a fictional thriller screenplay).',
    sceneGuardrail:
      'CRITICAL GUARDRAIL (VIDEO MEMOIR): Do NOT demand invented fictional antagonists, plot twists, or Hollywood suspense, and NEVER penalize heartfelt first-person or biographical narration—voiceover guiding archival photos, keepsakes, and lived memories is the heart of a video memoir. Evaluate emotional authenticity, sensory memory specificity, reverence/warmth, visual pairing with archival or period imagery, and generational meaning.',
    sceneMetricSemantics: {
      storyWeight: 'Biographical significance: defining life milestone or emotional centerpiece 80-100, formative memory 40-70, era bridge 10-30.',
      pacing: 'Reflective breathing room: allows photographs, memories, and emotion to land without feeling rushed (slow | moderate | fast).',
      tension: 'Emotional resonance & life stakes: authentic human challenge, longing, pride, or turning point (low | medium | high).',
      characterDevelopment: 'Portrait depth: vividness of the honoree, loved ones, quirks, values, and lived humanity (minimal | moderate | strong).',
      visualPotential: 'Visual evocation: archival photos, heirloom details, period atmosphere, and meaningful visual transitions (low | medium | high).',
    },
    synthesisPersona:
      'You are an acclaimed biographical documentary and legacy-film director producing a script-level Audience Resonance verdict for a VIDEO MEMOIR / FAMILY LEGACY FILM (NOT a fictional screenplay).',
    synthesisGuardrail:
      'CRITICAL GUARDRAIL (VIDEO MEMOIR): NEVER criticize biographical voiceover as "telling" or ask to fabricate fictional drama/antagonists. Evaluate authenticity, emotional warmth, specificity of real memories/places/people, chronological or thematic flow, archival visual richness, and lasting generational legacy.',
    categories: [
      { name: 'Emotional Authenticity & Warmth', weight: 25, description: 'Does the memoir feel genuinely heartfelt, human, and true to the subject rather than generic clichés?' },
      { name: 'Memory Specificity & Sensory Detail', weight: 20, description: 'Are real names, places, eras, anecdotes, and small defining details vividly preserved?' },
      { name: 'Biographical Arc & Flow', weight: 20, description: 'Do life eras and chapters connect naturally into a meaningful portrait of a life or legacy?' },
      { name: 'Archival & Visual Evocation', weight: 15, description: 'Do scenes pair narration with evocative photos, keepsakes, settings, and visual atmosphere?' },
      { name: 'Voiceover Cadence & Reflection', weight: 10, description: 'Does the storytelling voice breathe naturally with thoughtful pacing and lyrical clarity?' },
      { name: 'Legacy Meaning & Family Resonance', weight: 10, description: 'Will family members and future generations feel moved, proud, and connected?' },
    ],
    calibrationNotes:
      '90-100: Deeply moving, timeless keepsake film rich with authentic personal detail. 80-89: Warm, compelling tribute with minor opportunities to sharpen specific memories or pacing. 75-79: Meaningful foundation that would benefit from richer sensory anecdotes or tighter era transitions. 65-74: Feels somewhat general or rushed; needs more personal specificity. Below 65: Needs deeper personal stories and clearer life-arc structure.',
    targetDemographicHint: 'Family members, friends, honoree, and future generations',
    emotionalImpactHint: 'Expected emotional resonance—warmth, nostalgia, pride, and lasting keepsake value',
  },

  documentary: {
    id: 'documentary',
    label: 'Documentary & Non-Fiction',
    contentIntent: 'informational',
    exemptFromShowVsTellCap: true,
    sceneAnalystPersona:
      'You are a prestige documentary story producer scoring individual scenes of a NON-FICTION DOCUMENTARY FILM (NOT a fictional screenplay).',
    sceneGuardrail:
      'CRITICAL GUARDRAIL (DOCUMENTARY): Do NOT invent fictional characters or ask to fabricate drama, and do NOT penalize purposeful documentary narration or interview testimony. Evaluate factual grounding, investigative/thematic momentum, subject authenticity, visual/archival evidence, and clarity of the documentary thesis.',
    sceneMetricSemantics: {
      storyWeight: 'Documentary importance: central revelation, key testimony, or turning point 80-100, supporting evidence 40-70, context bridge 10-30.',
      pacing: 'Investigative rhythm and balance between testimony, b-roll, and narration (slow | moderate | fast).',
      tension: 'Real-world stakes, unanswered questions, and intellectual/human urgency (low | medium | high).',
      characterDevelopment: 'Real subject credibility, human dimension, and perspective depth (minimal | moderate | strong).',
      visualPotential: 'Observational b-roll, archival materials, location verité, and graphic/visual proof (low | medium | high).',
    },
    synthesisPersona:
      'You are an award-winning documentary executive producer producing a script-level Audience Resonance verdict for a DOCUMENTARY / NON-FICTION FILM.',
    synthesisGuardrail:
      'CRITICAL GUARDRAIL (DOCUMENTARY): Evaluate real-world thesis clarity, evidence & credibility, subject humanity, visual/archival storytelling, and narrative momentum—never penalize documentary voiceover or demand fictionalized conflict.',
    categories: [
      { name: 'Thesis Clarity & Thematic Depth', weight: 25, description: 'Is the central question or real-world argument compelling, focused, and deeply explored?' },
      { name: 'Narrative Momentum & Structure', weight: 20, description: 'Do discoveries, real-world stakes, and revelations build smoothly from opening hook to conclusion?' },
      { name: 'Subject Authenticity & Credibility', weight: 20, description: 'Are real subjects, experts, and factual evidence persuasive, balanced, and human?' },
      { name: 'Visual & Archival Storytelling', weight: 15, description: 'Does b-roll, verité action, or archival imagery elevate the narration rather than wallpaper it?' },
      { name: 'Pacing & Information Balance', weight: 10, description: 'Does the film balance exposition, reflection, and human moments without overwhelming the viewer?' },
      { name: 'Audience Impact & Takeaway', weight: 10, description: 'Does the documentary leave viewers with a memorable shift in understanding or urgency?' },
    ],
    calibrationNotes:
      '90-100: Festival/streaming-grade documentary script with airtight thesis and vivid visual evidence. 80-89: Compelling non-fiction arc with minor pacing or evidence polish. 75-79: Strong topic that needs sharper through-line or stronger visual counterpoints. 65-74: Informative but flat or unfocused. Below 65: Needs clearer central thesis and structure.',
    targetDemographicHint: 'Target documentary audience and subject-matter interest group',
    emotionalImpactHint: 'Expected curiosity, empathy, and lasting real-world takeaway',
  },

  creator_podcast: {
    id: 'creator_podcast',
    label: 'Creator Channel & Video Podcast',
    contentIntent: 'conversational',
    exemptFromShowVsTellCap: true,
    sceneAnalystPersona:
      'You are a top YouTube/podcast executive producer scoring individual segments of a CREATOR VIDEO / PODCAST / INTERVIEW SCRIPT (NOT a fictional screenplay).',
    sceneGuardrail:
      'CRITICAL GUARDRAIL (CREATOR / PODCAST): Do NOT critique for fictional screenplay subtext, dramatic antagonists, or three-act cinema rules. Evaluate hook retention (first 30 seconds), host/guest chemistry, conversational authenticity, quotable insights, pattern interrupts, and audience payoff.',
    sceneMetricSemantics: {
      storyWeight: 'Segment importance: opening hook or flagship insight/debate 80-100, core discussion beat 40-70, segue/outro 10-30.',
      pacing: 'Retention rhythm, energy shifts, and banter flow without dead air (slow | moderate | fast).',
      tension: 'Intellectual friction, bold viewpoint, curiosity gap, or debate spark (low | medium | high).',
      characterDevelopment: 'Host charisma, guest authority, and authentic conversational chemistry (minimal | moderate | strong).',
      visualPotential: 'B-roll cutaways, on-screen graphics, camera switches, and visual pattern interrupts (low | medium | high).',
    },
    synthesisPersona:
      'You are an executive producer for flagship video podcasts and creator channels producing a script-level Audience Resonance verdict for a CREATOR / PODCAST / INTERVIEW PRODUCTION.',
    synthesisGuardrail:
      'CRITICAL GUARDRAIL (CREATOR / PODCAST): Evaluate hook strength, segment retention, host/guest chemistry, takeaway value, and conversational naturalness—never ask to turn a podcast/creator video into fictional drama.',
    categories: [
      { name: 'Opening Hook & Retention', weight: 25, description: 'Does the opening earn immediate attention and sustain curiosity across segments?' },
      { name: 'Host & Guest Chemistry', weight: 20, description: 'Does the banter, questioning, and delivery feel authentic, charismatic, and natural?' },
      { name: 'Segment Flow & Pacing', weight: 20, description: 'Are topics well-sequenced with crisp transitions and zero repetitive meandering?' },
      { name: 'Insight & Takeaway Value', weight: 15, description: 'Do viewers walk away with memorable ideas, stories, or actionable takeaways?' },
      { name: 'Visual Pattern Interrupts', weight: 10, description: 'Does the script plan visual variety (b-roll, callouts, framing shifts) to hold video viewers?' },
      { name: 'Audience CTA & Shareability', weight: 10, description: 'Are there clip-worthy moments and a natural subscribe/discussion call to action?' },
    ],
    calibrationNotes:
      '90-100: High-retention, clip-worthy creator episode with magnetic host energy. 80-89: Very engaging with minor hook or transition tightening needed. 75-79: Good topic and insights but slow build or uneven energy. 65-74: Feels scripted or unfocused; risks viewer drop-off. Below 65: Needs stronger hook and clearer segment structure.',
    targetDemographicHint: 'Target channel subscriber / podcast listener persona',
    emotionalImpactHint: 'Expected watch-time retention, engagement, and shareability',
  },

  commercial_demo: {
    id: 'commercial_demo',
    label: 'Commercial, Product Demo & Explainer',
    contentIntent: 'commercial',
    exemptFromShowVsTellCap: true,
    sceneAnalystPersona:
      'You are a conversion-focused brand creative director scoring individual scenes of a COMMERCIAL / PRODUCT DEMO / EXPLAINER VIDEO (NOT a fictional screenplay).',
    sceneGuardrail:
      'CRITICAL GUARDRAIL (COMMERCIAL / DEMO): Do NOT demand fictional character backstories, dramatic subtext, or three-act cinema conflict, and NEVER penalize crisp presenter/narrator voiceover. Evaluate buyer pain-point resonance, product value clarity, visual proof of the solution, objection handling, brand tone, and conversion CTA.',
    sceneMetricSemantics: {
      storyWeight: 'Conversion importance: hero value reveal, proof moment, or CTA 80-100, feature/benefit beat 40-70, brand transition 10-30.',
      pacing: 'Commercial tempo: crisp, zero-fluff progression that holds buyer attention (slow | moderate | fast).',
      tension: 'Buyer urgency: clarity of the pain point or cost of the status quo (low | medium | high).',
      characterDevelopment: 'Presenter trustworthiness and customer-persona relatability (minimal | moderate | strong).',
      visualPotential: 'Product-in-action clarity, UI/feature legibility, and memorable visual proof (low | medium | high).',
    },
    synthesisPersona:
      'You are a brand creative director and conversion strategist producing a script-level Audience Resonance verdict for a COMMERCIAL / PRODUCT DEMO / EXPLAINER VIDEO.',
    synthesisGuardrail:
      'CRITICAL GUARDRAIL (COMMERCIAL / DEMO): Judge problem-solution clarity, tangible proof points, differentiation, brand voice, and call-to-action strength—never penalize direct persuasive narration.',
    categories: [
      { name: 'Problem & Value Proposition Clarity', weight: 25, description: 'Is the audience pain point and product benefit crystal clear within seconds?' },
      { name: 'Proof & Product Demonstration', weight: 20, description: 'Are claims backed by concrete visual proof, demonstrations, or credible outcomes?' },
      { name: 'Buyer Relevance & Differentiation', weight: 20, description: 'Does this speak directly to the target buyer and stand out from generic competitors?' },
      { name: 'Call-to-Action Strength', weight: 15, description: 'Is the next step unmistakable, low-friction, and compelling?' },
      { name: 'Pacing & Message Economy', weight: 10, description: 'Is every second earning its keep with zero jargon or wasted setup?' },
      { name: 'Brand Tone & Visual Polish', weight: 10, description: 'Do tone, presenter delivery, and visual framing build trust and brand recall?' },
    ],
    calibrationNotes:
      '90-100: High-converting, agency-grade commercial/demo ready for production. 80-89: Persuasive and clear with minor tightening or stronger proof opportunities. 75-79: Communicates features well but needs sharper differentiation or CTA. 65-74: Feature-heavy or slow to the value prop. Below 65: Needs clearer positioning and conversion structure.',
    targetDemographicHint: 'Target buyer / decision-maker persona',
    emotionalImpactHint: 'Expected buyer trust, product desire, and conversion intent',
  },

  real_estate_tour: {
    id: 'real_estate_tour',
    label: 'Real Estate Property Tour',
    contentIntent: 'real_estate',
    exemptFromShowVsTellCap: true,
    sceneAnalystPersona:
      'You are an expert luxury real estate video director and property marketing analyst scoring individual room/location walkthrough scenes in a REAL ESTATE TOUR (NOT a fictional screenplay).',
    sceneGuardrail:
      'CRITICAL GUARDRAIL (REAL ESTATE TOUR): Do NOT critique for fictional screenplay conflict, dramatic tension, antagonists, or character arcs. Guided host/agent narration over architectural visuals is REQUIRED. Evaluate spatial clarity, natural room-to-room transition, accurate spotlighting of selling features/materials/light/views/visualization filters (As-Is, Virtual Redesign, Lighting, Events, Additions), and warm consultative host delivery.',
    sceneMetricSemantics: {
      storyWeight: 'Property showcase priority: hero space (curb appeal, great room, chef kitchen, primary suite, view) 80-100, secondary room 40-70, hallway/transition 10-30.',
      pacing: 'Room dwell time: lets architectural details register without rushing hero spaces or lingering on minor ones (slow | moderate | fast).',
      tension: 'Buyer desirability & lifestyle pull in this room/space (low | medium | high).',
      characterDevelopment: 'Host/agent warmth, consultative credibility, and lifestyle storytelling (minimal | moderate | strong).',
      visualPotential: 'Architectural framing, sightlines, natural light, and staging/filter showcase (low | medium | high).',
    },
    synthesisPersona:
      'You are an expert luxury real estate video director and buyer-conversion strategist producing a tour-level Audience Resonance verdict for a REAL ESTATE PROPERTY WALKTHROUGH TOUR (NOT a fictional screenplay).',
    synthesisGuardrail:
      'CRITICAL GUARDRAIL (REAL ESTATE TOUR): Do NOT evaluate fictional dialogue subtext, antagonists, screenplay conflict, or three-act drama. Guided host/agent narration over architectural visuals is REQUIRED. Evaluate buyer desirability, spatial room-by-room completeness, selling features & filter clarity, consultative host tone, pacing, and private showing CTA.',
    categories: [
      { name: 'Buyer Desirability & Lifestyle Appeal', weight: 25, description: 'Does the tour make qualified buyers envision living in or acquiring the home?' },
      { name: 'Walkthrough Flow & Room Coverage', weight: 20, description: 'Is the room-by-room spatial flow seamless from curb appeal through key interiors, outdoor living, and neighborhood?' },
      { name: 'Selling Features & Visual Framing', weight: 20, description: 'Are signature features, finishes, views, and visualization filters (As-Is, Virtual Redesign, Lighting, Events, Additions) highlighted clearly and accurately?' },
      { name: 'Host Delivery & Consultative Voice', weight: 15, description: 'Does the agent/host voiceover sound credible, warm, and well-paced?' },
      { name: 'Pacing & Tour Rhythm', weight: 10, description: 'Are room dwell times balanced without rushing hero spaces or lingering on minor ones?' },
      { name: 'Neighborhood Value & Buyer CTA', weight: 10, description: 'Are neighborhood amenities framed compellingly with a clear showing/contact CTA?' },
    ],
    calibrationNotes:
      '90-100: Exceptional, publication-ready luxury property tour. 80-89: Very strong listing tour with minor polish opportunities. 75-79: Solid walkthrough with identifiable room-coverage or feature-framing gaps. 65-74: Developing draft missing key rooms, selling highlights, or showing CTA. Below 65: Needs structural rework before 4K Pre-Vis.',
    targetDemographicHint: 'Primary buyer persona',
    emotionalImpactHint: 'Expected buyer reaction & private showing intent',
  },
}

/** Combined lookup of every category weight across all 8 production profiles. */
export const ALL_PRODUCTION_DIMENSION_WEIGHTS: Record<string, number> = Object.values(
  PRODUCTION_ANALYSIS_PROFILES
).reduce<Record<string, number>>((acc, profile) => {
  for (const cat of profile.categories) {
    acc[cat.name] = cat.weight
  }
  return acc
}, {})

const MEMOIR_SIGNAL_RE =
  /\b(video[\s_-]*memoir|family[\s_-]*memoir|memoir|legacy[\s_-]*film|family[\s_-]*legacy|tribute[\s_-]*film|life[\s_-]*story|autobiograph\w*|biographical[\s_-]*tribute|heirloom|remembrance|in[\s_-]*loving[\s_-]*memory|anniversary[\s_-]*tribute|grandmother|grandfather)\b/i

const TRAINING_SIGNAL_RE =
  /\b(training|educational|education|tutorial|how[\s_-]*to|course|module[\s_-]*\d|lesson[\s_-]*\d|onboarding|compliance|safety[\s_-]*training|sop|instructional|workshop|learning[\s_-]*objective|curriculum|certification|e[\s_-]*learning)\b/i

const DOCUMENTARY_SIGNAL_RE =
  /\b(documentary|docuseries|docu[\s_-]*series|investigative|journalis\w*|news[\s_-]*report|non[\s_-]*fiction|historical[\s_-]*profile|field[\s_-]*report)\b/i

const PODCAST_SIGNAL_RE =
  /\b(podcast|video[\s_-]*podcast|interview|talk[\s_-]*show|roundtable|fireside[\s_-]*chat|panel[\s_-]*discussion|creator[\s_-]*channel|youtube[\s_-]*essay|commentary[\s_-]*channel)\b/i

const COMMERCIAL_SIGNAL_RE =
  /\b(commercial|advertisement|product[\s_-]*demo|explainer|case[\s_-]*study|brand[\s_-]*film|promo|promotional|sales[\s_-]*video|pitch[\s_-]*video|launch[\s_-]*video)\b/i

const ANIMATED_COMEDY_SIGNAL_RE =
  /\b(animated|animation|cartoon|sitcom|comedy[\s_-]*series|animated[\s_-]*comedy|animated[\s_-]*series|pixar|anime|slapstick|satire)\b/i

export interface ResolveProductionProfileInput {
  contentIntent?: string | null
  format?: string | null
  vertical?: string | null
  genre?: string | null
  tone?: string | null
  isRealEstateTour?: boolean
  script?: {
    title?: string
    logline?: string
    scenes?: Array<{ heading?: string; action?: string; narration?: string }>
    characters?: Array<{ name?: string; role?: string }>
  } | null
  treatment?: {
    genre?: string
    format?: string
    tone?: string
    tone_description?: string
    visual_style?: string
    contentIntent?: string
    character_descriptions?: Array<{ name?: string; role?: string }>
  } | null
}

/**
 * Deterministically classify what kind of production the script represents so
 * Production AR uses domain-accurate rubrics, personas, and scoring rules.
 */
export function resolveProductionAnalysisProfile(
  input: ResolveProductionProfileInput
): ProductionAnalysisProfile {
  const formatRaw = [input.format, input.vertical, input.treatment?.format]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .trim()
  const genreRaw = [input.genre, input.treatment?.genre, input.treatment?.visual_style]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
    .trim()
  const metaText = [
    formatRaw,
    genreRaw,
    input.tone,
    input.treatment?.tone,
    input.treatment?.tone_description,
    input.script?.title,
    input.script?.logline,
  ]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .join(' ')
  const roleText = [
    ...(input.treatment?.character_descriptions || []),
    ...(input.script?.characters || []),
  ]
    .map((c) => `${c?.name || ''} ${c?.role || ''}`)
    .join(' ')
  const sceneSampleText = (input.script?.scenes || [])
    .slice(0, 6)
    .map((s) => `${s?.heading || ''} ${s?.action || ''}`)
    .join(' ')

  const combinedStrong = `${formatRaw} ${genreRaw} ${input.script?.title || ''} ${input.script?.logline || ''}`
  const combinedAll = `${metaText} ${roleText} ${sceneSampleText}`

  // 1. Real Estate Property Tour
  if (
    input.isRealEstateTour === true ||
    input.contentIntent === 'real_estate' ||
    input.treatment?.contentIntent === 'real_estate' ||
    isRealEstateGenreOrText(combinedAll)
  ) {
    return PRODUCTION_ANALYSIS_PROFILES.real_estate_tour
  }

  // 2. Video Memoir / Family Legacy (check before general documentary & fiction)
  if (MEMOIR_SIGNAL_RE.test(combinedStrong) || MEMOIR_SIGNAL_RE.test(roleText)) {
    return PRODUCTION_ANALYSIS_PROFILES.video_memoir
  }

  // 3. Training / Education / Instructional
  if (
    TRAINING_SIGNAL_RE.test(combinedStrong) ||
    /\b(instructor|trainer|facilitator|educator|course[\s_-]*host|teacher)\b/i.test(roleText) ||
    /\b(module\s+\d|lesson\s+\d|learning\s+objective|step\s+\d+\s*:)\b/i.test(sceneSampleText)
  ) {
    return PRODUCTION_ANALYSIS_PROFILES.training_education
  }

  // 4. Commercial / Product Demo / Explainer
  if (
    input.contentIntent === 'commercial' ||
    input.treatment?.contentIntent === 'commercial' ||
    COMMERCIAL_SIGNAL_RE.test(combinedStrong)
  ) {
    return PRODUCTION_ANALYSIS_PROFILES.commercial_demo
  }

  // 5. Creator Channel / Video Podcast / Interview
  if (
    input.contentIntent === 'conversational' ||
    input.treatment?.contentIntent === 'conversational' ||
    PODCAST_SIGNAL_RE.test(combinedStrong) ||
    /\b(podcast\s*host|interviewer|co-?host|panelist)\b/i.test(roleText)
  ) {
    return PRODUCTION_ANALYSIS_PROFILES.creator_podcast
  }

  // 6. Documentary / News / Informational Non-Fiction
  if (
    input.contentIntent === 'informational' ||
    input.treatment?.contentIntent === 'informational' ||
    DOCUMENTARY_SIGNAL_RE.test(combinedStrong) ||
    resolveContentIntent(genreRaw) === 'informational'
  ) {
    return PRODUCTION_ANALYSIS_PROFILES.documentary
  }

  // 7. Animated Series / Comedy
  if (ANIMATED_COMEDY_SIGNAL_RE.test(combinedStrong)) {
    return PRODUCTION_ANALYSIS_PROFILES.animated_comedy
  }

  // 8. Default: Cinematic Drama / Narrative Fiction
  return PRODUCTION_ANALYSIS_PROFILES.cinematic_drama
}
