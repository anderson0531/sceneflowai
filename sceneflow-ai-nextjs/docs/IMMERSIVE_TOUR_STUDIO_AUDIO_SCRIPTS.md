# SceneFlow Immersive Tour™ — Studio Audio Replacement Scripts

Every filename below is **100% auto-wired** in the player (`tourNarration.ts` + `demoDeepContent.ts`).
Drop your studio **`.wav` or `.mp3`** files into `public/media/property-tours/demo/`, then run:

```bash
npm run tour:publish-local -- --dry-run
npm run tour:publish-local
```

*(The publisher automatically converts `.wav` → `128 kbps .mp3`, uploads to Vercel Blob CDN with cache-busting on overwrites, and updates `src/lib/propertyTours/demoMediaUrls.ts`!)*

---

## Priority A — Room Perspective Descriptions (`persp-{space}-{e|s|w}-en.wav`) — 27 Segments
*(These play when a buyer clicks `← / →` to inspect View 2 `90° R`, View 3 `180°`, or View 4 `90° L` inside each room. Currently falling back to on-demand TTS!)*

### Coastal Aerial & Arrival (`aerial`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-aerial-e-en.wav` | Facing East toward the private arrival court and architectural street facade. Gated motor court privacy, coastal olive landscaping, and clean horizontal rooflines establish an understated Malibu arrival. |
| View 3 (`180°`) | `persp-aerial-s-en.wav` | Gliding South directly from the coastal bluff into the oceanfront Great Room, revealing the uninterrupted indoor-outdoor axis connecting arrival, living, and horizon. |
| View 4 (`90° L`) | `persp-aerial-w-en.wav` | Looking West over the Pacific sunset horizon and illuminated twilight deck. Direct western exposure captures year-round California sunsets across the infinity edge. |

### Oceanfront Great Room (`great-room`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-great-room-e-en.wav` | Facing East toward the floor-to-ceiling honed limestone fireplace and bespoke white oak built-ins. This warm focal wall anchors evening conversation and can also accommodate a custom glass wine cellar. |
| View 3 (`180°`) | `persp-great-room-s-en.wav` | Looking South toward the sculptural floating white oak staircase and double-height gallery foyer. Clean sightlines welcome guests directly from the front entry into the ocean panorama. |
| View 4 (`90° L`) | `persp-great-room-w-en.wav` | Facing West across the open dining pavilion into the Chef Kitchen island. Uninterrupted circulation makes hosting thirty-five guests or quiet family dinners equally effortless. |

### Chef's Kitchen Remodel (`kitchen`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-kitchen-e-en.wav` | Looking East from the quartzite island across the open dining table into the living area. Hosts remain part of every conversation while keeping prep sightlines clean and bright. |
| View 3 (`180°`) | `persp-kitchen-s-en.wav` | Facing South toward the limestone hearth and Great Room lounge. Natural white oak flooring carries continuously across both rooms for cohesive architectural flow. |
| View 4 (`90° L`) | `persp-kitchen-w-en.wav` | Facing West directly toward the retractable oceanfront sliders and pool terrace—ideal for effortless indoor-outdoor catering and sunset aperitifs. |

### Primary Ocean Suite (`primary-suite`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-primary-suite-e-en.wav` | Facing East inside the Primary Suite toward the private limestone fireplace and quiet reading lounge—a serene morning sanctuary separated acoustically from the main entertaining wing. |
| View 3 (`180°`) | `persp-primary-suite-s-en.wav` | Looking South toward the private gallery hallway, bespoke walk-in dressing closets, and spa bath wing—combining boutique hotel organization with oceanfront calm. |
| View 4 (`90° L`) | `persp-primary-suite-w-en.wav` | Facing West along the elevated Malibu coastline and private bluff overlook. Enjoy unobstructed coastal breezes and golden afternoon light directly from the primary wing. |

### Remote Executive Office (`office`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-office-e-en.wav` | Facing East toward the bespoke floor-to-ceiling fluted walnut library wall with integrated museum shelves, concealed file credenzas, and 97-CRI Lutron broadcast video-conference lighting. |
| View 3 (`180°`) | `persp-office-s-en.wav` | Looking South toward the acoustic STC-58 double-laminated pocket entry doors, quiet leather reading alcove, and concealed Taj Mahal quartzite espresso and sparkling water refreshment bar. |
| View 4 (`90° L`) | `persp-office-w-en.wav` | Facing West across corner-retracting glass sliders onto a private blufftop thinking deck — offering fresh Pacific breezes, unobstructed sunset views, and acoustic serenity for walking executive calls. |

### Infinity Pool & Guest Casita Terrace (`terrace`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-terrace-e-en.wav` | Facing East toward the level poolside pad ideal for a detached glass-walled Guest Casita or ADU studio—expanding livable area for visiting family, private office use, or dual-key value. |
| View 3 (`180°`) | `persp-terrace-s-en.wav` | Looking South straight back into the Chef Kitchen and indoor serving island—showing how seamlessly pool deck entertaining links to the heart of the home. |
| View 4 (`90° L`) | `persp-terrace-w-en.wav` | Facing West across the sunken cedar firepit and sunset coastal lounge. Blue-hour illumination and panoramic ocean views turn every evening into a private resort gathering. |

### Home Features & Smart Systems (`features`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-features-e-en.wav` | Facing East into the private wellness sanctuary — featuring an infrared cedar sauna, cold plunge alcove, and ocean-breeze fitness studio designed for daily longevity. |
| View 3 (`180°`) | `persp-features-s-en.wav` | Facing South toward the smart-home command hub: Lutron HomeWorks lighting scenes, 16 kW concealed solar roof generation, and 40 kWh whole-home battery resilience. |
| View 4 (`90° L`) | `persp-features-w-en.wav` | Looking West across architectural envelope details: 316 marine-grade stainless steel hardware, thermally broken glazing, and hospital-grade whole-home HEPA filtration. |

### Neighborhood & Beaches (`neighborhood`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-neighborhood-e-en.wav` | Eight minutes East lies Malibu Country Mart, Nobu Malibu, farm-to-table cafes, boutique galleries, Whole Foods, and Erewhon organic market. |
| View 3 (`180°`) | `persp-neighborhood-s-en.wav` | Just five minutes inland rise the Santa Monica Mountains — offering scenic ocean-view ridge hikes, cycling routes, and serene equestrian trails. |
| View 4 (`90° L`) | `persp-neighborhood-w-en.wav` | Seamless regional access: 25 minutes along Pacific Coast Highway to Santa Monica, 38 minutes to LAX international flights, and 35 minutes to Van Nuys private aviation. |

### Top Schools & Community (`schools`)
| View | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| View 2 (`90° R`) | `persp-schools-e-en.wav` | Seven minutes East sits Malibu Middle & High School — a California Distinguished campus known for marine biology, STEM innovation, arts, and championship coastal athletics. |
| View 3 (`180°`) | `persp-schools-s-en.wav` | Ten minutes down the bluff lies Pepperdine University — bringing collegiate performing arts, lecture series, and scenic coastal campus life minutes from home. |
| View 4 (`90° L`) | `persp-schools-w-en.wav` | Surrounding family parks include Malibu Bluffs Park athletic fields, Zuma Beach Junior Lifeguards, and direct private-academy shuttle routes across the Westside. |

---

## Priority B — Missing English (EN) Feature Deep-Dive Chapters (`highlight-{id}-en.wav`) — 24 Segments
*(Office EN/ES/JA/TH and all 27 Thai highlights are already live on CDN. These 24 EN highlights currently fall back to on-demand TTS.)*

| Space | Exact Filename (drop `.wav` or `.mp3`) | Verbatim EN Script |
|---|---|---|
| Coastal Aerial & Arrival | `highlight-aerial-bluff-parcel-en.wav` | Spanning 0.68 private acres perched above the Pacific bluff, this parcel combines rare horizontal lot depth with double-gated privacy and a deeded four-minute path down to uncrowded Malibu sand. |
| Coastal Aerial & Arrival | `highlight-aerial-motor-court-en.wav` | Behind architectural cedar-and-steel privacy gates, the permeable limestone motor court welcomes six guest vehicles alongside a climate-controlled three-car garage pre-wired with dual eighty-amp EV chargers. |
| Coastal Aerial & Arrival | `highlight-aerial-solar-orientation-en.wav` | The residence is aligned along the southwest coastal axis, capturing year-round Pacific sunsets while deep cantilevered cedar overhangs shield afternoon heat and channel refreshing ocean cross-breezes through every room. |
| Oceanfront Great Room | `highlight-gr-pocket-sliders-en.wav` | At the press of a single Lutron keypad, forty-two linear feet of fourteen-foot Fleetwood glass doors retract completely into concealed wall pockets, transforming the Great Room and ocean terrace into one uninterrupted pavilion. |
| Oceanfront Great Room | `highlight-gr-limestone-hearth-en.wav` | Anchor evenings around the floor-to-ceiling French honed limestone hearth. Overhead, acoustic clear-grain western red cedar slats soften ocean reverberation while museum-grade recessed pin spots frame your art collection. |
| Oceanfront Great Room | `highlight-gr-wine-addition-en.wav` | Notice how the East entertaining wall is pre-plumbed and structurally framed for an optional five-hundred-bottle glass wine showcase and backlit quartzite bar — an estimated forty to sixty thousand dollar upgrade that elevates resale prestige. |
| Chef's Kitchen Remodel | `highlight-kitchen-quartzite-island-en.wav` | Commanding the heart of the kitchen is a twelve-foot book-matched Taj Mahal quartzite island with mitered waterfall edges, seating for six, concealed induction zones, and an unobstructed sightline out to the Pacific surf. |
| Chef's Kitchen Remodel | `highlight-kitchen-appliances-scullery-en.wav` | Built for effortless entertaining, the paneled Sub-Zero columns and forty-eight-inch Wolf range are backed by a hidden walk-in scullery housing a second Bosch dishwasher, pebble ice maker, and catering staging counters. |
| Chef's Kitchen Remodel | `highlight-kitchen-remodel-roi-en.wav` | Drag the Compare slider to see how an eighty-five to one-hundred-ten-thousand-dollar cosmetic refresh — preserving every existing plumbing rough-in and load-bearing wall — transforms this kitchen into a coastal showpiece. |
| Primary Ocean Suite | `highlight-suite-ocean-balcony-en.wav` | Step straight from bed onto your private two-hundred-eighty-square-foot teak ocean terrace. Frameless low-iron glass railings preserve uninterrupted morning views of dolphins gliding past the Malibu kelp line. |
| Primary Ocean Suite | `highlight-suite-spa-bath-en.wav` | The spa-grade primary bath pairs radiant-heated limestone floors with a sculptural freestanding soaking tub, dual rainfall steam shower, and floating white-oak double vanities bathed in natural skylight. |
| Primary Ocean Suite | `highlight-suite-wardrobe-study-en.wav` | Completing the private wing are a boutique cedar-lined dressing room with a watch-and-jewelry island and an acoustically isolated oceanfront study engineered for distraction-free global calls. |
| Infinity Pool & Guest Casita Terrace | `highlight-terrace-infinity-pool-en.wav` | Stretching fifty-two feet parallel to the ocean bluff, the heated saltwater infinity pool features a shallow Baja lounging shelf, flush perimeter overflow spa, and a sunken cedar firepit built for sunset entertaining. |
| Infinity Pool & Guest Casita Terrace | `highlight-terrace-outdoor-kitchen-en.wav` | Under a motorized louvered pergola with concealed infrared heaters, the outdoor culinary pavilion equips hosts with a marine-grade forty-two-inch grill, wood-fired pizza oven, and basalt stone dining bar for twelve. |
| Infinity Pool & Guest Casita Terrace | `highlight-terrace-adu-concept-en.wav` | Select the Guest Casita addition mode to visualize a six-hundred-fifty-square-foot detached glass pavilion along the lower terrace — ideal for visiting family, private wellness, or long-term estate value expansion. |
| Home Features & Smart Systems | `highlight-feat-wine-vault-en.wav` | Engineered for serious collectors, the glass-enclosed wine vault maintains a whisper-quiet fifty-five degrees and sixty percent humidity behind UV-filtered glazing, paired with a backlit quartzite tasting bar. |
| Home Features & Smart Systems | `highlight-feat-solar-smart-home-en.wav` | Beneath the serene coastal aesthetic sits commercial-grade resilience: a sixteen-kilowatt concealed solar array, forty kilowatt-hours of whole-home battery backup, Lutron HomeWorks lighting scenes, and enterprise fiber Wi-Fi across every terrace. |
| Home Features & Smart Systems | `highlight-feat-wellness-engineering-en.wav` | Every exterior hinge, railing, and HVAC condenser uses 316 marine-grade stainless steel built to endure Pacific salt air, while inside, hospital-grade HEPA air filtration and a private sauna-and-cold-plunge alcove support daily longevity. |
| Neighborhood & Beaches | `highlight-nbhd-beaches-trails-en.wav` | Morning routines start barefoot: a deeded four-minute path drops directly onto uncrowded coastal sand, while Point Dume Headlands, Zuma surf breaks, and miles of ocean-view Santa Monica Mountain hiking trails sit five minutes away. |
| Neighborhood & Beaches | `highlight-nbhd-dining-shopping-en.wav` | Everyday luxury is remarkably close: eight minutes east brings you to Malibu Country Mart boutiques, oceanfront dining at Nobu Malibu, farm-to-table cafes, and organic grocery staples at Whole Foods and Erewhon. |
| Neighborhood & Beaches | `highlight-nbhd-commute-aviation-en.wav` | Despite feeling worlds away, global connectivity stays effortless: twenty-five minutes along Pacific Coast Highway to Santa Monica, thirty-eight minutes to LAX international departures, and thirty-five minutes to private jet terminals at Van Nuys. |
| Top Schools & Community | `highlight-schools-k12-public-en.wav` | Families prioritize this corridor for the award-winning Santa Monica-Malibu Unified School District. Top-rated elementary campuses are six minutes away, and Malibu Middle and High School — renowned for marine science, STEM, and athletics — sits just seven minutes down the coast. |
| Top Schools & Community | `highlight-schools-university-private-en.wav` | Ten minutes down the coast sits Pepperdine University’s ocean-view campus, bringing year-round concerts, lectures, and athletics to your doorstep, alongside private school bus corridors to Viewpoint, Oaks Christian, and Westside academies. |
| Top Schools & Community | `highlight-schools-family-parks-en.wav` | Beyond classrooms, childhood here revolves around sunshine and safety: Malibu Bluffs Park athletic fields, California Junior Lifeguards on Zuma Beach, neighborhood equestrian paths, and a tight-knit, low-density coastal community. |

---

## Priority C — Missing ES & JA Space Overviews (`narration-{space}-{es|ja}.wav`) — 6 Segments
*(All 9 EN and all 9 TH space overviews + Office ES/JA are already live on CDN! Only `features`, `neighborhood`, and `schools` are missing ES/JA.)*

| Space | Lang | Exact Filename (drop `.wav` or `.mp3`) | Verbatim Script |
|---|---|---|---|
| Home Features & Smart Systems | `es` | `narration-features-es.wav` | Más allá del diseño visible, el verdadero valor patrimonial vive en la ingeniería oculta y el equipamiento de alto nivel de cada muro. Comenzando al Norte, descubra la cava climatizada de vidrio con filtro UV para 500 botellas y barra de cata en cuarcita Taj Mahal. Girando al Este se despliega el santuario wellness privado con sauna infrarroja de cedro, baño frío y gimnasio con brisa marina. Al Sur, un sistema solar de 16 kW con respaldo de baterías de 40 kWh y domótica Lutron HomeWorks mantiene la residencia autónoma y eficiente. Al Oeste destacan los herrajes marinos 316, doble acristalamiento acústico y filtración HEPA integral. |
| Home Features & Smart Systems | `ja` | `narration-features-ja.wav` | 洗練された意匠の奥に宿る本質的な資産価値をご覧ください。北面はUVカット複層ガラスを採用した500本収容の定温・定湿ワインセラーとタージマハル・クォーツァイトのテイスティングバー。東面にはシダー材の赤外線サウナ、コールドプランジ、海風を感じるプライベートフィットネスを完備しています。南面は16kW太陽光発電、40kWh全館蓄電池、Lutron HomeWorksによる照明・電動シェード統合制御を搭載。さらに西面の詳細では耐塩害316ステンレス金物、防音複層サッシ、全館HEPA空気清浄システムをご確認いただけます。 |
| Neighborhood & Beaches | `es` | `narration-neighborhood-es.wav` | Salga de la propiedad hacia uno de los vecindarios costeros más codiciados de California. Hacia el Norte, un sendero privado de cuatro minutos a pie desciende a las playas tranquilas de Point Dume y Zuma para nadar, hacer surf o caminar al atardecer. A ocho minutos al Este se encuentran Malibu Country Mart, Nobu Malibu, galerías y los mercados orgánicos Whole Foods y Erewhon. Cinco minutos al Sur comienzan las montañas de Santa Mónica con rutas de senderismo panorámico, ciclismo y paseos ecuestres. Y hacia el Oeste por la autopista costera, llegará en veinticinco minutos a Santa Mónica y treinta y ocho minutos al aeropuerto internacional LAX. |
| Neighborhood & Beaches | `ja` | `narration-neighborhood-ja.wav` | 門を一歩出ればカリフォルニア屈指の海岸ライフスタイルが広がります。北側へ徒歩わずか4分の専用小道を下れば、静かなポイント・デュームとズマビーチの砂浜が広がり、朝のサーフィンや散歩が日常に。東へ車で8分にはマリブ・カントリーマート、Nobuマリブ、Whole Foods、Erewhonなど洗練された美食とショッピングが集まります。南へ5分でサンタモニカ山脈の絶景ハイキングや乗馬トレイルへアクセスでき、西方面へ走ればサンタモニカまで25分、LAX国際空港まで38分、プライベート機発着空港へ35分と広域利便性も抜群です。 |
| Top Schools & Community | `es` | `narration-schools-es.wav` | Para familias e inversionistas a largo plazo, las escuelas de primer nivel respaldan la plusvalía patrimonial. Dentro del premiado distrito Santa Mónica-Malibú, nuestra vista al Norte destaca las primarias Webster y Point Dume, calificadas nueve de diez y a solo seis minutos con aulas reducidas. Al Este, a siete minutos, se encuentra Malibu Middle and High School, reconocida por sus programas STEM, biología marina y deportes. Diez minutos al Sur se ubica Pepperdine University con artes escénicas y vida cultural, mientras al Oeste disfrutará de Malibu Bluffs Park, Junior Lifeguards y rutas directas a academias privadas. |
| Top Schools & Community | `ja` | `narration-schools-ja.wav` | ファミリー層にも資産価値を重視する投資家にも選ばれる名門学区環境です。北面では高い評価（9/10）を誇るサンタモニカ・マリブ統一学区の公立小学校へ車でわずか6分。東へ7分のマリブ中学・高校は、海洋生物学・STEM教育・芸術・スポーツで州内有数の実績を誇ります。海岸沿いに南へ10分でペパーダイン大学が広がり、舞台芸術や講演会も身近に。さらに西側にはマリブ・ブラフス公園のスポーツ施設、ズマビーチのジュニアライフガード、私立進学校シャトル路線が整います。 |

---

## Priority D — Optional Scene Mode & Comparison Clips (`view-*-en.wav`) — 10 Segments
*(Played when toggling Original, Live Events, or Architectural Additions. For ES/JA/TH, replace `-en` with `-es`, `-ja`, or `-th`.)*

| Mode | Exact Filename | Verbatim EN Script |
|---|---|---|
| Original Photo | `view-original-en.wav` | You are now inspecting the verified, unaltered original listing photography. Evaluate the true structural bones, natural window light, and existing finishes—then toggle Compare anytime to slide between the original photo and AI concepts. |
| Event: family_gathering | `view-event-family_gathering-en.wav` | Sunday Family Gathering vision: experience multi-generational warmth across the open living area, sunlit hearth, and unobstructed sightlines from kitchen to terrace. |
| Event: cocktail_party | `view-event-cocktail_party-en.wav` | Sunset Cocktail Party vision: picture effortlessly hosting thirty-five or more guests as fourteen-foot glass sliders retract into twilight views, candlelight, and seamless indoor-outdoor flow. |
| Event: private_dinner | `view-event-private_dinner-en.wav` | Private Chef Dinner vision: intimate candlelit dining for twelve overlooking the waterfall quartzite kitchen island and Pacific twilight—designed for memorable culinary evenings. |
| Event: holiday_celebration | `view-event-holiday_celebration-en.wav` | Holiday Celebration vision: warm seasonal garlands, glowing fireplace, and celebratory champagne ambiance showcasing how effortlessly this home shines during winter gatherings. |
| Addition: wine_cellar_bar | `view-addition-wine_cellar_bar-en.wav` | Architectural Addition concept: Floor-to-Ceiling Glass Wine Wall and Brass Wet Bar, illustrative concept range forty to sixty thousand dollars, subject to permitting and contractor bids. |
| Addition: outdoor_kitchen | `view-addition-outdoor_kitchen-en.wav` | Architectural Addition concept: Custom Cedar Pergola and Built-In Outdoor Chef Kitchen with quartzite bar seating, illustrative concept range fifty-five to eighty-five thousand dollars. |
| Addition: glass_sunroom | `view-addition-glass_sunroom-en.wav` | Architectural Addition concept: Steel-and-Glass Sunroom Pavilion with skylights and retractable pocket doors, illustrative concept range eighty to one hundred twenty thousand dollars. |
| Addition: infinity_pool | `view-addition-infinity_pool-en.wav` | Architectural Addition concept: Zero-Edge Infinity Pool, integrated spa, and sunken cedar firepit lounge overlooking the Pacific, illustrative concept range one hundred ten to one hundred fifty thousand dollars. |
| Addition: adu_casita | `view-addition-adu_casita-en.wav` | Architectural Addition concept: Detached Glass-Wall Guest Casita and ADU Pavilion—ideal for multi-generational guests, a quiet executive studio, or dual-key equity appeal, illustrative concept range one hundred sixty-five to two hundred twenty thousand dollars. |
