import { LEGAL_COMPANY_NAME, LEGAL_SUPPORT_EMAIL } from '@/config/legal/legalCopy'
import type { MarketingVerticalId } from '@/lib/marketing/attribution'

export type NurtureVerticalId = Exclude<MarketingVerticalId, 'general'>

export interface NurtureEmailStep {
  stepNumber: 1 | 2 | 3 | 4 | 5
  dayOffset: 0 | 2 | 5 | 9 | 14
  id: string
  subject: string
  preheader: string
  headline: string
  paragraphs: readonly string[]
  ctaLabel: string
  ctaPath: string
}

export const COMPLIANCE_ADDRESS_LINE = `${LEGAL_COMPANY_NAME} · 2900 W Anderson Ln, Ste C200 #3134, Austin, TX 78757`

export const VERTICAL_NURTURE_SEQUENCES: Record<NurtureVerticalId, readonly NurtureEmailStep[]> = {
  'real-estate': [
    {
      stepNumber: 1,
      dayOffset: 0,
      id: 're-day0-welcome',
      subject: 'Your Interactive Real Estate Tour Demo + White-Label VSP Access',
      preheader: 'Explore Before/After Remodels, 4-Language Agent Sync & 10-Min Condo → 60-Min Estate sizing.',
      headline: 'Welcome to SceneFlow Immersive Tour™ for Real Estate',
      paragraphs: [
        'Thank you for requesting early access to SceneFlow Studio. Whether you run a real estate media studio (VSP) or market luxury and everyday listings directly, one production run inside SceneFlow delivers Promotional Social Reels, a Master Walkthrough Video, and an optional 360° Interactive Buyer Microsite.',
        'Take 60 seconds to explore our live Malibu demo—toggle the Before/After Kitchen Remodel slider, trigger the Sunset Cocktail Party mode, and switch Agent Narration across English, Spanish, Japanese, and Thai.',
        'Cost scales proportionally with spaces and runtime—from a 10–15 minute 2-bedroom condo (~20–25% of full estate cost) up to a 60-minute luxury showcase, with 0% SceneFlow revenue share.',
      ],
      ctaLabel: 'Open the Live Immersive Tour Demo',
      ctaPath: '/tour/demo',
    },
    {
      stepNumber: 2,
      dayOffset: 2,
      id: 're-day2-fisheye-vs-cinema',
      subject: 'Why buyers bounce from fisheye scans—and stay 6+ minutes in guided tours',
      preheader: 'Straight-vertical 4-wall captures + consultative agent narration close international buyers.',
      headline: 'Turn Static Listing Scans Into Consultative 4K Sales Rooms',
      paragraphs: [
        'Traditional 3D dollhouses distort room proportions and leave out-of-state or international buyers clicking silently through empty rooms.',
        'SceneFlow grounds every scene in your actual listing photography and architectural dimensions—adding instant View Original / Compare Original toggles so buyers see both the unaltered property and AI-visualized remodel/staging potential with full transparency.',
      ],
      ctaLabel: 'Explore the Real Estate VSP Playbook',
      ctaPath: '/for/real-estate',
    },
    {
      stepNumber: 3,
      dayOffset: 5,
      id: 're-day5-vsp-economics',
      subject: 'The 1-listing math: $149 Express vs. $599 Full-Motion (80–88% net margin)',
      preheader: 'How a single client order pays for your Operator Pro studio tier 3x over.',
      headline: 'Predictable VSP Input Credits · Zero Agency Revenue Share',
      paragraphs: [
        'On Operator Pro ($149/mo, 10,000 included credits), a same-day Stills + Audio Express 4K tour uses ~600 credits (~$6–$9 compute) and ~15 minutes of PM review—leaving ~88% net margin at a typical $149 client package.',
        'A flagship PM-directed Full-Motion 4K Interactive Tour uses ~3,400 credits (~$34 compute) and routinely retails for $599–$1,500+ to listing brokerages, with zero marginal AI playback fees as buyers share the link.',
      ],
      ctaLabel: 'Compare Operator Pro & Agency Scale',
      ctaPath: '/#credit-pricing',
    },
    {
      stepNumber: 4,
      dayOffset: 9,
      id: 're-day9-blueprint-pass',
      subject: 'Try SceneFlow on one active listing (zero risk)',
      preheader: 'Start with a $9 Explorer test flight or $29 self-funding Blueprint Pass.',
      headline: 'Bring One Active Listing—We’ll Help You Blueprint It',
      paragraphs: [
        'The fastest way to win your next brokerage pitch is showing an agent their own listing with a Before/After kitchen concept and multilingual walkthrough.',
        'Reply to this email with a listing URL or market you serve, and our team will prioritize your Founding VSP onboarding slot for our January 2027 soft launch.',
      ],
      ctaLabel: 'Review White-Label Studio Tiers',
      ctaPath: '/for/real-estate#request-access',
    },
    {
      stepNumber: 5,
      dayOffset: 14,
      id: 're-day14-founding-vsp',
      subject: 'Founding Real Estate VSP Cohort — January 2027 Soft Launch Slots',
      preheader: 'White-glove onboarding, custom portal setup & early credit allocation.',
      headline: 'Lock Your January 2027 Soft Launch Onboarding Slot',
      paragraphs: [
        'We are onboarding our first cohort of Real Estate Media VSPs and brokerages in January 2027 ahead of our February paid-marketing expansion.',
        'Founding VSP operators receive direct onboarding assistance, branded intake portal setup, and priority credit allocation. Reply anytime to schedule a 10-minute walkthrough.',
      ],
      ctaLabel: 'Claim Your Founding VSP Slot',
      ctaPath: '/for/real-estate#request-access',
    },
  ],

  'funeral-homes': [
    {
      stepNumber: 1,
      dayOffset: 0,
      id: 'fh-day0-welcome',
      subject: 'Your Family Tribute Cinema Sample + White-Label Memorial Overview',
      preheader: 'Turn family photos and memories into an heirloom 4K tribute film delivered same-day.',
      headline: 'Heirloom Family Tribute Cinema—Under Your Funeral Home’s Brand',
      paragraphs: [
        'Thank you for connecting with SceneFlow Studio. Families cherish far more than a 3-minute slideshow with generic music—yet traditional documentary production has always been too slow and costly during a bereavement window.',
        'With our white-label Tribute Cinema workflow, your staff (or local media partner) can turn a handful of family photographs and brief memories into a warm, era-authentic 4K Tribute Film, a 2-minute memorial service trailer, and a QR-linked printed keepsake companion—delivered same-day in Express 4K.',
        'Every family photograph and voice recording is strictly isolated: client media never trains shared AI models, EXIF GPS metadata is stripped automatically, and one-click post-delivery purge is built in.',
      ],
      ctaLabel: 'Watch the Family Tribute Showcase',
      ctaPath: '/showcase',
    },
    {
      stepNumber: 2,
      dayOffset: 2,
      id: 'fh-day2-continuity-dignity',
      subject: 'How we preserve likeness and dignity across 1958 to today',
      preheader: 'Age-locked likeness continuity, authentic era staging & family review before the service.',
      headline: 'Crafted With Respect, Accuracy & Family Sign-Off',
      paragraphs: [
        'Families immediately notice when cheap automated tools distort a loved one’s face or place them in inaccurate settings. SceneFlow locks each family member’s likeness across decades and gives families a calm, zero-login private Screening Room link to review and approve every chapter before the service.',
        'Optional multi-language audio tracks let extended family members around the world experience the tribute in English, Spanish, Portuguese, Mandarin, Japanese, Hindi, Arabic, or Thai.',
      ],
      ctaLabel: 'See the 6-Chapter Tribute Blueprint',
      ctaPath: '/for/funeral-homes',
    },
    {
      stepNumber: 3,
      dayOffset: 5,
      id: 'fh-day5-service-economics',
      subject: 'Adding a meaningful $149–$599 heirloom option at ~85% margin',
      preheader: 'Zero technical staff required · Zero revenue share · Same-day turnaround.',
      headline: 'Meaningful for Families. High-Margin & Turnkey for Your Home.',
      paragraphs: [
        'Independent funeral homes offering white-label Tribute Cinema typically present a simple three-tier keepsake option: a $29 Story Blueprint preview, a $149 Same-Day Express 4K Tribute Film (~15 minutes of staff review), or a $599 Heirloom Full-Motion Feature.',
        'SceneFlow charges strictly on transparent platform credits with 0% revenue share—so your funeral home retains full brand relationship and margin.',
      ],
      ctaLabel: 'Explore Memorial Economics & Privacy',
      ctaPath: '/for/funeral-homes#economics',
    },
    {
      stepNumber: 4,
      dayOffset: 9,
      id: 'fh-day9-sample-offer',
      subject: 'Would you like a private 2-minute sample tribute for your directors?',
      preheader: 'Review the exact family intake and zero-login Screening Room experience firsthand.',
      headline: 'Experience the Family Portal Before Offering It to Families',
      paragraphs: [
        'Most funeral directors prefer to review a finished tribute film privately with their staff before introducing any new memorial offering.',
        'Reply to this email and we will walk your team through the branded family intake portal, Screening Room approval workflow, and QR printed keepsake companion.',
      ],
      ctaLabel: 'Request a Private Director Walkthrough',
      ctaPath: '/for/funeral-homes#request-access',
    },
    {
      stepNumber: 5,
      dayOffset: 14,
      id: 'fh-day14-january-cohort',
      subject: 'January 2027 Founding Memorial Partner Onboarding',
      preheader: 'White-glove branded portal setup for independent funeral homes.',
      headline: 'Join Our January 2027 Founding Memorial Partner Cohort',
      paragraphs: [
        'We are welcoming a small founding group of independent funeral homes in January 2027 with hands-on branded portal setup and staff training (under 15 minutes).',
        'Reply anytime if you would like to reserve a founding partner spot for your locations.',
      ],
      ctaLabel: 'Reserve Your Founding Partner Spot',
      ctaPath: '/for/funeral-homes#request-access',
    },
  ],

  'indie-studios': [
    {
      stepNumber: 1,
      dayOffset: 0,
      id: 'indie-day0-welcome',
      subject: 'Your Solo AI Film Studio Pass — Built for Living-Room Smart TVs',
      preheader: 'Lock 60-minute continuity, ship 70+ language MLA tracks & clear YouTube monetization.',
      headline: 'Welcome to Your Solo AI Film Studio',
      paragraphs: [
        'Thank you for joining SceneFlow Studio. Living-room viewers now watch more 30–60 minute documentaries, science deep-dives, and indie full movies on YouTube Smart TVs than legacy streaming apps—unlocking $1.50–$10+ RPM instead of $0.03 Shorts.',
        'SceneFlow replaces 6 duct-taped subscriptions with one 4-room workflow: Series Room Continuity Vault, Audience Resonance™ story QA, Hybrid Veo 3.1 + Kling motion, and 70+ language Multi-Language Audio (MLA) tracks.',
      ],
      ctaLabel: 'Explore the 6-Genre Production Showcase',
      ctaPath: '/#production-examples',
    },
    {
      stepNumber: 2,
      dayOffset: 2,
      id: 'indie-day2-ypp-continuity',
      subject: 'Why YouTube demonetizes clip-spam—and rewards continuity-locked films',
      preheader: 'Audience Resonance story QA + locked cast & sets across 360+ shots.',
      headline: 'Built to Pass YouTube’s Inauthentic Content Policy',
      paragraphs: [
        'Shortform prompt generators lose actor faces, wardrobe, and pacing after 15 seconds—leading to audience drop-off and demonetization flags.',
        'SceneFlow locks your entire Series Bible, character references, and sets before a single shot renders, then scores pacing and emotional retention with Audience Resonance™ so your 45-minute episodes hold living-room watch time.',
      ],
      ctaLabel: 'See the Solo Studio Monetization Stack',
      ctaPath: '/for/indie-studios',
    },
    {
      stepNumber: 3,
      dayOffset: 5,
      id: 'indie-day5-five-layer-revenue',
      subject: 'The 5-Layer Indie Studio Revenue Stack (100% IP Ownership)',
      preheader: 'Smart TV AdSense + 70+ MLA + $15–$35 CPM Sponsors + Patreon + Tubi/FAST.',
      headline: 'One Continuity-Locked Universe · Five Compounding Revenue Streams',
      paragraphs: [
        'Attach Spanish, Portuguese, Hindi, Arabic, Japanese, and Thai audio tracks inside the same YouTube release via Multi-Language Audio to multiply global reach 2x–4x without re-editing visuals.',
        'Then package completed 45–90 minute features and multi-episode seasons for Patreon superfans, mid-roll sponsorships, and non-exclusive Tubi/FAST catalog licensing—while retaining 100% of your IP.',
      ],
      ctaLabel: 'Compare Creator Starter ($29) & Studio ($49)',
      ctaPath: '/#credit-pricing',
    },
    {
      stepNumber: 4,
      dayOffset: 9,
      id: 'indie-day9-explorer-pass',
      subject: 'Test drive all 4 Studio Rooms from $9 (750 credits)',
      preheader: 'Build your Series Bible, run Audience Resonance QA & render your first voiced scene.',
      headline: 'Your First Continuity-Locked Scene in Under an Hour',
      paragraphs: [
        'Start with the $9 one-time Explorer pass (750 credits, 90-day shelf life) or $29 Creator Starter PAYG (2,000 credits, 12 months, zero monthly bill) as soon as your January 2027 cohort opens.',
        'Have an original documentary or sci-fi series already in mind? Reply with your logline—we are also selecting 5–10 founding titles for our Originals Seed teaser-ad cohort.',
      ],
      ctaLabel: 'Reserve Your January Soft Launch Pass',
      ctaPath: '/for/indie-studios#request-access',
    },
    {
      stepNumber: 5,
      dayOffset: 14,
      id: 'indie-day14-launch-invite',
      subject: 'January 2027 Soft Launch — Solo Studio Access Opening Soon',
      preheader: 'Early access credits + Hour-1 YouTube Hype Launch workflow.',
      headline: 'Get Ready for Your First Smart TV Premiere',
      paragraphs: [
        'Our January 2027 soft launch opens self-serve credits and Creator Studio memberships ahead of our broader February rollout.',
        'Keep an eye on your inbox for your activation link—or reply anytime if you want to test a pilot episode early.',
      ],
      ctaLabel: 'Explore SceneFlow Studio',
      ctaPath: '/for/indie-studios',
    },
  ],
}

export function renderNurtureEmail(
  vertical: NurtureVerticalId,
  stepNumber: 1 | 2 | 3 | 4 | 5,
  opts: { firstName?: string | null; appUrl?: string } = {}
): { subject: string; text: string; html: string } {
  const sequence = VERTICAL_NURTURE_SEQUENCES[vertical]
  const step = sequence.find((s) => s.stepNumber === stepNumber) ?? sequence[0]
  const baseUrl = (opts.appUrl || 'https://sceneflowai.studio').replace(/\/$/, '')
  const ctaUrl = `${baseUrl}${step.ctaPath}`
  const greeting = opts.firstName?.trim() ? `Hi ${opts.firstName.trim()},` : 'Hi there,'

  const text = [
    greeting,
    '',
    step.headline,
    '',
    ...step.paragraphs.flatMap((p) => [p, '']),
    `${step.ctaLabel}: ${ctaUrl}`,
    '',
    '—',
    'SceneFlow Studio Team',
    LEGAL_SUPPORT_EMAIL,
    COMPLIANCE_ADDRESS_LINE,
    'Reply "unsubscribe" anytime to opt out of product updates.',
  ].join('\n')

  const paragraphsHtml = step.paragraphs
    .map((p) => `<p style="margin:0 0 14px;color:#cbd5e1;font-size:15px;line-height:1.6;">${p}</p>`)
    .join('')

  const html = `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#020617;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#f8fafc;">
    <div style="max-width:600px;margin:0 auto;background:#0f172a;border:1px solid rgba(148,163,184,0.2);border-radius:16px;padding:28px;">
      <p style="margin:0 0 12px;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#22d3ee;">SceneFlow Studio</p>
      <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#ffffff;">${step.headline}</h1>
      <p style="margin:0 0 14px;color:#e2e8f0;font-size:15px;">${greeting}</p>
      ${paragraphsHtml}
      <div style="margin:24px 0;">
        <a href="${ctaUrl}" style="display:inline-block;background:#22d3ee;color:#020617;text-decoration:none;font-weight:700;font-size:14px;padding:12px 22px;border-radius:10px;">${step.ctaLabel} →</a>
      </div>
      <hr style="border:none;border-top:1px solid rgba(148,163,184,0.18);margin:24px 0 16px;" />
      <p style="margin:0;font-size:11px;color:#64748b;line-height:1.5;">
        SceneFlow Studio · <a href="mailto:${LEGAL_SUPPORT_EMAIL}" style="color:#94a3b8;">${LEGAL_SUPPORT_EMAIL}</a><br/>
        ${COMPLIANCE_ADDRESS_LINE}<br/>
        Reply "unsubscribe" anytime to stop receiving updates.
      </p>
    </div>
  </body>
</html>`

  return { subject: step.subject, text, html }
}
