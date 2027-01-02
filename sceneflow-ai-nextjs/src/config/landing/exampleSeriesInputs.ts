/**
 * Paste-ready Create Series inputs for the four production examples.
 * English source. Visitors can read the storyline; Copy puts the same text
 * on the clipboard for New Series.
 */

export type ExampleSeriesEpisode = {
  number: number
  title: string
  duration: string
  synopsis: string
}

export type ExampleSeriesCastMember = {
  name: string
  role: string
  descriptor: string
  imageUrl?: string
}

export type ExampleEpisodeOneHighlight = {
  episodeLabel: string
  title: string
  duration: string
  logline: string
  synopsis: string
  chapter1Title: string
  chapter1Duration: string
  chapter1Synopsis: string
}

export type ExampleSeriesInput = {
  cardId: 'drama' | 'animation' | 'documentary' | 'training' | 'podcast' | 'memoir'
  showTitle: string
  format: string
  genre: string
  artStyle: string
  duration: string
  continuityLock: string
  unitLabel: string
  artLock: string
  setting?: string
  visualStyle?: string
  concept: string
  logline: string
  seriesSynopsis: string
  storyline: string
  cast: readonly ExampleSeriesCastMember[]
  episode1Synopsis: ExampleEpisodeOneHighlight
  episodes: readonly ExampleSeriesEpisode[]
}

export const EXAMPLE_SERIES_INPUTS: readonly ExampleSeriesInput[] = [
  {
    cardId: 'drama',
    showTitle: 'The White City Current — Phase Balance',
    format: 'The White City Current Series · Feature Episode: Phase Balance (15 Chapters)',
    genre: 'Sci-Fi / Thriller',
    artStyle:
      'Large-Format Anamorphic Photorealism · Cold Tungsten Switchboards, Sweating Cast Iron & Cobalt Corona Arcs',
    duration: '42 min Episode · 15 Illustrated Narrated Chapters',
    continuityLock:
      'Nadia Koury, Julian Vane, Marcus Alvarez, Mateo Silva, Derrick Thorne & Dr. Claire Ward · Chicago White City Substation & 1908 Rotary Converter Hall',
    unitLabel: 'Phase Balance · 15-Chapter Arc (8 Acts)',
    artLock:
      'Locked large-format anamorphic photorealism across all 15 chapters: cold tungsten switchboards, sweating cast-iron 1908 Westinghouse rotary converters, cobalt corona-discharge arcs, snow-whipped 345kV transformer yards, and continuity-locked cast identities.',
    concept:
      'During a Carrington-level solar storm over Chicago, a dissident high-voltage dispatcher and her blue-collar crew defy corporate executive orders, descending into a century-old rotary converter hall to manually bridge emergency power to public trauma centers before geomagnetically induced currents incinerate the city’s transformers.',
    logline:
      'During a Carrington-level solar storm over Chicago, a dissident high-voltage dispatcher and her blue-collar crew defy corporate executive orders, descending into a century-old rotary converter hall to manually bridge emergency power to public trauma centers before geomagnetically induced currents incinerate the city’s transformers.',
    seriesSynopsis:
      'Set in the universe of The White City Current, Phase Balance follows Lead High-Voltage Grid Dispatcher Nadia Koury as a Carrington-class coronal mass ejection strikes North America’s Midwest corridor. Detecting a 59.91 Hz negative frequency drift and a 14-degree busbar phase angle disparity on Feeder Nine, Nadia uncovers that Midwest Power Corp VP Julian Vane has secretly triggered “The Faraday Protocol”—a clandestine firmware lock diverting 140 megawatts away from Mercy General Hospital, Bronzeville municipal clinics, Chinatown elder-care facilities, and Bridgeport pediatric centers into private high-density AI data vaults. With forty-two minutes before geomagnetically induced currents saturate the city’s transformers, Nadia defies Vane’s corporate mandate and leads veteran union relay tech Marcus Alvarez and third-year apprentice Mateo Silva into White City’s decommissioned 1908 rotary converter hall to build an analog bypass and manually phase-lock the rotary iron at twelve o’clock.',
    storyline:
      'During a sub-zero Carrington-class solar storm over Chicago, Lead Grid Dispatcher Nadia Koury uncovers corporate VP Julian Vane’s clandestine Faraday Protocol diverting 140 MW away from public hospitals and neighborhood clinics into private AI data vaults. Facing catastrophic transformer saturation in 42 minutes as Mercy General’s Dr. Claire Ward warns that neonatal and surgical generators are failing, Nadia leads senior relay tech Marcus Alvarez and apprentice Mateo Silva down into White City Substation’s 1908 rotary converter hall. Staging a tense standoff against Vane and security lead Derrick Thorne, the crew dresses oxidized commutators, survives blinding corona discharge and hot-ground earth currents, aligns a sixty-pound slate knife switch, and manually phase-locks the rotary iron at twelve o’clock to restore stabilized 60 Hz current across Chicago at dawn.',
    cast: [
      {
        name: 'Nadia Koury',
        role: 'Protagonist · Lead High-Voltage Grid Dispatcher',
        descriptor:
          'Nineteen years of field experience; granddaughter of municipal line workers with an encyclopedic mastery of Chicago’s legacy analog infrastructure. Morally resolute under atmospheric and corporate pressure.',
      },
      {
        name: 'Julian Vane',
        role: 'Antagonist · VP of Grid Resilience, Midwest Power Corp',
        descriptor:
          'Chillingly competent technocratic executive who weaponizes NERC Reliability Standard EOP-010-1 and FERC indemnity waivers to justify algorithmic grid triage favoring private AI data vaults over public trauma centers.',
      },
      {
        name: 'Marcus Alvarez',
        role: 'Supporting · Senior Relay Protection Tech & Union Shop Steward',
        descriptor:
          'Thirty years maintaining Chicago’s physical iron; fluent in high-voltage schematics, Buchholz relays, and analog protection gear. Stands as the immovable frontline shield between Vane’s security detail and the vault.',
      },
      {
        name: 'Mateo Silva',
        role: 'Supporting · Third-Year Substation Electrician Apprentice',
        descriptor:
          'Exceptionally quick hands under mechanical stress, bilingual in trade safety jargon, and trained in physical switchgear maintenance—crawling inside the 1908 rotary housing to dress oxidized graphite brushes under blinding arc-flash risk.',
      },
    ],
    episode1Synopsis: {
      episodeLabel: 'The White City Current · Feature Episode (15 Chapters)',
      title: 'Phase Balance',
      duration: '42 min (15 Illustrated Narrated Chapters · Interactive Blueprint)',
      logline:
        'During a Carrington-level solar storm over Chicago, a dissident high-voltage dispatcher and her blue-collar crew defy corporate executive orders to manually bridge emergency power to public trauma centers.',
      synopsis:
        'When Midwest Power Corp executes The Faraday Protocol to divert 140 MW into private AI data vaults during a Carrington-class geomagnetic storm, Lead Grid Dispatcher Nadia Koury leads Marcus Alvarez and Mateo Silva into White City’s 1908 rotary converter hall to manually phase-lock an analog bypass before Chicago’s transformers incinerate.',
      chapter1Title: 'Chapter 1: Telemetry Drift on Feeder Nine',
      chapter1Duration: '2.5 min · Opening Chapter',
      chapter1Synopsis:
        'As outer geomagnetic shockwaves perturb the Midwest interconnect, Lead Dispatcher Nadia Koury oversees automated load-shedding inside White City Substation and detects an alarming 59.91 Hz frequency drift and 14-degree phase angle disparity on Feeder Nine.',
    },
    episodes: [
      {
        number: 1,
        title: 'Ch. 1–2 · Telemetry Drift & The Ghost Circuit',
        duration: '5 min',
        synopsis:
          'Lead Dispatcher Nadia Koury detects a 59.91 Hz drift and 14-degree phase disparity on Feeder Nine, summoning veteran union relay tech Marcus Alvarez to uncover Midwest Power Corp’s clandestine Faraday Protocol override.',
      },
      {
        number: 2,
        title: 'Ch. 3–4 · The Executive Mandate & Union Corridor',
        duration: '5.5 min',
        synopsis:
          'Corporate VP Julian Vane and security lead Derrick Thorne enforce a firmware lock diverting 140 MW to private AI data vaults while Dr. Claire Ward warns Mercy General’s life-support generators are failing.',
      },
      {
        number: 3,
        title: 'Ch. 5–6 · Descent into Cold Iron & Commutator',
        duration: '5.5 min',
        synopsis:
          'Nadia and third-year apprentice Mateo Silva descend into White City’s decommissioned 1908 Westinghouse rotary converter hall, dressing oxidized graphite brushes inside the cast-iron housing.',
      },
      {
        number: 4,
        title: "Ch. 7–8 · The Coronal Vanguard & Hot Ground ('Tierra Viva')",
        duration: '6 min',
        synopsis:
          'In the howling sub-zero 345kV transformer yard, Marcus reads the Buchholz relay surge and drops into the vault just as geomagnetically induced earth currents supercharge the foundations.',
      },
      {
        number: 5,
        title: "Ch. 9–10 · Vane's Intercept & Knife-Switch Alignment",
        duration: '6 min',
        synopsis:
          'Julian Vane and Derrick Thorne breach the vault bulkhead; while Marcus holds the threshold, Nadia and Mateo align the sixty-pound slate-mounted 1908 triple-pole manual knife switch.',
      },
      {
        number: 6,
        title: 'Ch. 11–12 · Black Sky Peak & Throwing the Iron',
        duration: '6.5 min',
        synopsis:
          'As the coronal mass ejection hits peak intensity and digital relays flashover in blue bursts, Nadia and Mateo brace on rubber insulation mats and execute the arc-flash defense under snapping violet corona.',
      },
      {
        number: 7,
        title: "Ch. 13–14 · Synchroscope Twelve O'Clock & Whistleblower Uplink",
        duration: '5 min',
        synopsis:
          'Fixated on the mechanical synchroscope dial, Nadia and Marcus manually phase-lock the rotary iron at twelve o’clock and transmit hardwired telemetry logs exposing the Faraday Protocol.',
      },
      {
        number: 8,
        title: 'Ch. 15 · Cold Iron Dawn and Cardamom Coffee',
        duration: '2.5 min',
        synopsis:
          'Dawn breaks over sub-zero Chicago as squawk-box telemetry confirms stabilized 60 Hz power across Mercy General Hospital, Chinatown elder-care facilities, and Bronzeville municipal clinics.',
      },
    ],
  },
  {
    cardId: 'animation',
    showTitle: 'The Silt Line',
    format: 'Stylized 3D Animated Series · Episode 1 Pilot (3 Story Beats)',
    genre: 'Retro-Futuristic Maritime Cyber-Thriller',
    artStyle:
      'Tactile Stylized 3D Animation · Industrial Dieselpunk Maritime Grit & Bioluminescent Cybernetic Accents',
    duration: '32 min Pilot (3 Story Beats: 10.5m · 11.5m · 10m)',
    continuityLock:
      '5 Locked 3D Character Sheets · Port Marrow North Quay Workshop & Pier 14 Auction Barge · Optical Monocle Telemetry VFX',
    unitLabel: 'Story Beats (3)',
    setting:
      'Port Marrow: A coastal retro-futuristic harbor metropolis combining 1920s maritime brass architecture with colorful open-source cybernetic tech, automated tides, and neon salt-crusted docks.',
    visualStyle:
      "Tactile stylized 3D animation blending heavy industrial dieselpunk maritime grit with bioluminescent cybernetic accents. Visual textures emphasize salt-corroded cast iron, water-stained architectural blueprints, frayed grease-soaked wool, and flickering amber vacuum tubes. Deductive sequences manifest as fractured holographic stress lines and pressure differentials that warp Juniper's vision into disorienting, over-saturated chromatic aberrations.",
    artLock:
      "Tactile stylized 3D animation blending heavy industrial dieselpunk maritime grit with bioluminescent cybernetic accents. Visual textures emphasize salt-corroded cast iron, water-stained architectural blueprints, frayed grease-soaked wool, and flickering amber vacuum tubes. Deductive sequences manifest as fractured holographic stress lines and pressure differentials that warp Juniper's vision into disorienting, over-saturated chromatic aberrations.",
    concept:
      "When a predatory municipal councilor stages an automated floodgate failure to collect recovery bonds and seize Port Marrow's worker-owned waterfront collective, a sensory-strained 23-year-old technician and her sound-engineer partner infiltrate an offshore auction to secure her missing mother's black-box telemetry before their district is submerged.",
    logline:
      "When a predatory municipal councilor stages an automated floodgate failure to collect recovery bonds and seize Port Marrow's worker-owned waterfront collective, a sensory-strained 23-year-old technician and her sound-engineer partner infiltrate an offshore auction to secure her missing mother's black-box telemetry before their district is submerged.",
    seriesSynopsis:
      "In the retro-futuristic coastal city of Port Marrow, 23-year-old diagnostic technician Juniper Finch and co-op sound engineer Tobias Wu (24) face the imminent destruction of the North Quay Municipal Workshop—a worker-owned collective supporting displaced maritime laborers. The threat comes via Councilman Orville Crane, who has engineered a deliberate failure of the automated tidal surge barriers, framing it as an 'unavoidable climate event' to default lower-quay parcels, collect billions in municipal recovery bonds, and rezone the submerged district under private 'green renewal' charters. Utilizing her augmented deductive monocle despite the blinding cognitive migraines it inflicts, Juniper decodes municipal telemetry embedded in the eviction writ, pinpointing Crane's offshore auction barge at Pier 14 where the decommissioned floodgate controls and her vanished mother Eleanor's encrypted black-box ledger are being sold off. Disguised in dockers' oilskins, Juniper and Tobias infiltrate the barge's iron catwalks. In the lower hold, Chief Inspector Bram Halloway reaches his breaking point when Crane hands him an incendiary flare and orders him to burn Eleanor's original flood baseline archives and quietly ensure the whistleblowing youths drown in the slipway. Horrified by the cost of his decade-long complicity, Halloway hesitates while Juniper taps the auction feed, suffering a sensory seizure as Eleanor's decrypted voice reveals the flood is a manufactured market play. Cornered in Crane's private gallery, Juniper rejects Crane's offer to buy her silence; Tobias sacrifices his custom acoustic hardware to blow out the panoramic windows with a sonic blast. As enforcers swarm the slipway, Halloway enacts his redemption by manually locking the hydraulic blast gates from the outside, trapping himself with Crane's guards to guarantee Juniper and Tobias escape into the storm with the ledger, ready to expose the engineered deluge.",
    storyline:
      "In Port Marrow—a coastal retro-futuristic harbor metropolis combining 1920s maritime brass architecture with colorful open-source cybernetic tech, automated tides, and neon salt-crusted docks—Juniper Finch (23) and Tobias Wu (24) infiltrate Councilman Orville Crane's Pier 14 offshore auction barge to recover Eleanor Finch's encrypted black-box telemetry before an engineered floodgate failure submerges the North Quay worker-owned collective.",
    cast: [
      {
        name: 'Juniper Finch',
        role: 'Lead Diagnostic Technician · North Quay Collective',
        imageUrl: '/images/cast/silt-line/juniper-finch.webp',
        descriptor:
          '23-year-old lead diagnostic technician at the North Quay worker-owned workshop. Razor-sharp, hyper-focused, and hardened by years of municipal neglect, she navigates the world through an augmented optical monocle that visualizes mechanical telemetry and institutional deception, though over-extension triggers paralyzing sensory overload.',
      },
      {
        name: 'Tobias Wu',
        role: 'Acoustic Telemetry Specialist · Co-Op Sound Engineer',
        imageUrl: '/images/cast/silt-line/tobias-wu.webp',
        descriptor:
          '24-year-old acoustic telemetry specialist and co-op sound-technician facing housing displacement alongside his collective. Grounded, patient, and tactically decisive, he uses acoustic resonance instrumentation not only for mechanical diagnostics but as a vital neuro-acoustic anchor to pull Juniper out of cognitive feedback loops.',
      },
      {
        name: 'Orville Crane',
        role: 'Municipal Councilor & Infrastructure Developer',
        imageUrl: '/images/cast/silt-line/orville-crane.webp',
        descriptor:
          "Civic industrialist, municipal council member, and private infrastructure developer who orchestrates 'natural' disasters to clear real estate and extract recovery capital. Smooth, pragmatically ruthless, and impeccably tailored, he views the working-class waterfront as fiscal deadweight that must be cleansed by the sea to build high-yield luxury enclaves.",
      },
      {
        name: 'John Anderson',
        role: 'Chief Maritime Inspector',
        imageUrl: '/images/cast/silt-line/john-anderson.webp',
        descriptor:
          "Weathered chief maritime inspector whose silence was purchased a decade ago during Eleanor Finch's disappearance. Bound by bureaucratic weariness, pensions, and survivalist cynicism, he maintains Crane's perimeter until commanded to participate in outright murder and cultural arson.",
      },
      {
        name: 'Inspector Bram Halloway',
        role: 'Harbor District Investigator · Undercover Mentor',
        imageUrl: '/images/cast/silt-line/inspector-bram-halloway.webp',
        descriptor:
          "A seasoned, honest Harbor District investigator caught between rigid precinct bureaucracy and his obligation to protect the city's waterfront communities. Respecting Juniper's sharp mind and fond memories of her mother, he serves as an undercover mentor who feeds the kids discreet tips while running interference with municipal security.",
      },
    ],
    episode1Synopsis: {
      episodeLabel: 'Production Synopsis · 3-Beat Animated Pilot (32 min)',
      title: 'The Silt Line — North Quay & Pier 14',
      duration: '32 min (3 Story Beats: 10.5 min · 11.5 min · 10 min)',
      logline:
        "When a predatory municipal councilor stages an automated floodgate failure to collect recovery bonds and seize Port Marrow's worker-owned waterfront collective, a sensory-strained 23-year-old technician and her sound-engineer partner infiltrate an offshore auction to secure her missing mother's black-box telemetry before their district is submerged.",
      synopsis:
        "In the retro-futuristic coastal city of Port Marrow, 23-year-old diagnostic technician Juniper Finch and co-op sound engineer Tobias Wu (24) face the imminent destruction of the North Quay Municipal Workshop—a worker-owned collective supporting displaced maritime laborers. The threat comes via Councilman Orville Crane, who has engineered a deliberate failure of the automated tidal surge barriers, framing it as an 'unavoidable climate event' to default lower-quay parcels, collect billions in municipal recovery bonds, and rezone the submerged district under private 'green renewal' charters. Utilizing her augmented deductive monocle despite the blinding cognitive migraines it inflicts, Juniper decodes municipal telemetry embedded in the eviction writ, pinpointing Crane's offshore auction barge at Pier 14 where the decommissioned floodgate controls and her vanished mother Eleanor's encrypted black-box ledger are being sold off. Disguised in dockers' oilskins, Juniper and Tobias infiltrate the barge's iron catwalks. In the lower hold, Chief Inspector Bram Halloway reaches his breaking point when Crane hands him an incendiary flare and orders him to burn Eleanor's original flood baseline archives and quietly ensure the whistleblowing youths drown in the slipway. Horrified by the cost of his decade-long complicity, Halloway hesitates while Juniper taps the auction feed, suffering a sensory seizure as Eleanor's decrypted voice reveals the flood is a manufactured market play. Cornered in Crane's private gallery, Juniper rejects Crane's offer to buy her silence; Tobias sacrifices his custom acoustic hardware to blow out the panoramic windows with a sonic blast. As enforcers swarm the slipway, Halloway enacts his redemption by manually locking the hydraulic blast gates from the outside, trapping himself with Crane's guards to guarantee Juniper and Tobias escape into the storm with the ledger, ready to expose the engineered deluge.",
      chapter1Title: 'Chapter 1 (Beat 1): Hook & Context: The Manufactured Surge',
      chapter1Duration: '10.5 min · Opening Story Beat',
      chapter1Synopsis:
        "Establish the adult socioeconomic stakes of the North Quay worker-owned workshop, ground Crane's scheme in disaster capitalism, and demonstrate Juniper's sensory vulnerability as she decodes the eviction writ telemetry.",
    },
    episodes: [
      {
        number: 1,
        title: 'Hook & Context: The Manufactured Surge',
        duration: '10.5 min',
        synopsis:
          "Establish the adult socioeconomic stakes of the North Quay worker-owned workshop, ground Crane's scheme in disaster capitalism, and demonstrate Juniper's sensory vulnerability.",
      },
      {
        number: 2,
        title: 'Infiltration & The Moral Crucible',
        duration: '11.5 min',
        synopsis:
          "Escalate procedural tension through forensic infiltration, introduce Halloway's moral crossroads when ordered to destroy Eleanor's legacy, and uncover Eleanor's black-box cipher.",
      },
      {
        number: 3,
        title: 'Climax & Escape: The Silt Line Defiance',
        duration: '10 min',
        synopsis:
          "Deliver an emotionally grounded climax where Crane's extortion is shattered by sacrificial tech and Halloway achieves moral redemption by locking down the escape corridor.",
      },
    ],
  },
  {
    cardId: 'documentary',
    showTitle: 'The Long Thought',
    format: 'Historical Documentary · 5-Part Series',
    genre: 'Global History of Science & Technology',
    artStyle: 'Era-Accurate Archival Realism (1950s 16mm Grain → 1980s CRT → Modern 4K)',
    duration: '200 min Series (5 × 40 min) · Ep 1: 40 min',
    continuityLock:
      '2 Recurring Witnesses (Dr. Amira Hassan & Kenji Sato) · 12 Global Cities · Strict Period Guardrails',
    unitLabel: 'Documentary Episodes (5)',
    artLock:
      'Period accuracy is the rule of the picture. A 1956 lab has period wardrobe, film grain, and the machines of that year — no flat screens, no phones. A present-day chapter looks like now. The same two witnesses, Dr. Amira Hassan and Kenji Sato, keep the same faces across every era they appear in.',
    concept:
      'The Long Thought is a five-episode documentary on the rise and trajectory of artificial intelligence and the question of superintelligence. It is global, not a single-country story: Manchester and Tokyo in the early labs, a Nairobi records room and a Seoul chip floor when machines became useful, a Lagos newsroom and a São Paulo classroom when the public arrived, then one present day in Manila, Accra, and Rotterdam, and a final chapter that refuses both utopia and doom. Lock the narrator and the two witnesses. Keep every chapter’s wardrobe, rooms, and cities accurate to that year.',
    logline:
      'A five-part documentary follows intelligence — built, borrowed, and still unfinished — from the first useful machines to the question of a system smarter than its makers.',
    seriesSynopsis:
      'Spanning seventy years and twelve cities across five continents, The Long Thought is a five-part, 200-minute documentary series tracing humanity’s attempt to externalize reasoning—from 1956 relay rooms in Manchester and Tokyo to contemporary foundation-model infrastructure and the governance horizon of superintelligence. Anchored by recurring on-camera witnesses Dr. Amira Hassan (Cairo/London) and Kenji Sato (Osaka/Tokyo), SceneFlow’s Historical Style Guardrails lock period-authentic lenses, wardrobe, and room geometry per decade while automatically weaving transcript-synced archival cutaways, schematics, and multi-language narration.',
    storyline:
      'Two witnesses carry the series. Dr. Amira Hassan starts in a Cairo lecture hall and later works between Cairo and London. Kenji Sato starts on an Osaka factory floor and later in a research lab. A calm narrator ties the chapters. The pictures never cheat the year. Early episodes cannot contain a smartphone. The present cannot be dressed as the 1950s. The last episode does not predict a winner. It asks what a system smarter than the people who built it would owe the people who never got a vote.',
    cast: [
      {
        name: 'Dr. Amira Hassan',
        role: 'Lead Witness · Multi-Era Locked Identity',
        descriptor:
          'Mathematical Logician & AI Governance Scholar. Appears in 1980s Cairo/Paris archival recreations (age 28) and present-day 4K London interview plates (age 64) with locked facial structure and vocal cadence.',
      },
      {
        name: 'Kenji Sato',
        role: 'Co-Lead Witness · Multi-Era Locked Identity',
        descriptor:
          'Industrial Control & Semiconductor Engineer. Tracked from 1980s Osaka/Seoul fabrication floors to contemporary Tokyo robotics archives with natural micro-expressions and lip-sync.',
      },
      {
        name: 'The Chronicler (Narrator)',
        role: 'Documentary Voice-of-God · 4-Language Neural Lock',
        descriptor:
          'Measured, unsensationalist documentary narrator driving transcript-timed archival B-roll and localized audio mixes in English, Spanish, Chinese, and Arabic.',
      },
      {
        name: 'Historical Lab & Field Ensemble',
        role: 'Period-Guarded Re-Enactment Cast (1956–Present)',
        descriptor:
          '1956 Manchester and Tokyo computing pioneers, 1989 Nairobi hospital records analysts, and present-day practitioners in Manila, Accra, and Rotterdam—strictly filtered against modern anachronisms.',
      },
    ],
    episode1Synopsis: {
      episodeLabel: 'Episode 1 Synopsis · Series Premiere (5 Chapters)',
      title: 'Episode 1: The Room with the Switches (1950–1968)',
      duration: '40 min (5 Chapters · Chapter 1 Live Proof: 6 min)',
      logline:
        'In post-war Manchester, Princeton, and Tokyo, a handful of mathematicians and relay engineers wire rooms the size of gymnasiums to test whether a machine can hold a rule and change its mind.',
      synopsis:
        'Episode 1 reconstructs the physical and philosophical birth of machine intelligence between 1950 and 1968. Moving between 16mm archival-grade recreations of Manchester’s Ferranti Mark 1, Tokyo’s ETL Mark III relay room, and Dartmouth’s 1956 summer study, Dr. Amira Hassan and Kenji Sato examine the artifacts their mentors left behind—showing how early researchers mistook formal logic for human common sense, yet laid the switching architecture that still governs modern compute.',
      chapter1Title: 'Chapter 1: The Relay That Remembered (Manchester & Tokyo, 1956)',
      chapter1Duration: '6 min · Initial Chapter Proof',
      chapter1Synopsis:
        'Shot in locked 1956 16mm grain with zero modern artifacts, engineers in wool waistcoats trace a fault across clattering electromagnetic relays in Manchester and Tokyo, intercut with crisp 4K present-day interview plates of Amira Hassan and Kenji Sato holding original 5-hole punched tape—closing on a single toggle switch left on through the night.',
    },
    episodes: [
      {
        number: 1,
        title: 'The Room with the Switches',
        duration: '40 min',
        synopsis:
          'Mid-century labs in Manchester, Princeton, and Tokyo. Researchers in period dress stand over machines that do one clever thing in a loud room. Amira’s teacher, on a later interview tape, describes the hope without using a single object from the future. Kenji’s uncle services a factory controller the size of a wardrobe. The chapter ends on a switch left in the on position overnight.',
      },
      {
        number: 2,
        title: 'The Useful Machine',
        duration: '40 min',
        synopsis:
          'The 1980s and 1990s. An expert system in a Nairobi hospital records room, a chip floor in Seoul, a translation office in Paris. Beige terminals, CRT glow, clothing and cars of that decade. Amira, young, watches a program suggest a diagnosis a senior clinician rejects. Kenji sees a line stop because a sensor trusted itself. Useful, and already arguing with the people beside it.',
      },
      {
        number: 3,
        title: 'The Public Arrival',
        duration: '40 min',
        synopsis:
          'The 2010s. A Lagos newsroom, a São Paulo classroom, a Berlin kitchen where a phone answers a question a child asked out loud. The model has left the lab. Amira is now the person reporters call. Kenji’s factory posts a notice that the night shift will “consult the system.” The chapter holds on faces reading a screen, not on the screen.',
      },
      {
        number: 4,
        title: 'The Acceleration',
        duration: '40 min',
        synopsis:
          'One present day, three cities. A nurse in Manila, a composer in Accra, a dock planner in Rotterdam. Each uses a system that finishes a sentence they started. The narrator counts what sped up and who was not in the room when the terms were set. Amira and Kenji, older, compare the notices on their doors. The pictures are contemporary: current dress, current streets, current light.',
      },
      {
        number: 5,
        title: 'The Question Ahead',
        duration: '40 min',
        synopsis:
          'The superintelligence horizon, told as a question rather than a prophecy. Amira and Kenji sit in a quiet archive — papers, photographs, and a machine that is not pretending to be a person. They ask what a system smarter than its makers would owe the nurse, the composer, the dock planner, and the people who never touched the switch. The series does not answer. It leaves the obligation in the room.',
      },
    ],
  },
  {
    cardId: 'training',
    showTitle: 'Five Plates',
    format: 'Instructional Series · 5-Module Course',
    genre: 'Hands-On Culinary Curriculum',
    artStyle: 'Natural Daylight Studio · Clean Overhead & Bench Coverage',
    duration: '75 min Course (5 × 15 min) · Module 1: 15 min',
    continuityLock:
      '1 Locked Instructor (Chef Lila Mensah) · 2 Apprentice Cohort Cooks · 1 Harbor Street Teaching Kitchen · 5 Progressive Plates',
    unitLabel: 'Course Modules (5)',
    artLock:
      'One locked chef. Chef Lila Mensah, the same face, the same white coat, the same close-cropped hair, in the same Harbor Street teaching kitchen — same tiles, same pots, same window — from the broth to the dessert.',
    concept:
      'Five Plates is a five-module culinary course taught by one chef in one kitchen. Chef Lila Mensah teaches five meals that build on each other: a clear broth, a bread, a vegetable main that can feed a class, a celebration roast, and a dessert that uses the skills of the first four. Learners see the same instructor, the same coat, and the same Harbor Street kitchen in every module. Each module is setup, demonstration, and a check before the next plate.',
    logline:
      'One chef, one kitchen, five meals — each plate teaching the hands what the next plate will need.',
    seriesSynopsis:
      'Designed as an enterprise-grade, multi-module instructional curriculum, Five Plates follows Chef Lila Mensah across five 15-minute lessons (75 minutes total) inside the locked Harbor Street Teaching Kitchen. Unlike avatar slide-readers that cannot demonstrate physical craft, SceneFlow locks Chef Mensah’s face, double-breasted coat, knife station, and green ceramic wall tiles across A-Cam medium teaching beats, B-Cam 90° overhead bench demonstrations, and C-Cam macro simmer/crumb inspections—building cumulative culinary competency from a foundational clear broth to a five-plate graduation service.',
    storyline:
      'Chef Lila Mensah does not change wigs, kitchens, or personalities between modules. The course is a sequence, not a pile of clips. Students learn heat and salt in the broth, time and touch in the bread, feeding a group with the vegetable main, holding a celebration plate, and finishing with a dessert that depends on everything before it. The last module is the check: the class cooks the five plates as one meal, and Lila is still the person who started the broth.',
    cast: [
      {
        name: 'Chef Lila Mensah',
        role: 'Lead Instructor · Locked Identity & Wardrobe',
        descriptor:
          'Executive Chef-Instructor (38). Crisp white double-breasted chef coat, slate apron, close-cropped hair; maintains identical facial geometry, hand continuity, and calm pedagogical authority across all 5 modules.',
      },
      {
        name: 'Marcus Cole',
        role: 'Apprentice Cohort Cook · Locked Character Sheet',
        descriptor:
          'First-Year Culinary Student (26). Navy apprentice jacket at Bench #2; executes live technique checks, heat adjustments, and troubleshooting diagnostics.',
      },
      {
        name: 'Priya Nair',
        role: 'Apprentice Cohort Cook · Locked Character Sheet',
        descriptor:
          'First-Year Culinary Student (24). Charcoal apprentice jacket at Bench #3; demonstrates seasoning calibration, dough proofing checks, and family-style plating.',
      },
      {
        name: 'Harbor Street Teaching Kitchen',
        role: 'Locked Studio Set · 3-Camera Instructional Rig',
        descriptor:
          'Daylight-lit industrial brick and green-tile studio with brushed-steel island, heavy copper stockpots, and synced callout graphics across A-Cam, 90° Overhead B-Cam, and Macro C-Cam.',
      },
    ],
    episode1Synopsis: {
      episodeLabel: 'Episode 1 (Module 1) Synopsis · Course Foundation (3 Chapters)',
      title: 'Module 1: The Broth — Extraction, Clarity & Heat Control',
      duration: '15 min (3 Chapters · Chapter 1 Live Proof: 5 min)',
      logline:
        'Chef Lila Mensah teaches heat management, aromatics, and skimming discipline through a crystal-clear foundation broth that powers the rest of the curriculum.',
      synopsis:
        'In Module 1, Chef Lila Mensah establishes the Harbor Street workbench and teaches the foundational skill of the course: transforming cold water, roasted bones or root vegetables, and aromatics into a clear, structured broth. Structured into three instructional chapters—(1) Cold Start & Knife Mise en Place, (2) The Convection Simmer & Skim, and (3) Late-Stage Salt Calibration & Clarity Check—learners master thermal control before touching flour or roast proteins in later modules.',
      chapter1Title: 'Chapter 1: Cold Water, Clean Bones & The First Simmer',
      chapter1Duration: '5 min · Initial Chapter Proof',
      chapter1Synopsis:
        'Opening on A-Cam in the daylight-balanced Harbor Street Kitchen, Chef Lila Mensah introduces the five-plate syllabus, switches to a locked 90° overhead B-Cam to demonstrate uniform mirepoix cuts and cold-water submersion, and brings the stockpot to its first lazy convection bubble alongside apprentices Marcus and Priya.',
    },
    episodes: [
      {
        number: 1,
        title: 'The Broth',
        duration: '15 min',
        synopsis:
          'Lila starts with a clear broth: knife, bones or vegetables, heat, and patience. She shows the simmer, the skim, and the moment salt goes in. The kitchen, the coat, and her face are established as the locked set. The check is a spoonful that tastes finished, not cloudy.',
      },
      {
        number: 2,
        title: 'The Bread',
        duration: '15 min',
        synopsis:
          'Same bench, same chef. Dough, time, and the feel of a proved loaf. Lila ties the broth’s lesson about patience to the wait the dough requires. Students shape, score, and bake. The check is a crumb that is open, not gummy, and a note on what they would change next time.',
      },
      {
        number: 3,
        title: 'The Vegetable Main',
        duration: '15 min',
        synopsis:
          'A pan of greens and grains that has to feed the whole class, not a camera. Lila shows a sauce built from the broth, seasoning for a group, and how to hold color in the vegetables. The check is a plate that is the same in the first bowl and the last.',
      },
      {
        number: 4,
        title: 'The Celebration Roast',
        duration: '15 min',
        synopsis:
          'A center plate for a night that matters: roast, rest, and a side that uses yesterday’s bread. Lila keeps the same station and the same voice while the stakes of the plate go up. The check is carving for a table, not a single hero shot.',
      },
      {
        number: 5,
        title: 'The Last Sweet',
        duration: '15 min',
        synopsis:
          'A dessert that needs the heat control of module 1, the timing of module 2, and the seasoning eye of module 3. Then the class sets all five plates as one meal. Lila walks the pass in the same coat, in the same kitchen. The course turns from lessons into a service.',
      },
    ],
  },
  {
    cardId: 'podcast',
    showTitle: 'The Midnight Frequency',
    format: '6-Episode Creator Channel & Video Podcast Series · Hybrid Studio Upload + AI Cinema',
    genre: 'Investigative Mystery, Hidden History & Science Lore',
    artStyle:
      'Hybrid Warm Broadcast Studio Desk (Uploaded Live Camera) + Anamorphic Period & Deep-Sea Cinematic Reconstructions',
    duration: '190 min Season (6 × 30–34 min) · Ep 1: 32 min',
    continuityLock:
      'Host Devon Vance (Live Studio Upload), Orson the Brass Automaton Owl (Co-Host), Captain Nils Lindqvist (1928 Reconstruction) & Locked Midnight Studio Desk',
    unitLabel: 'Season 1 Investigative Episodes (6)',
    artLock:
      'Seamless match-cuts between Devon Vance’s warm walnut-and-neon broadcast studio desk (uploaded live camera feed), recurring brass automaton sidekick Orson on the desk perch, and photorealistic 35mm period reconstructions of 1928 Arctic acoustic telegraph outposts and deep-ocean sonar vaults.',
    concept:
      'Combine uploaded live podcast camera clips with SceneFlow-generated cinematic reconstructions and a locked desk companion to produce weekly high-retention investigative mystery episodes—then auto-dub into global languages for YouTube and Spotify Video.',
    logline:
      'From a late-night broadcast desk, investigative host Devon Vance and his skeptical automaton co-host unpack declassified engineering mysteries—cutting seamlessly from live studio commentary into cinema-grade historical reconstructions.',
    seriesSynopsis:
      'Built for the new wave of narrative YouTube channels and video podcasters, The Midnight Frequency demonstrates how a solo creator turns a recorded studio microphone track and live webcam/camera clips into a television-grade investigative series. Across six 32-minute episodes, host Devon Vance uploads his live studio desk segments and intercuts them with SceneFlow-generated cinematic reconstructions, blueprint overlays, and his recurring desk sidekick Orson—ending each episode by publishing localized multi-language streams for global channel growth.',
    storyline:
      'In Episode 1, Devon Vance opens on his uploaded live studio camera feed holding a declassified 1928 brass telegraph cylinder recovered from Spitzbergen. As he narrates the disappearance of acoustic physicist Captain Nils Lindqvist’s Arctic listening post, SceneFlow cuts seamlessly from the studio desk into a howling 1928 Svalbard blizzard where Lindqvist’s crew hears a rhythmic sub-glacial pulse twelve miles beneath the ice. Returning to the studio desk for skeptical banter with Orson, Devon walks viewers through the physical acoustics, declassified sonar logs, and the final night inside the ice cavern—proving how one creator can deliver theatrical storytelling every week.',
    cast: [
      {
        name: 'Devon Vance',
        role: 'Lead Host · Uploaded Live Studio Camera & Locked Double',
        descriptor:
          'Investigative Podcast Host (36). Charcoal henley under a tailored slate chore jacket, broadcast boom mic on a brass arm, warm key light against acoustic walnut panels and cyan LED rim spill.',
      },
      {
        name: 'Orson',
        role: 'Co-Host Companion · Locked 3D/Photoreal Character Asset',
        descriptor:
          'Clockwork Brass Barn Owl perched beside the studio mixer; articulated copper feathers, amber glass aperture eyes that widen or squint in comedic skepticism during desk banter.',
      },
      {
        name: 'Captain Nils Lindqvist',
        role: 'Historical Lead · 1928 Svalbard Reconstruction Cast',
        descriptor:
          'Norwegian Acoustic Telegraph Engineer (48). Frost-encrusted sheepskin greatcoat, Bakelite headphones, ice-rimmed beard lit by kerosene lantern glow.',
      },
      {
        name: 'Dr. Astrid Solberg',
        role: 'Historical Co-Lead · 1928 Seismologist Cast',
        descriptor:
          'Expedition Geophysicist (34). Heavy cable-knit wool sweater, brass tuning-fork galvanometer, ink-stained leather logbook in the 1928 listening hut.',
      },
    ],
    episode1Synopsis: {
      episodeLabel: 'Episode 1 Synopsis · Hybrid Creator & Podcast Pilot (6 Chapters)',
      title: 'Episode 1: The Svalbard Sub-Glacial Bell',
      duration: '32 min (Hybrid Live Studio + 1928 Arctic Reconstructions)',
      logline:
        'In 1928, an Arctic radio outpost recorded a rhythmic metallic chime two miles beneath the glacier—then vanished leaving their tea still warm.',
      synopsis:
        'Host Devon Vance uploads his live studio desk camera takes and pairs them with SceneFlow cinematic reconstructions of the 1928 Lindqvist Expedition, guiding viewers from the initial mystery hook through the declassified acoustic evidence and the rational geological twist.',
      chapter1Title: 'Chapter 1: The Cylinder on the Desk & The 82° North Signal',
      chapter1Duration: '5.5 min · Live Studio Hook to 1928 Blizzard Match-Cut',
      chapter1Synopsis:
        'Devon sets a corroded 1928 brass wax-cylinder case onto the studio desk beside Orson and plays the original low-frequency recording—triggering a seamless match-cut from the glowing studio VU meter into the freezing 1928 Svalbard listening post.',
    },
    episodes: [
      {
        number: 1,
        title: 'The Svalbard Sub-Glacial Bell',
        duration: '32 min',
        synopsis:
          'Devon and Orson investigate the 1928 disappearance of an Arctic acoustic telegraph crew who recorded a rhythmic chime beneath two miles of pack ice.',
      },
      {
        number: 2,
        title: 'The Glass Library of Alexandria',
        duration: '30 min',
        synopsis:
          'How a 1963 deep-desert archaeological survey uncovered vitrified subterranean vaults aligned with ancient astronomical sightlines.',
      },
      {
        number: 3,
        title: 'Flight 19 & The Bermuda Magnetometer',
        duration: '34 min',
        synopsis:
          'Declassified naval compass logs and cockpit reconstructions reveal what really happened inside the 1945 night storm.',
      },
      {
        number: 4,
        title: 'The Clockwork Automaton of Prague',
        duration: '31 min',
        synopsis:
          'A 17th-century guild master builds a mechanical scribe whose surviving gears encode a cipher nobody solved for three hundred years.',
      },
      {
        number: 5,
        title: 'The Mariana Trench Echo',
        duration: '33 min',
        synopsis:
          'In 1977, a deep-ocean hydrophone array tracked a 28-hertz acoustic signature moving against the Pacific abyssal current.',
      },
      {
        number: 6,
        title: 'The Carrington Vault',
        duration: '30 min',
        synopsis:
          'When the 1859 solar superstorm set telegraph wires ablaze, two operators in Boston and Portland kept transmitting with the batteries unplugged.',
      },
    ],
  },
  {
    cardId: 'memoir',
    showTitle: 'Letters Across the Water',
    format: '1-Hour+ Feature Film OR 6-Episode Family Legacy Series · Hybrid Interview + Period Reenactment',
    genre: 'Biographical Family Memoir & Historical Reenactment Series',
    artStyle:
      'Warm 4K Living-Room Interview Uploads + Lush 1958–1978 Period Harbor, Street & Bakery Reenactments',
    duration: '68 min Feature Film OR 6 × 11-min Episodes (360+ Directed Frames)',
    continuityLock:
      'Elena Rossi-Chen at Age 82 (Uploaded Interview) & Age 14/22/30 (Locked Cast), Mateo Chen at Age 24/32, & The 1966 Leather Recipe Trunk',
    unitLabel: 'Memoir Chapters / Episodes (6)',
    artLock:
      'Age-locked facial and wardrobe continuity bridging uploaded smartphone/camera interviews of 82-year-old Elena with culturally authentic 1958 Mediterranean streets, 1966 Naples harbor piers, and the 1974 corner bakery—engineered for long-form storytelling unsustainable in short-form AI clip tools.',
    concept:
      'Turn recorded family interviews, voice notes, and vintage photographs into an engaging 1-hour+ biographical feature or multi-episode series—recreating unfilmed life chapters with authentic people, locations, culture, and historical context.',
    logline:
      'At her 80th family reunion, an 82-year-old matriarch shares how a rained-out 1966 harbor departure and a handwritten sourdough starter recipe built a three-generation neighborhood institution.',
    seriesSynopsis:
      'Designed for solo video entrepreneurs, boutique agencies, and families preserving multi-generational heritage, Letters Across the Water showcases how SceneFlow transforms a recorded living-room interview and everyday family photos into an engaging 68-minute biographical feature—or a bingeable 6-episode life series. Uploading real interview clips of 82-year-old Elena Rossi-Chen, the producer uses SceneFlow’s Continuity Lock, Cultural Time-Capsule Engine, and FlowDirector to reenact Elena and her late husband Mateo across decades—bringing unfilmed memories to life with emotional and historical authenticity.',
    storyline:
      'Opening in a sunlit modern dining room where 82-year-old Elena holds a weathered 1966 brass-clasped leather recipe notebook (uploaded live interview clip), her voice carries us into a rain-slicked 1966 port where 22-year-old Elena clutches the exact same notebook at the gangway. Across five chapters, we witness her meeting young ship’s carpenter Mateo on the ocean crossing, their first winter firing a second-hand brick oven in a snowbound new city, the night the neighborhood rallied to save their flooded bakery in 1978, and the present-day three-generation family reunion where her granddaughter opens the same recipe book.',
    cast: [
      {
        name: 'Elena Rossi-Chen (Age 82)',
        role: 'Present-Day Storyteller · Uploaded Family Interview Clip',
        descriptor:
          'Warm 82-year-old matriarch in an ivory cashmere shawl, silver hair, holding the worn 1966 brown leather recipe notebook in a sunlit living room.',
      },
      {
        name: 'Young Elena Rossi (Age 22, 1966)',
        role: 'Period Reenactment Lead · Age-Locked Character Sheet',
        descriptor:
          'Young Italian woman (22) with identical hazel eyes and facial structure to Present-Day Elena; 1966 navy wool belted trench coat, silk headscarf, clutching the new brown leather recipe notebook.',
      },
      {
        name: 'Young Mateo Chen (Age 24, 1966)',
        role: 'Period Reenactment Co-Lead · Locked Character Sheet',
        descriptor:
          'Young ship’s carpenter and baker (24); rolled-sleeve chambray work shirt, canvas tool apron, warm reassuring smile under 1960s tungsten lantern light.',
      },
      {
        name: 'Maya Chen (Age 26, Present Day)',
        role: 'Granddaughter · Reunion Host & Third-Generation Baker',
        descriptor:
          'Elena’s granddaughter (26) in a linen baker’s apron setting the long family reunion table under warm courtyard string lights.',
      },
    ],
    episode1Synopsis: {
      episodeLabel: 'Commissioned Memoir Overview · 5-Chapter Legacy Film',
      title: 'Letters Across the Water: The Rossi-Chen Family Story',
      duration: '28 min Complete Legacy Film · Chapter 1 Proof: 5.5 min',
      logline:
        'One leather recipe book, two oceans, and sixty years of family memory brought from spoken interview to cinema screen.',
      synopsis:
        'Combining real family interview footage and scanned keepsakes with SceneFlow period reenactments, this commissioned memoir turns spoken oral history into a family heirloom—and demonstrates a scalable high-margin service business for creators.',
      chapter1Title: 'Chapter 1: Pier 14 & The Cedar Trunk (1966)',
      chapter1Duration: '5.5 min · Interview Upload to 1966 Harbor Reenactment',
      chapter1Synopsis:
        'Present-day Elena opens her 1966 leather notebook to a pressed olive leaf; as she describes the rain on Pier 14, the frame transitions to 22-year-old Elena standing on the misty 1966 steamer gangway holding the exact same notebook.',
    },
    episodes: [
      {
        number: 1,
        title: 'Pier 14 & The Cedar Trunk (1966)',
        duration: '5.5 min',
        synopsis:
          'From Elena’s living-room interview to the rain-swept 1966 harbor departure with one suitcase and her mother’s recipe notebook.',
      },
      {
        number: 2,
        title: 'The Steerage Deck & The Carpenter’s Table',
        duration: '5.5 min',
        synopsis:
          'Mid-Atlantic crossing: young Mateo repairs Elena’s broken trunk clasp and shares a pot of ginger tea during an Atlantic gale.',
      },
      {
        number: 3,
        title: 'The First Brick Oven on Mulberry Street (1974)',
        duration: '6 min',
        synopsis:
          'Firing the second-hand stone oven at 4:00 A.M. in their first tiny storefront as snow piles against the glass.',
      },
      {
        number: 4,
        title: 'The Great Flood of ’78 & The Neighborhood Line',
        duration: '5.5 min',
        synopsis:
          'When a burst water main floods the basement flour cellar, thirty neighbors form a bucket brigade to save the morning bake.',
      },
      {
        number: 5,
        title: 'Sixty Years at One Table (The Reunion)',
        duration: '5.5 min',
        synopsis:
          'Three generations gather under courtyard lights as granddaughter Maya pulls the original 1966 hearth loaf from the oven.',
      },
    ],
  },
]

const SERIES_BY_CARD: Record<ExampleSeriesInput['cardId'], ExampleSeriesInput> = {
  drama: EXAMPLE_SERIES_INPUTS[0],
  animation: EXAMPLE_SERIES_INPUTS[1],
  documentary: EXAMPLE_SERIES_INPUTS[2],
  training: EXAMPLE_SERIES_INPUTS[3],
  podcast: EXAMPLE_SERIES_INPUTS[4],
  memoir: EXAMPLE_SERIES_INPUTS[5],
}

export function getExampleSeriesInput(cardId: string): ExampleSeriesInput | null {
  if (
    cardId === 'drama' ||
    cardId === 'animation' ||
    cardId === 'documentary' ||
    cardId === 'training' ||
    cardId === 'podcast' ||
    cardId === 'memoir'
  ) {
    return SERIES_BY_CARD[cardId]
  }
  return null
}

export function formatSeriesInput(series: ExampleSeriesInput): string {
  const castLines = series.cast
    .map((member) => `- ${member.name} (${member.role}): ${member.descriptor}`)
    .join('\n')
  const episodes = series.episodes
    .map((episode) => `${episode.number}. ${episode.title} (${episode.duration})\n${episode.synopsis}`)
    .join('\n\n')
  return [
    series.showTitle,
    `Format: ${series.format}`,
    `Genre: ${series.genre}`,
    `Art Style: ${series.artStyle}`,
    `Duration: ${series.duration}`,
    `Continuity Lock: ${series.continuityLock}`,
    series.artLock,
    '',
    'Create Series input',
    series.concept,
    '',
    'Series Synopsis',
    series.seriesSynopsis,
    '',
    'Cast & Continuity Locks',
    castLines,
    '',
    series.episode1Synopsis.episodeLabel,
    `${series.episode1Synopsis.title} (${series.episode1Synopsis.duration})`,
    series.episode1Synopsis.synopsis,
    `${series.episode1Synopsis.chapter1Title} (${series.episode1Synopsis.chapter1Duration}): ${series.episode1Synopsis.chapter1Synopsis}`,
    '',
    'Storyline',
    series.logline,
    '',
    series.storyline,
    '',
    series.unitLabel,
    episodes,
  ].join('\n')
}
