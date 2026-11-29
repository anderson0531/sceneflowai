import { getDemoMediaUrl, getOptionalDemoMediaUrl } from './demoMediaUrls'
import type {
  CompassDirection,
  PropertyLanguageCode,
  PropertyRoom,
  PropertyRoomHighlight,
  PropertyRoomHighlightCategory,
  PropertyRoomLocalizedTrack,
} from './types'

export type ExtendedDemoRoomKey =
  | 'aerial'
  | 'great-room'
  | 'kitchen'
  | 'primary-suite'
  | 'terrace'
  | 'features'
  | 'neighborhood'
  | 'schools'

function buildDemoAudioUrl(args: {
  roomKey: ExtendedDemoRoomKey
  lang: PropertyLanguageCode
  mode?: 'narration' | 'agent'
  view?: string
}): string {
  const params = new URLSearchParams({
    room: args.roomKey,
    lang: args.lang,
    mode: args.mode || 'narration',
  })
  if (args.view) {
    params.set('view', args.view)
  }
  return `/api/property-tours/demo-audio?${params.toString()}`
}

function resolveHighlightTrack(
  roomKey: ExtendedDemoRoomKey,
  highlightId: string,
  lang: PropertyLanguageCode,
  script: string
): PropertyRoomLocalizedTrack {
  const cdnUrl = getOptionalDemoMediaUrl(`highlight-${highlightId}-${lang}.mp3`)
  return {
    script,
    audioUrl:
      cdnUrl ||
      buildDemoAudioUrl({
        roomKey,
        lang,
        mode: 'narration',
        view: `highlight:${highlightId}`,
      }),
  }
}

function makeHighlight(args: {
  id: string
  roomKey: ExtendedDemoRoomKey
  category: PropertyRoomHighlightCategory
  badge: string
  targetDirection?: CompassDirection
  title: Record<PropertyLanguageCode, string>
  summary: Record<PropertyLanguageCode, string>
  scripts: Record<PropertyLanguageCode, string>
}): PropertyRoomHighlight {
  return {
    id: args.id,
    category: args.category,
    badge: args.badge,
    targetDirection: args.targetDirection,
    titleByLanguage: args.title,
    summaryByLanguage: args.summary,
    narrationByLanguage: {
      en: resolveHighlightTrack(args.roomKey, args.id, 'en', args.scripts.en),
      es: resolveHighlightTrack(args.roomKey, args.id, 'es', args.scripts.es),
      ja: resolveHighlightTrack(args.roomKey, args.id, 'ja', args.scripts.ja),
      th: resolveHighlightTrack(args.roomKey, args.id, 'th', args.scripts.th),
    },
  }
}

/**
 * 24 deep-dive interactive feature, appliance, architecture, smart-home,
 * neighborhood amenity, and school chapters across all 8 spaces (3 per space).
 */
export const DEMO_ROOM_HIGHLIGHTS: Record<ExtendedDemoRoomKey, PropertyRoomHighlight[]> = {
  aerial: [
    makeHighlight({
      id: 'aerial-bluff-parcel',
      roomKey: 'aerial',
      category: 'architecture',
      badge: '0.68 Acres · Gated',
      targetDirection: 'N',
      title: {
        en: 'Blufftop Parcel & Deeded Beach Access',
        es: 'Parcela en Acantilado y Acceso a Playa',
        ja: '崖上0.68エーカー敷地・専用ビーチ動線',
        th: 'ที่ดินริมหน้าผา 0.68 เอเคอร์และทางลงหาดส่วนตัว',
      },
      summary: {
        en: '0.68-acre double-gated coastal parcel with unobstructed 180° Pacific views and a deeded 4-minute trail to the sand.',
        es: 'Parcela privada de 0.68 acres con doble portón, vista panorámica de 180° al Pacífico y sendero directo a la playa.',
        ja: '二重ゲート付きプライベート敷地。太平洋180度の絶景とビーチへ徒歩4分の専用動線を備えます。',
        th: 'ที่ดินส่วนตัวพร้อมประตูรั้วสองชั้น ชมวิวมหาสมุทร 180 องศา พร้อมทางเดินสู่ชายหาดเพียง 4 นาที',
      },
      scripts: {
        en: 'Spanning 0.68 private acres perched above the Pacific bluff, this parcel combines rare horizontal lot depth with double-gated privacy and a deeded four-minute path down to uncrowded Malibu sand.',
        es: 'Con 0.68 acres privados sobre el acantilado del Pacífico, esta parcela combina gran amplitud, privacidad con doble portón y un sendero privado de cuatro minutos hacia una playa tranquila de Malibú.',
        ja: '太平洋を見下ろす約2,750平米の希少なプライベート敷地は、二重ゲートの安心感と、穏やかなマリブの砂浜へ徒歩4分で出られる専用アクセスを兼ね備えています。',
        th: 'บนที่ดินส่วนตัวขนาด 0.68 เอเคอร์ริมหน้าผาเหนือมหาสมุทรแปซิฟิก แปลงนี้โดดเด่นด้วยความลึกของพื้นที่ที่หาได้ยาก ระบบประตูรั้วส่วนตัวสองชั้น และทางเดินลงสู่ชายหาดมาลิบูที่เงียบสงบในเวลาเพียงสี่นาทีค่ะ',
      },
    }),
    makeHighlight({
      id: 'aerial-motor-court',
      roomKey: 'aerial',
      category: 'feature',
      badge: '3-Car + Dual EV',
      targetDirection: 'E',
      title: {
        en: 'Private Motor Court & 3-Car EV Garage',
        es: 'Patio Privado y Garaje EV para 3 Autos',
        ja: '専用車寄せ・EV対応3台ガレージ',
        th: 'ลานจอดรับรองส่วนตัวและโรงจอดรถ 3 คันพร้อมจุดชาร์จ EV',
      },
      summary: {
        en: 'Permeable limestone motor court accommodating 6 guest vehicles plus an epoxy-finished 3-car garage with dual Level-2 EV chargers.',
        es: 'Patio de piedra caliza con espacio para 6 invitados y garaje para 3 vehículos con doble cargador EV nivel 2.',
        ja: 'ゲスト用6台駐車可能なライムストーン車寄せと、EV急速充電器2基を備えた3台用ガレージ。',
        th: 'ลานหินปูนรับรองรถแขกได้ 6 คัน พร้อมโรงจอดรถ 3 คันพื้นอีพ็อกซี่และเครื่องชาร์จรถยนต์ไฟฟ้า 2 จุด',
      },
      scripts: {
        en: 'Behind architectural cedar-and-steel privacy gates, the permeable limestone motor court welcomes six guest vehicles alongside a climate-controlled three-car garage pre-wired with dual eighty-amp EV chargers.',
        es: 'Detrás de los portones de cedro y acero, el patio de piedra caliza recibe hasta seis vehículos de invitados junto a un garaje climatizado para tres autos equipado con dos cargadores eléctricos de 80 amperios.',
        ja: 'シダーとスチールの門扉の奥には、ゲスト6台を収容できるライムストーンの車寄せと、80アンペアEV充電器2基を備えた空調付き3台ガレージを完備しています。',
        th: 'ด้านหลังประตูรั้วไม้ซีดาร์และเหล็กดีไซน์เรียบหรู เป็นลานจอดรถหินปูนที่รองรับรถแขกได้ถึงหกคัน พร้อมโรงจอดรถปรับอากาศสำหรับสามคันและจุดชาร์จรถยนต์ไฟฟ้ากำลังสูงสองจุดค่ะ',
      },
    }),
    makeHighlight({
      id: 'aerial-solar-orientation',
      roomKey: 'aerial',
      category: 'architecture',
      badge: 'SW Sunset Axis',
      targetDirection: 'W',
      title: {
        en: 'Southwest Sunset Exposure & Coastal Microclimate',
        es: 'Orientación Suroeste y Microclima Costero',
        ja: '南西向きサンセット軸と穏やかな気候',
        th: 'ทิศตะวันตกเฉียงใต้รับวิวพระอาทิตย์ตกและลมทะเลตลอดปี',
      },
      summary: {
        en: 'Engineered along the true southwest solar axis for winter ocean sunsets, sheltered cross-breezes, and minimal glare.',
        es: 'Orientada al suroeste para disfrutar puestas de sol todo el año sobre el océano con brisa cruzada natural.',
        ja: '一年を通じて太平洋の夕日と心地よい海風を取り込む南西向きの建築配置です。',
        th: 'ออกแบบวางผังรับแสงอาทิตย์ตกเหนือทะเลตลอดปี พร้อมแนวลมธรรมชาติที่ถ่ายเทเย็นสบาย',
      },
      scripts: {
        en: 'The residence is aligned along the southwest coastal axis, capturing year-round Pacific sunsets while deep cantilevered cedar overhangs shield afternoon heat and channel refreshing ocean cross-breezes through every room.',
        es: 'La residencia está alineada con el eje costero suroeste para disfrutar puestas de sol todo el año sobre el Pacífico, mientras los voladizos de cedro protegen del calor y canalizan la brisa marina.',
        ja: '住戸全体が南西の海岸軸に沿って設計されており、深いシダー材の軒が夏の強い日差しを和らげながら、年間を通して太平洋の夕景と海風を室内へ招き入れます。',
        th: 'ตัวบ้านวางแนวตามแกนทิศตะวันตกเฉียงใต้เพื่อรับวิวพระอาทิตย์ตกเหนือมหาสมุทรได้ตลอดทั้งปี ขณะที่ชายคาไม้ซีดาร์ยื่นยาวช่วยบังแดดบ่ายและนำลมทะเลเย็นสบายพัดผ่านทุกห้องอย่างเป็นธรรมชาติค่ะ',
      },
    }),
  ],

  'great-room': [
    makeHighlight({
      id: 'gr-pocket-sliders',
      roomKey: 'great-room',
      category: 'architecture',
      badge: '14-ft Fleetwood',
      targetDirection: 'N',
      title: {
        en: '14-Foot Automated Fleetwood Pocket Sliders',
        es: 'Ventanales Motorizados Fleetwood de 4.2m',
        ja: '高さ4.2m電動ポケットガラス扉',
        th: 'ประตูกระจกบานเลื่อนไฟฟ้าสูง 4.2 เมตรแบบซ่อนผนัง',
      },
      summary: {
        en: 'Motorized thermally broken marine-grade glass walls disappear completely into concealed structural pockets at a single touch.',
        es: 'Muros de vidrio marino motorizados que desaparecen completamente en muros ocultos con un solo toque.',
        ja: 'ワンタッチで壁内に完全収納される高断熱マリングレードの電動ガラスウォール。',
        th: 'ผนังกระจกเกรดมารีนควบคุมด้วยระบบไฟฟ้า เลื่อนเก็บซ่อนในผนังได้มิดชิดเพียงปลายนิ้วสัมผัส',
      },
      scripts: {
        en: 'At the press of a single Lutron keypad, forty-two linear feet of fourteen-foot Fleetwood glass doors retract completely into concealed wall pockets, transforming the Great Room and ocean terrace into one uninterrupted pavilion.',
        es: 'Con solo pulsar un botón Lutron, trece metros de puertas corredizas Fleetwood de cuatro metros de altura se ocultan dentro de los muros, uniendo el salón principal con la terraza oceánica en un solo espacio.',
        ja: 'ルートロンのスイッチ一つで、幅12メートル超・高さ4.2メートルのフリートウッド製ガラス扉が壁内へ完全に収納され、リビングと海側テラスが一体空間へと変わります。',
        th: 'เพียงกดปุ่มบนแผงควบคุมลูทรอน ประตูกระจกฟลีตวูดสูงกว่าสี่เมตรตลอดความกว้างของห้องจะเลื่อนเก็บซ่อนเข้าผนังอย่างสมบูรณ์ เปลี่ยนโถงรับแขกและระเบียงริมทะเลให้เชื่อมต่อเป็นพื้นที่เดียวกันอย่างไร้รอยต่อค่ะ',
      },
    }),
    makeHighlight({
      id: 'gr-limestone-hearth',
      roomKey: 'great-room',
      category: 'feature',
      badge: 'Honed Limestone',
      targetDirection: 'E',
      title: {
        en: 'Floor-to-Ceiling Limestone Hearth & Cedar Ceiling',
        es: 'Chimenea de Piedra Caliza y Techo de Cedro',
        ja: 'ライムストーン暖炉・シダー音響天井',
        th: 'เตาผิงหินปูนขัดด้านสูงจรดเพดานและฝ้าไม้ซีดาร์เก็บเสียง',
      },
      summary: {
        en: 'Hand-selected French honed limestone fireplace paired with acoustic clear-grain cedar ceiling slats and recessed art lighting.',
        es: 'Chimenea de piedra caliza francesa con plafón acústico de cedro y luminarias empotradas para obras de arte.',
        ja: 'フランス産ライムストーン暖炉と、音響性能に優れた無節シダー天井・アート照明の組み合わせ。',
        th: 'เตาผิงหินปูนฝรั่งเศสขัดด้านคู่กับฝ้าไม้ซีดาร์ช่วยดูดซับเสียงและไฟส่องงานศิลปะแบบซ่อนฝ้า',
      },
      scripts: {
        en: 'Anchor evenings around the floor-to-ceiling French honed limestone hearth. Overhead, acoustic clear-grain western red cedar slats soften ocean reverberation while museum-grade recessed pin spots frame your art collection.',
        es: 'Disfrute las noches junto a la chimenea de piedra caliza francesa de piso a techo. Arriba, las lamas acústicas de cedro suavizan el sonido mientras la iluminación de galería resalta sus obras de arte.',
        ja: '天井まで届くフランス産ライムストーン暖炉が夜の団らんを演出します。頭上のシダー音響天井が反響を穏やかに整え、美術館仕様のスポット照明がアートを引き立てます。',
        th: 'ดื่มด่ำค่ำคืนอันอบอุ่นรอบเตาผิงหินปูนฝรั่งเศสสูงจรดเพดาน พร้อมระแนงฝ้าไม้ซีดาร์ที่ช่วยซับเสียงสะท้อนได้อย่างนุ่มนวล และไฟสปอตไลท์เกรดพิพิธภัณฑ์สำหรับจัดแสดงงานศิลปะชิ้นโปรดของคุณค่ะ',
      },
    }),
    makeHighlight({
      id: 'gr-wine-addition',
      roomKey: 'great-room',
      category: 'roi',
      badge: 'Est. $40K–$60K',
      targetDirection: 'E',
      title: {
        en: 'Glass Wine Wall & Wet Bar Option',
        es: 'Opción de Cava Acristalada y Bar',
        ja: 'ガラス張りワインバー増設プラン',
        th: 'แนวคิดต่อเติมห้องไวน์กระจกและบาร์รับรอง',
      },
      summary: {
        en: 'Pre-plumbed East wall ready for a 500-bottle temperature-controlled glass wine showcase and Taj Mahal quartzite wet bar.',
        es: 'Muro este con instalaciones listas para cava climatizada de 500 botellas y barra de cuarcita Taj Mahal.',
        ja: '配管準備済みの東側壁面に、500本収容のワインセラーとクォーツァイトバーを設置可能。',
        th: 'ผนังฝั่งตะวันออกเดินระบบน้ำและไฟรอไว้แล้ว รองรับการติดตั้งตู้ไวน์ควบคุมอุณหภูมิ 500 ขวดและบาร์หินควอตไซต์',
      },
      scripts: {
        en: 'Notice how the East entertaining wall is pre-plumbed and structurally framed for an optional five-hundred-bottle glass wine showcase and backlit quartzite bar — an estimated forty to sixty thousand dollar upgrade that elevates resale prestige.',
        es: 'El muro este ya cuenta con preparación hidráulica y estructural para integrar una cava de vidrio para quinientas botellas con barra iluminada de cuarcita, una mejora estimada entre cuarenta y sesenta mil dólares.',
        ja: '東側の壁面は配管と下地補強が済んでおり、500本収容のガラス張りワインセラーとバックライト付きバーを追加可能。資産価値を高める魅力的なアップグレードです。',
        th: 'ผนังโซนรับรองฝั่งตะวันออกได้เดินท่อและเสริมโครงสร้างรองรับไว้เรียบร้อยแล้ว สามารถต่อเติมตู้ไวน์กระจกควบคุมอุณหภูมิขนาดห้าร้อยขวดพร้อมบาร์หินควอตไซต์ ซึ่งช่วยยกระดับมูลค่าและความหรูหราของบ้านได้อย่างชัดเจนค่ะ',
      },
    }),
  ],

  kitchen: [
    makeHighlight({
      id: 'kitchen-quartzite-island',
      roomKey: 'kitchen',
      category: 'feature',
      badge: '12-ft Taj Mahal',
      targetDirection: 'N',
      title: {
        en: '12-Foot Book-Matched Taj Mahal Quartzite Island',
        es: 'Isla de Cuarcita Taj Mahal de 3.6m',
        ja: '全長3.6mクォーツァイト大型アイランド',
        th: 'ไอส์แลนด์หินควอตไซต์ทัชมาฮาลขนาด 3.6 เมตร',
      },
      summary: {
        en: 'Honed natural Brazilian quartzite waterfall slab with seating for six, concealed pop-up power, and prep sink overlooking the Pacific.',
        es: 'Cubierta natural brasileña en cascada con barra para seis personas, contactos ocultos y tarja auxiliar con vista al mar.',
        ja: '6席対応の天然クォーツァイト・ウォーターフォールアイランド。海を望むサブシンクと格納式電源を内蔵。',
        th: 'ท็อปหินธรรมชาติทัชมาฮาลจากบราซิลแบบวอเตอร์ฟอล นั่งได้ 6 ที่ พร้อมซิงก์เตรียมอาหารที่หันรับวิวทะเล',
      },
      scripts: {
        en: 'Commanding the heart of the kitchen is a twelve-foot book-matched Taj Mahal quartzite island with mitered waterfall edges, seating for six, concealed induction zones, and an unobstructed sightline out to the Pacific surf.',
        es: 'En el centro de la cocina destaca una isla de cuarcita Taj Mahal de tres metros y medio con caída en cascada, espacio para seis comensales, inducción integrada y vista directa al océano.',
        ja: 'キッチンの中心を飾るのは全長3.6メートルの天然クォーツァイト製アイランド。6名がゆったり座れ、IHクッキングヒーターと海を望む開放的な視界を両立しています。',
        th: 'จุดศูนย์กลางของห้องครัวคือไอส์แลนด์หินควอตไซต์ทัชมาฮาลขนาดยาวกว่าสามเมตรครึ่ง ขอบตัดเฉียงไร้รอยต่อ รองรับที่นั่งหกที่ พร้อมเตาอินดักชันแบบซ่อนเรียบและมุมมองตรงสู่มหาสมุทรแปซิฟิกค่ะ',
      },
    }),
    makeHighlight({
      id: 'kitchen-appliances-scullery',
      roomKey: 'kitchen',
      category: 'appliance',
      badge: 'Sub-Zero & Wolf',
      targetDirection: 'E',
      title: {
        en: 'Sub-Zero / Wolf Suite & Hidden Catering Scullery',
        es: 'Equipos Sub-Zero / Wolf y Cocina Oculta',
        ja: 'Sub-Zero・Wolf機器と隠しパントリー',
        th: 'ชุดเครื่องครัว Sub-Zero & Wolf และห้องเตรียมอาหารซ่อนประตู',
      },
      summary: {
        en: '48-inch Wolf dual-fuel range, paneled Sub-Zero refrigeration, plus a walk-in caterer’s scullery with second dishwasher & ice maker.',
        es: 'Estufa Wolf de 48 pulgadas, refrigeración panelable Sub-Zero y cocina de apoyo oculta con segundo lavavajillas.',
        ja: '48インチWolfレンジとSub-Zero冷蔵庫に加え、ケータリング対応のバックキッチンを併設。',
        th: 'เตา Wolf 48 นิ้ว ตู้เย็นบิลท์อิน Sub-Zero พร้อมห้องครัวไทยและห้องเตรียมจัดเลี้ยงซ่อนหลังบานไม้โอ๊ค',
      },
      scripts: {
        en: 'Built for effortless entertaining, the paneled Sub-Zero columns and forty-eight-inch Wolf range are backed by a hidden walk-in scullery housing a second Bosch dishwasher, pebble ice maker, and catering staging counters.',
        es: 'Diseñada para recibir invitados sin esfuerzo, integra refrigeradores panelados Sub-Zero, estufa Wolf de cuarenta y ocho pulgadas y una cocina oculta con segundo lavavajillas y área de servicio para catering.',
        ja: '美しいフロントキッチンの背後に、2台目の食洗機や製氷機を備えたウォークイン・バックキッチンを配置。パーティー時も生活感を見せずに本格的なおもてなしが可能です。',
        th: 'ออกแบบเพื่อการรับรองแขกอย่างสมบูรณ์แบบ ด้วยตู้เย็นบิลท์อินซับซีโร่และเตาวูล์ฟขนาดสี่สิบแปดนิ้ว พร้อมห้องเตรียมอาหารแบบซ่อนด้านหลังที่มีเครื่องล้างจานเครื่องที่สอง เครื่องทำน้ำแข็ง และเคาน์เตอร์จัดเลี้ยงแยกเป็นสัดส่วนค่ะ',
      },
    }),
    makeHighlight({
      id: 'kitchen-remodel-roi',
      roomKey: 'kitchen',
      category: 'roi',
      badge: 'Est. $85K–$110K',
      targetDirection: 'N',
      title: {
        en: 'Before / After Remodel Scope & Value Lift',
        es: 'Alcance de Remodelación y Plusvalía',
        ja: 'リノベーション試算と資産価値向上',
        th: 'รายละเอียดงบประมาณรีโนเวทและความคุ้มค่าการลงทุน',
      },
      summary: {
        en: 'Zero structural wall demolition required: cosmetic white-oak cabinetry, quartzite slabs, and brass fixtures deliver immediate equity upside.',
        es: 'Sin demoler muros estructurales: carpintería en roble blanco, cuarcita y grifería de latón maximizan el retorno.',
        ja: '構造壁の解体不要。ホワイトオーク面材と石材交換のみで大幅な価値向上を実現。',
        th: 'ไม่ต้องทุบผนังโครงสร้างหลัก เปลี่ยนเฉพาะหน้าบานไม้โอ๊คขาว ท็อปหิน และก๊อกทองเหลือง เพิ่มมูลค่าบ้านทันที',
      },
      scripts: {
        en: 'Drag the Compare slider to see how an eighty-five to one-hundred-ten-thousand-dollar cosmetic refresh — preserving every existing plumbing rough-in and load-bearing wall — transforms this kitchen into a coastal showpiece.',
        es: 'Deslice el botón Comparar para comprobar cómo una renovación cosmética de ochenta y cinco a ciento diez mil dólares, conservando plomería y muros originales, transforma por completo esta cocina.',
        ja: '比較スライダーを動かすと、既存の配管と構造壁をそのまま活かした表層リノベーションだけで、これほど洗練された空間へ生まれ変わることが一目でわかります。',
        th: 'ลองเลื่อนแถบเปรียบเทียบเพื่อชมว่าการรีโนเวทโดยไม่ต้องทุบผนังหรือย้ายระบบท่อเดิม เพียงปรับหน้าบานตู้ไม้โอ๊คขาวและท็อปหินควอตไซต์ สามารถเปลี่ยนโฉมห้องครัวนี้ให้ดูทันสมัยและเพิ่มมูลค่าทรัพย์ได้ทันทีค่ะ',
      },
    }),
  ],

  'primary-suite': [
    makeHighlight({
      id: 'suite-ocean-balcony',
      roomKey: 'primary-suite',
      category: 'architecture',
      badge: 'Private Loggia',
      targetDirection: 'N',
      title: {
        en: 'Cantilevered Oceanfront Coffee Terrace',
        es: 'Terraza Privada sobre el Océano',
        ja: '海を独り占めする専用バルコニー',
        th: 'ระเบียงส่วนตัวริมหน้าผาชมวิวมหาสมุทรยามเช้า',
      },
      summary: {
        en: 'Private 280 sq ft teak-decked ocean balcony off the Primary Suite with frameless glass guardrails and sunrise coastal views.',
        es: 'Balcón privado de 26 m² en madera de teca con barandal de cristal sin marco sobre el Pacífico.',
        ja: 'チーク材デッキとフレームレスガラス手すりを備えた26平米のプライベートテラス。',
        th: 'ระเบียงไม้สักส่วนตัวขนาด 26 ตารางเมตร พร้อมราวกันตกกระจกไร้ขอบรับวิวทะเลแบบพาโนรามา',
      },
      scripts: {
        en: 'Step straight from bed onto your private two-hundred-eighty-square-foot teak ocean terrace. Frameless low-iron glass railings preserve uninterrupted morning views of dolphins gliding past the Malibu kelp line.',
        es: 'Salga directamente desde la cama a su terraza privada de teca de veintiséis metros cuadrados con barandales de cristal sin marco, ideal para el café matutino observando el Pacífico.',
        ja: 'ベッドからそのまま約26平米のチーク材専用バルコニーへ。フレームレスガラスの手すりが視界を遮らず、朝の海と波音を独り占めできます。',
        th: 'ก้าวจากเตียงนอนออกสู่ระเบียงไม้สักส่วนตัวขนาดยี่สิบหกตารางเมตร ราวกันตกกระจกใสไร้กรอบเปิดมุมมองรับแสงอาทิตย์ยามเช้าและเสียงคลื่นแปซิฟิกอย่างเป็นส่วนตัวสูงสุดค่ะ',
      },
    }),
    makeHighlight({
      id: 'suite-spa-bath',
      roomKey: 'primary-suite',
      category: 'feature',
      badge: 'Heated Limestone',
      targetDirection: 'E',
      title: {
        en: 'Resort-Grade Primary Spa Bath & Steam Shower',
        es: 'Baño Spa Principal con Vapor y Piso Térmico',
        ja: 'リゾート仕様スパバス・スチームシャワー',
        th: 'ห้องน้ำสปาส่วนตัวพร้อมอ่างแช่ตัวและห้องอบไอน้ำ',
      },
      summary: {
        en: 'Radiant-heated limestone floors, sculptural soaking tub overlooking the ocean, dual rainfall steam shower, and bespoke oak vanities.',
        es: 'Pisos de piedra caliza con calefacción radiante, tina escultórica con vista al mar y regadera de vapor doble.',
        ja: '床暖房付きライムストーン、海を望むバスタブ、デュアルレインスチームシャワーを完備。',
        th: 'พื้นหินปูนทำความร้อน อ่างอาบน้ำดีไซน์ประติมากรรมรับวิวทะเล และห้องอาบน้ำระบบไอน้ำแบบคู่',
      },
      scripts: {
        en: 'The spa-grade primary bath pairs radiant-heated limestone floors with a sculptural freestanding soaking tub, dual rainfall steam shower, and floating white-oak double vanities bathed in natural skylight.',
        es: 'El baño principal estilo spa combina pisos de piedra caliza con calefacción radiante, tina independiente frente al paisaje marino y regadera doble con vapor bajo luz natural cenital.',
        ja: '主寝室専用バスルームは床暖房付きライムストーン仕上げ。独立型バスタブとデュアルスチームシャワー、天窓から光が降り注ぐダブル洗面台が非日常の癒やしをもたらします。',
        th: 'ห้องน้ำมาสเตอร์ระดับสปารีสอร์ตปูพื้นหินปูนระบบทำความร้อน พร้อมอ่างแช่ตัวลอยตัวรับวิวธรรมชาติ ห้องอาบน้ำเรนชาวเวอร์ระบบไอน้ำแบบคู่ และเคาน์เตอร์อ่างล้างหน้าไม้โอ๊คขาวใต้ช่องแสงสกายไลท์ค่ะ',
      },
    }),
    makeHighlight({
      id: 'suite-wardrobe-study',
      roomKey: 'primary-suite',
      category: 'feature',
      badge: 'Quiet Wing',
      targetDirection: 'W',
      title: {
        en: 'Boutique Walk-In Wardrobe & Ocean Executive Study',
        es: 'Vestidor Boutique y Estudio Ejecutivo',
        ja: 'ブティック仕様WIC・オーシャン書斎',
        th: 'ห้องแต่งตัววอล์กอินระดับบูติกและมุมทำงานวิวมหาสมุทร',
      },
      summary: {
        en: 'Custom cedar-lined boutique dressing room with glass display island plus an acoustically isolated executive study alcove.',
        es: 'Vestidor forrado en cedro con isla de exhibición y un estudio ejecutivo con aislamiento acústico.',
        ja: 'シダー張りの大型ウォークインクローゼットと、静かなオンライン会議に最適な書斎スペース。',
        th: 'ห้องแต่งตัวบุไม้ซีดาร์พร้อมตู้โชว์เครื่องประดับ และมุมทำงานส่วนตัวเก็บเสียงสำหรับประชุมออนไลน์',
      },
      scripts: {
        en: 'Completing the private wing are a boutique cedar-lined dressing room with a watch-and-jewelry island and an acoustically isolated oceanfront study engineered for distraction-free global calls.',
        es: 'Completando el ala privada encontrará un vestidor boutique en madera de cedro con isla central y un estudio ejecutivo con aislamiento acústico ideal para videollamadas internacionales.',
        ja: 'プライベートウィングには、ジュエリーアイランド付きのブティック仕様ウォークインクローゼットと、防音性に優れたオーシャンフロント書斎を備えています。',
        th: 'เติมเต็มความเป็นส่วนตัวด้วยห้องแต่งตัวไม้ซีดาร์พร้อมไอส์แลนด์จัดเก็บนาฬิกาและเครื่องประดับ รวมถึงมุมทำงานวิวมหาสมุทรที่เก็บเสียงอย่างดี เหมาะสำหรับการประชุมงานระดับสากลอย่างสงบค่ะ',
      },
    }),
  ],

  terrace: [
    makeHighlight({
      id: 'terrace-infinity-pool',
      roomKey: 'terrace',
      category: 'feature',
      badge: 'Zero-Edge Heated',
      targetDirection: 'N',
      title: {
        en: 'Zero-Edge Saltwater Infinity Pool & Cedar Firepit',
        es: 'Piscina Infinita Salina y Fogata de Cedro',
        ja: 'インフィニティプール・シダー焚き火ラウンジ',
        th: 'สระว่ายน้ำอินฟินิตี้ระบบน้ำเกลือและมุมผิงไฟยามเย็น',
      },
      summary: {
        en: '52-foot heated saltwater zero-edge pool with Baja tanning shelf, integrated spa, twilight LEDs, and sunken cedar conversation pit.',
        es: 'Piscina salina climatizada de 16 metros con borde infinito, jacuzzi integrado e iluminación nocturna.',
        ja: '全長16mの温水ソルトウォータープール、ジャグジー、夜間照明、サンケンファイヤーピットを完備。',
        th: 'สระระบบน้ำเกลือปรับอุณหภูมิยาว 16 เมตร พร้อมจากุซซี่ในตัว ไฟใต้น้ำยามค่ำคืน และมุมผิงไฟไม้ซีดาร์',
      },
      scripts: {
        en: 'Stretching fifty-two feet parallel to the ocean bluff, the heated saltwater infinity pool features a shallow Baja lounging shelf, flush perimeter overflow spa, and a sunken cedar firepit built for sunset entertaining.',
        es: 'Con dieciséis metros paralelos al acantilado, la piscina infinita salina climatizada incluye asoleadero integrado, jacuzzi al ras y una fogata hundida de cedro perfecta para veladas al atardecer.',
        ja: '海岸線と平行に広がる全長16メートルの温水インフィニティプール。浅瀬のラウンジエリアとジャグジー、サンケンファイヤーピットが夕暮れのひとときを彩ります。',
        th: 'สระว่ายน้ำอินฟินิตี้ระบบน้ำเกลือปรับอุณหภูมิยาวสิบหกเมตรทอดขนานไปกับหน้าผาริมทะเล มาพร้อมโซนเตียงอาบแดดในน้ำ อ่างจากุซซี่ไร้ขอบ และมุมผิงไฟไม้ซีดาร์สำหรับสังสรรค์ยามพระอาทิตย์ตกค่ะ',
      },
    }),
    makeHighlight({
      id: 'terrace-outdoor-kitchen',
      roomKey: 'terrace',
      category: 'appliance',
      badge: 'Marine-Grade 42"',
      targetDirection: 'E',
      title: {
        en: 'Outdoor Chef Pavilion & Wood-Fired Pizza Oven',
        es: 'Cocina Exterior y Horno de Pizza a la Leña',
        ja: '屋外シェフキッチン・薪窯ピザオーブン',
        th: 'ครัวเอาท์ดอร์ระดับเชฟและเตาอบพิซซ่าฟืนกลางแจ้ง',
      },
      summary: {
        en: '316 marine-grade stainless 42" Lynx grill, wood-fired pizza oven, kegerator, and louvered motorized pergola with infrared heaters.',
        es: 'Parrilla marina Lynx de 42 pulgadas, horno de pizza, enfriador de bebidas y pérgola motorizada con calefactores.',
        ja: 'マリングレード42インチグリル、薪窯、電動ルーバーパーゴラ、屋外ヒーターを統合。',
        th: 'เตาปิ้งย่างสเตนเลสเกรดมารีน 42 นิ้ว เตาอบพิซซ่า ตู้แช่เครื่องดื่ม และหลังคาระแนงไฟฟ้าพร้อมฮีตเตอร์',
      },
      scripts: {
        en: 'Under a motorized louvered pergola with concealed infrared heaters, the outdoor culinary pavilion equips hosts with a marine-grade forty-two-inch grill, wood-fired pizza oven, and basalt stone dining bar for twelve.',
        es: 'Bajo una pérgola motorizada con calefactores infrarrojos, el pabellón exterior ofrece parrilla marina de cuarenta y dos pulgadas, horno de pizza a la leña y comedor de piedra para doce personas.',
        ja: '電動ルーバーパーゴラの下には、42インチの本格グリル、薪窯ピザオーブン、12名掛けのダイニングバーを備え、一年中快適な屋外ダイニングを楽しめます。',
        th: 'ใต้ซุ้มหลังคาระแนงปรับองศาด้วยระบบไฟฟ้าพร้อมฮีตเตอร์อุ่นอากาศ โซนครัวเอาท์ดอร์ติดตั้งเตาปิ้งย่างเกรดมารีนขนาดสี่สิบสองนิ้ว เตาอบพิซซ่าแบบใช้ฟืน และโต๊ะรับประทานอาหารกลางแจ้งรองรับแขกได้สิบสองท่านค่ะ',
      },
    }),
    makeHighlight({
      id: 'terrace-adu-concept',
      roomKey: 'terrace',
      category: 'roi',
      badge: 'Est. $165K–$220K',
      targetDirection: 'S',
      title: {
        en: 'Detached Glass Guest Casita / ADU Addition Concept',
        es: 'Concepto de Casita de Huéspedes / ADU',
        ja: '独立ガラス製ゲストハウス（ADU）増築案',
        th: 'แนวคิดต่อเติมเรือนรับรองกระจกแยกส่วน (Guest Casita / ADU)',
      },
      summary: {
        en: 'Level side-yard pad supports a detached 650 sq ft glass guest house, private studio, or multi-generational suite with independent entry.',
        es: 'Terreno nivelado listo para casita independiente de 60 m² con acceso privado para visitas o estudio.',
        ja: '平坦な敷地余白を活用し、独立玄関付きの60平米ゲストハウスやスタジオを増設可能。',
        th: 'พื้นที่สวนด้านข้างเรียบเสมอกัน รองรับการต่อเติมเรือนรับรองขนาด 60 ตร.ม. พร้อมทางเข้าแยกอิสระ',
      },
      scripts: {
        en: 'Select the Guest Casita addition mode to visualize a six-hundred-fifty-square-foot detached glass pavilion along the lower terrace — ideal for visiting family, private wellness, or long-term estate value expansion.',
        es: 'Active el modo Casita de Huéspedes para visualizar un pabellón acristalado independiente de sesenta metros cuadrados en la terraza inferior, ideal para familiares o estudio privado.',
        ja: '増築モードでゲストカシータを選択すると、約60平米の独立ガラスパビリオンを視覚化できます。ご家族の滞在先やプライベートスタジオとして資産価値を高めます。',
        th: 'ลองเลือกโหมดส่วนต่อเติมเรือนรับรองเพื่อชมภาพจำลองเกสต์คาซิต้ากระจกขนาดหกสิบตารางเมตรบริเวณระเบียงล่าง เหมาะสำหรับต้อนรับครอบครัว แขกคนสำคัญ หรือทำเป็นสตูดิโอส่วนตัวริมทะเลค่ะ',
      },
    }),
  ],

  features: [
    makeHighlight({
      id: 'feat-wine-vault',
      roomKey: 'features',
      category: 'feature',
      badge: '500 Bottles · 55°F',
      targetDirection: 'N',
      title: {
        en: 'Climate-Controlled 500-Bottle Glass Wine Vault',
        es: 'Cava Climatizada de Vidrio para 500 Botellas',
        ja: '500本収容・定温ガラスワインセラー',
        th: 'ห้องเก็บไวน์กระจกควบคุมอุณหภูมิความจุ 500 ขวด',
      },
      summary: {
        en: 'Whisper-quiet dual-zone cellar cooling, UV-filtered low-iron glass walls, white-oak racking, and backlit quartzite tasting counter.',
        es: 'Enfriamiento silencioso de doble zona, cristal con filtro UV, estantería en roble y barra de cata iluminada.',
        ja: '静音デュアルゾーン空調、UVカット低鉄ガラス、オーク材ラック、試飲カウンターを装備。',
        th: 'ระบบทำความเย็นสองโซนเสียงเงียบพิเศษ กระจกกรองแสงยูวี ชั้นวางไม้โอ๊ค และเคาน์เตอร์ชิมไวน์หินควอตไซต์',
      },
      scripts: {
        en: 'Engineered for serious collectors, the glass-enclosed wine vault maintains a whisper-quiet fifty-five degrees and sixty percent humidity behind UV-filtered glazing, paired with a backlit quartzite tasting bar.',
        es: 'Diseñada para coleccionistas, la cava acristalada mantiene trece grados centígrados y sesenta por ciento de humedad de forma silenciosa tras cristales con filtro UV y barra de cata iluminada.',
        ja: '本格的なワインコレクター向けに設計されたガラス張りセラー。UVカットガラスと静音定温管理システムにより最適な熟成環境を保ちます。',
        th: 'ออกแบบเพื่อนักสะสมไวน์ตัวจริง ห้องเก็บไวน์กระจกกรองแสงยูวีควบคุมอุณหภูมิและความชื้นอย่างแม่นยำด้วยระบบทำความเย็นเสียงเงียบพิเศษ พร้อมเคาน์เตอร์ชิมไวน์หินควอตไซต์เรืองแสงอย่างหรูหราค่ะ',
      },
    }),
    makeHighlight({
      id: 'feat-solar-smart-home',
      roomKey: 'features',
      category: 'smart_home',
      badge: '16 kW + 40 kWh',
      targetDirection: 'S',
      title: {
        en: 'Solar Microgrid, 40 kWh Backup & Lutron HomeWorks',
        es: 'Energía Solar 16 kW, Respaldo 40 kWh y Lutron',
        ja: '16kW太陽光・40kWh蓄電池・Lutron制御',
        th: 'ระบบโซลาร์เซลล์ 16 kW แบตเตอรี่สำรอง 40 kWh และ Lutron',
      },
      summary: {
        en: 'Concealed low-profile solar roof array, 40 kWh whole-home battery backup, Lutron HomeWorks lighting/shades, and Savant audio.',
        es: 'Paneles solares discretos, baterías de respaldo de 40 kWh, automatización Lutron HomeWorks y audio Savant.',
        ja: '目立たない屋根一体型太陽光発電、40kWh蓄電池、Lutron照明・シェード、Savant音響を統合。',
        th: 'แผงโซลาร์เซลล์ดีไซน์เรียบ แบตเตอรี่สำรองไฟทั้งบ้าน 40 kWh และระบบควบคุมแสง ผ้าม่าน และเครื่องเสียงอัจฉริยะ',
      },
      scripts: {
        en: 'Beneath the serene coastal aesthetic sits commercial-grade resilience: a sixteen-kilowatt concealed solar array, forty kilowatt-hours of whole-home battery backup, Lutron HomeWorks lighting scenes, and enterprise fiber Wi-Fi across every terrace.',
        es: 'Bajo su estética serena integra infraestructura de primer nivel: paneles solares de dieciséis kilowatts, baterías de respaldo de cuarenta kilowatts-hora, escenas Lutron HomeWorks y fibra óptica en toda la propiedad.',
        ja: '穏やかなデザインの内側には16kW太陽光発電、40kWh全館バックアップ蓄電池、Lutron照明制御、屋外テラスまで届く高速メッシュWi-Fiを備えています。',
        th: 'เบื้องหลังความงามสไตล์ชายฝั่งคือระบบโครงสร้างพื้นฐานระดับพรีเมียม ทั้งแผงโซลาร์เซลล์สิบหกกิโลวัตต์ แบตเตอรี่สำรองไฟสี่สิบกิโลวัตต์ชั่วโมง ระบบไฟอัจฉริยะลูทรอน และอินเทอร์เน็ตไฟเบอร์ความเร็วสูงครอบคลุมทุกพื้นที่ค่ะ',
      },
    }),
    makeHighlight({
      id: 'feat-wellness-engineering',
      roomKey: 'features',
      category: 'architecture',
      badge: 'Marine-Grade Spec',
      targetDirection: 'W',
      title: {
        en: 'Wellness Sanctuary & Coastal Marine-Grade Construction',
        es: 'Santuario Wellness e Ingeniería Costera',
        ja: 'ウェルネス空間・耐塩害マリン仕様建築',
        th: 'โซนเวลเนสส่วนตัวและมาตรฐานงานก่อสร้างเกรดมารีนริมทะเล',
      },
      summary: {
        en: 'Dedicated cold plunge, infrared sauna & gym alcove backed by 316 stainless hardware, whole-home HEPA filtration, and quiet acoustic glass.',
        es: 'Sauna infrarroja, inmersión en frío y gimnasio, además de herrajes inoxidables 316 y filtración HEPA.',
        ja: '赤外線サウナ・コールドプランジに加え、316ステンレス金物と全館HEPA空気清浄を採用。',
        th: 'ห้องซาวน่าอินฟราเรด อ่างแช่น้ำเย็น และฟิตเนสส่วนตัว พร้อมวัสดุสเตนเลสเกรด 316 ทนไอเค็มและระบบกรองอากาศ HEPA',
      },
      scripts: {
        en: 'Every exterior hinge, railing, and HVAC condenser uses 316 marine-grade stainless steel built to endure Pacific salt air, while inside, hospital-grade HEPA air filtration and a private sauna-and-cold-plunge alcove support daily longevity.',
        es: 'Cada herraje y equipo exterior utiliza acero inoxidable marino 316 resistente a la brisa salina, mientras en el interior el sistema de filtración HEPA y el área de sauna y baño frío elevan el bienestar diario.',
        ja: '外装金物から空調機器まで耐塩害316ステンレスを採用。室内には高性能HEPA空気清浄システムと専用サウナ・コールドプランジを備え、健やかな暮らしを支えます。',
        th: 'อุปกรณ์ภายนอกทุกชิ้นเลือกใช้สเตนเลสเกรดมารีน 316 ที่ทนทานต่อไอเค็มทะเลได้อย่างยาวนาน ส่วนภายในติดตั้งระบบกรองอากาศ HEPA เกรดโรงพยาบาล พร้อมซาวน่าและอ่างแช่น้ำเย็นเพื่อการดูแลสุขภาพทุกวันค่ะ',
      },
    }),
  ],

  neighborhood: [
    makeHighlight({
      id: 'nbhd-beaches-trails',
      roomKey: 'neighborhood',
      category: 'neighborhood',
      badge: '4 Min Walk · Beach',
      targetDirection: 'N',
      title: {
        en: 'Point Dume Coves, Zuma Beach & Coastal Trails',
        es: 'Calas de Point Dume, Playa Zuma y Senderos',
        ja: 'ポイント・デューム海岸・ズマビーチ徒歩圏',
        th: 'ชายหาดพอยต์ดูม หาดซูม่า และเส้นทางเดินชมธรรมชาติ',
      },
      summary: {
        en: '4-minute walk to sheltered cove sand, 5 minutes to Point Dume Headlands whale-watching bluff, and direct access to Santa Monica Mountain trails.',
        es: 'A 4 minutos caminando de la playa, 5 minutos de los miradores de Point Dume y acceso inmediato a senderos.',
        ja: '静かな入り江のビーチへ徒歩4分、ホエールウォッチングで有名な岬やハイキングトレイルも至近。',
        th: 'เดินเพียง 4 นาทีถึงชายหาดเงียบสงบ 5 นาทีถึงจุดชมวิวพอยต์ดูม และใกล้เส้นทางเดินป่าซานตาโมนิกา',
      },
      scripts: {
        en: 'Morning routines start barefoot: a deeded four-minute path drops directly onto uncrowded coastal sand, while Point Dume Headlands, Zuma surf breaks, and miles of ocean-view Santa Monica Mountain hiking trails sit five minutes away.',
        es: 'Sus mañanas comienzan descalzo en la arena a solo cuatro minutos a pie, mientras Point Dume, las olas de Zuma y kilómetros de senderos panorámicos de montaña están a cinco minutos.',
        ja: '朝の散歩は徒歩4分の穏やかな砂浜から。ポイント・デュームの展望岬、サーフィンの名所ズマビーチ、海を見渡す山岳トレイルへも車でわずか5分です。',
        th: 'เริ่มต้นทุกเช้าอย่างสดชื่นด้วยการเดินเพียงสี่นาทีลงสู่ชายหาดอันเงียบสงบ ขณะที่จุดชมวิวพอยต์ดูม แหล่งโต้คลื่นหาดซูม่า และเส้นทางเดินเขาชมวิวทะเลอยู่ห่างออกไปเพียงห้านาทีค่ะ',
      },
    }),
    makeHighlight({
      id: 'nbhd-dining-shopping',
      roomKey: 'neighborhood',
      category: 'neighborhood',
      badge: '8 Min · Village',
      targetDirection: 'E',
      title: {
        en: 'Malibu Country Mart, Nobu & Organic Markets',
        es: 'Malibu Country Mart, Nobu y Mercados Orgánicos',
        ja: 'マリブ・カントリーマート・Nobu・高級スーパー',
        th: 'มาลิบูคันทรีมาร์ท ร้านอาหารโนบุ และซูเปอร์มาร์เก็ตออร์แกนิก',
      },
      summary: {
        en: '8 minutes to Malibu Country Mart boutiques, Nobu Malibu, Geoffrey’s, Whole Foods, and Erewhon organic market.',
        es: 'A 8 minutos de boutiques de Malibu Country Mart, Nobu Malibu, Whole Foods y mercado orgánico Erewhon.',
        ja: 'マリブ・カントリーマート、Nobuマリブ、Whole Foods、Erewhonへ車でわずか8分。',
        th: 'ขับรถเพียง 8 นาทีถึงแหล่งช้อปปิ้งบูติก ร้านอาหารโนบุมาลิบู และซูเปอร์มาร์เก็ตออร์แกนิกชั้นนำ',
      },
      scripts: {
        en: 'Everyday luxury is remarkably close: eight minutes east brings you to Malibu Country Mart boutiques, oceanfront dining at Nobu Malibu, farm-to-table cafes, and organic grocery staples at Whole Foods and Erewhon.',
        es: 'El estilo de vida de Malibú está a ocho minutos hacia el este: boutiques exclusivas en Malibu Country Mart, gastronomía frente al mar en Nobu Malibu, además de Whole Foods y Erewhon.',
        ja: '車で東へ8分走れば、マリブ・カントリーマートの洗練されたブティック、海辺のNobuマリブ、そしてWhole FoodsやErewhonといったオーガニックマーケットが揃います。',
        th: 'ครบครันทุกความสะดวกสบายในระยะขับรถเพียงแปดนาที ทั้งแหล่งช้อปปิ้งบูติกมาลิบูคันทรีมาร์ท ดินเนอร์ริมทะเลที่ร้านโนบุ รวมถึงซูเปอร์มาร์เก็ตออร์แกนิกอย่างโฮลฟู้ดส์และเอเรวอนค่ะ',
      },
    }),
    makeHighlight({
      id: 'nbhd-commute-aviation',
      roomKey: 'neighborhood',
      category: 'neighborhood',
      badge: '25m SM · 38m LAX',
      targetDirection: 'W',
      title: {
        en: 'Santa Monica, Beverly Hills & Private Aviation Access',
        es: 'Conectividad: Santa Mónica, Beverly Hills y LAX',
        ja: 'サンタモニカ・LAX・プライベートジェット空港アクセス',
        th: 'การเดินทางสู่ซานตาโมนิกา เบเวอร์ลีฮิลส์ และสนามบิน',
      },
      summary: {
        en: '25 min scenic PCH drive to Santa Monica, 38 min to LAX International, and 35 min to private jet terminals at Van Nuys & Santa Monica.',
        es: '25 min a Santa Mónica, 38 min al aeropuerto internacional LAX y 35 min a terminales privadas.',
        ja: 'サンタモニカへ25分、LAX国際空港へ38分、プライベート機ターミナルへも35分の好立地。',
        th: 'ขับรถชมวิวทะเล 25 นาทีถึงซานตาโมนิกา 38 นาทีถึงสนามบินนานาชาติ LAX และใกล้เทอร์มินัลเครื่องบินส่วนตัว',
      },
      scripts: {
        en: 'Despite feeling worlds away, global connectivity stays effortless: twenty-five minutes along Pacific Coast Highway to Santa Monica, thirty-eight minutes to LAX international departures, and thirty-five minutes to private jet terminals at Van Nuys.',
        es: 'A pesar de sentirse como un refugio privado, la conectividad es ideal: veinticinco minutos por la costa hasta Santa Mónica, treinta y ocho minutos al aeropuerto LAX y treinta y cinco minutos a aviación privada.',
        ja: '非日常の静けさを保ちながら、サンタモニカへ25分、LAX国際空港へ38分、プライベートジェット発着のバンナイズ空港へ35分と、国内外の移動も軽快です。',
        th: 'แม้จะเงียบสงบเป็นส่วนตัวราวกับรีสอร์ต แต่เดินทางเชื่อมต่อง่ายดาย เพียงยี่สิบห้านาทีถึงซานตาโมนิกา สามสิบแปดนาทีถึงสนามบินนานาชาติแอลเอเอ็กซ์ และสามสิบห้านาทีถึงอาคารผู้โดยสารเครื่องบินส่วนตัวค่ะ',
      },
    }),
  ],

  schools: [
    makeHighlight({
      id: 'schools-k12-public',
      roomKey: 'schools',
      category: 'school',
      badge: '9/10 · 6 Min Drive',
      targetDirection: 'N',
      title: {
        en: 'Webster Elementary, Point Dume & Malibu High (SMMUSD)',
        es: 'Escuelas Públicas Top: Webster y Malibu High',
        ja: '公立トップ評価校（Webster小・Malibu中高）車6分',
        th: 'โรงเรียนรัฐบาลระดับท็อป Webster และ Malibu High (6 นาที)',
      },
      summary: {
        en: 'Served by award-winning Santa Monica-Malibu Unified School District: California Distinguished K-5 campuses (6 min) and Malibu High STEM & Marine Science (7 min).',
        es: 'Distrito escolar premiado SMMUSD: primaria Webster a 6 minutos y Malibu High con programas STEM y biología marina a 7 minutos.',
        ja: '名門SMMUSD学区。優秀公立小学校へ車で6分、海洋科学・STEM教育で知られるマリブ高校へ7分。',
        th: 'อยู่ในเขตการศึกษายอดเยี่ยม SMMUSD ใกล้โรงเรียนประถมชั้นนำ 6 นาที และมัธยมปลาย Malibu High เด่นด้านวิทยาศาสตร์และเทคโนโลยี 7 นาที',
      },
      scripts: {
        en: 'Families prioritize this corridor for the award-winning Santa Monica-Malibu Unified School District. Top-rated elementary campuses are six minutes away, and Malibu Middle and High School — renowned for marine science, STEM, and athletics — sits just seven minutes down the coast.',
        es: 'Las familias eligen esta zona por el prestigioso distrito escolar Santa Mónica-Malibú. Las escuelas primarias destacadas están a seis minutos, y Malibu High School, reconocida en ciencias marinas y STEM, está a solo siete minutos.',
        ja: 'ご家族から高く支持される名門サンタモニカ・マリブ統一学区。優秀な公立小学校まで車で6分、海洋科学やSTEM教育で定評のあるマリブ中学・高校へもわずか7分です。',
        th: 'ครอบครัวจำนวนมากเลือกทำเลนี้เพราะอยู่ในเขตการศึกษาซานตาโมนิกา-มาลิบูที่ได้รับรางวัลระดับรัฐ โรงเรียนประถมชื่อดังอยู่ห่างเพียงหกนาที และโรงเรียนมัธยมมาลิบูไฮสคูลที่โดดเด่นด้านวิทยาศาสตร์ทางทะเลและสเต็มอยู่ห่างเพียงเจ็ดนาทีค่ะ',
      },
    }),
    makeHighlight({
      id: 'schools-university-private',
      roomKey: 'schools',
      category: 'school',
      badge: 'Pepperdine · 10 Min',
      targetDirection: 'S',
      title: {
        en: 'Pepperdine University & Premier Private Academies',
        es: 'Universidad Pepperdine y Colegios Privados',
        ja: 'ペパーダイン大学（10分）＆名門私立校',
        th: 'มหาวิทยาลัย Pepperdine (10 นาที) และโรงเรียนเอกชนชั้นนำ',
      },
      summary: {
        en: '10 minutes to Pepperdine University’s oceanfront campus & Smothers Theatre, plus direct shuttle corridors to Viewpoint, Oaks Christian & Crossroads.',
        es: 'A 10 minutos del campus de Pepperdine University y con acceso directo a prestigiosas academias privadas.',
        ja: 'ペパーダイン大学キャンパスと劇場へ車で10分。名門私立校への通学シャトル網も充実。',
        th: 'เพียง 10 นาทีถึงมหาวิทยาลัยเปปเปอร์ไดน์และศูนย์ศิลปวัฒนธรรม พร้อมเส้นทางรถโรงเรียนสู่สถาบันเอกชนชื่อดัง',
      },
      scripts: {
        en: 'Ten minutes down the coast sits Pepperdine University’s ocean-view campus, bringing year-round concerts, lectures, and athletics to your doorstep, alongside private school bus corridors to Viewpoint, Oaks Christian, and Westside academies.',
        es: 'A diez minutos se encuentra el campus costero de Pepperdine University, con conciertos y eventos culturales todo el año, además de rutas directas hacia prestigiosos colegios privados como Viewpoint y Oaks Christian.',
        ja: '海を望むペパーダイン大学キャンパスまで車で10分。コンサートや文化行事を楽しめるほか、ViewpointやOaks Christianなど名門私立校への通学アクセスも整っています。',
        th: 'ขับรถเพียงสิบนาทีถึงวิทยาเขตริมทะเลของมหาวิทยาลัยเปปเปอร์ไดน์ ศูนย์รวมคอนเสิร์ต นิทรรศการ และกีฬาตลอดทั้งปี พร้อมเส้นทางรถรับส่งสู่โรงเรียนเอกชนนานาชาติและสถาบันชั้นนำหลายแห่งค่ะ',
      },
    }),
    makeHighlight({
      id: 'schools-family-parks',
      roomKey: 'schools',
      category: 'neighborhood',
      badge: 'Parks & Youth Sports',
      targetDirection: 'W',
      title: {
        en: 'Malibu Bluffs Park, Junior Lifeguards & Safe Community',
        es: 'Parques Familiares, Deportes y Comunidad Segura',
        ja: '公園・ジュニアライフガード・安心のコミュニティ',
        th: 'สวนสาธารณะ กีฬาเยาวชน และชุมชนที่ปลอดภัยสำหรับครอบครัว',
      },
      summary: {
        en: 'Close to Malibu Bluffs Park sports fields, world-famous California Junior Lifeguards summer program, equestrian trails, and low-density neighborhood safety.',
        es: 'Cerca de campos deportivos en Malibu Bluffs Park, programas juveniles costeros y senderos ecuestres.',
        ja: 'マリブ・ブラフス公園のスポーツ施設、ジュニアライフガード、乗馬トレイルが身近な安心の環境。',
        th: 'ใกล้สวนสาธารณะสนามกีฬา โปรแกรมเยาวชนริมหาด เส้นทางขี่ม้า และสังคมเพื่อนบ้านที่ปลอดภัยเป็นส่วนตัว',
      },
      scripts: {
        en: 'Beyond classrooms, childhood here revolves around sunshine and safety: Malibu Bluffs Park athletic fields, California Junior Lifeguards on Zuma Beach, neighborhood equestrian paths, and a tight-knit, low-density coastal community.',
        es: 'Más allá del aula, la vida familiar se disfruta al aire libre: campos deportivos en Malibu Bluffs Park, programas juveniles en la playa, rutas ecuestres y una comunidad costera tranquila y segura.',
        ja: '放課後はマリブ・ブラフス公園のスポーツフィールド、ズマビーチのジュニアライフガード、乗馬トレイルなど、自然と安心に包まれた子育て環境が広がります。',
        th: 'นอกเหนือจากห้องเรียน เด็กๆ จะเติบโตท่ามกลางธรรมชาติและความปลอดภัย ใกล้สนามกีฬามาลิบูบลัฟส์พาร์ก กิจกรรมเยาวชนริมหาด เส้นทางขี่ม้า และชุมชนชายฝั่งที่มีความหนาแน่นต่ำและอบอุ่นเป็นกันเองค่ะ',
      },
    }),
  ],
}

export const DEMO_EXTRA_ROOM_THAI_NARRATION: Record<
  'features' | 'neighborhood' | 'schools',
  { narration: string; agentSync: string }
> = {
  features: {
    narration:
      'เจาะลึกฟังก์ชันระดับพรีเมียมและระบบวิศวกรรมของบ้าน ทั้งห้องเก็บไวน์กระจกควบคุมอุณหภูมิความจุห้าร้อยขวด โซนซาวน่าและอ่างแช่น้ำเย็น ระบบโซลาร์เซลล์พร้อมแบตเตอรี่สำรองไฟสี่สิบกิโลวัตต์ชั่วโมง และวัสดุเกรดมารีนที่ทนทานต่อไอเค็มทะเลตลอดอายุการใช้งานค่ะ',
    agentSync:
      'สิ่งที่ทำให้คฤหาสน์หลังนี้เหนือระดับอย่างแท้จริงคือรายละเอียดด้านวิศวกรรมและฟังก์ชันการอยู่อาศัยค่ะ ตั้งแต่ห้องไวน์กระจกห้าร้อยขวด ระบบโซลาร์พร้อมแบตเตอรี่สำรองทั้งบ้าน ไปจนถึงโซนเวลเนสส่วนตัว ลองกดดูหัวข้อเจาะลึกด้านล่างเพื่อฟังรายละเอียดแต่ละจุดได้เลยนะคะ',
  },
  neighborhood: {
    narration:
      'ก้าวออกจากตัวบ้านเพื่อสัมผัสไลฟ์สไตล์ระดับโลกของมาลิบู เดินเพียงสี่นาทีถึงชายหาดส่วนตัว แปดนาทีถึงแหล่งช้อปปิ้งบูติกมาลิบูคันทรีมาร์ทและร้านอาหารโนบุ พร้อมการเดินทางสู่ซานตาโมนิกาและสนามบินนานาชาติแอลเอเอ็กซ์ได้อย่างสะดวกสบายค่ะ',
    agentSync:
      'การซื้อบ้านคือการเลือกทำเลและไลฟ์สไตล์ค่ะ จากบ้านหลังนี้คุณเดินลงชายหาดได้ในสี่นาที ขับรถเพียงแปดนาทีถึงมาลิบูคันทรีมาร์ทและร้านอาหารชั้นนำ ลองกดสำรวจจุดเด่นแต่ละด้านของทำเลด้านล่างเพื่อดูเวลาเดินทางจริงได้เลยค่ะ',
  },
  schools: {
    narration:
      'สำหรับครอบครัวที่ให้ความสำคัญกับการศึกษา บ้านหลังนี้อยู่ในเขตการศึกษาซานตาโมนิกา-มาลิบูที่ได้รับคะแนนยอดเยี่ยม ใกล้โรงเรียนประถมและมัธยมปลายเพียงหกถึงเจ็ดนาที รวมถึงมหาวิทยาลัยเปปเปอร์ไดน์และโรงเรียนเอกชนชั้นนำในระยะเพียงสิบนาทีค่ะ',
    agentSync:
      'เรื่องการศึกษาและสังคมรอบข้างเป็นหัวใจสำคัญของครอบครัวค่ะ ที่นี่ใกล้โรงเรียนรัฐบาลชั้นนำระดับท็อปเพียงหกนาที ใกล้ทั้งมหาวิทยาลัยเปปเปอร์ไดน์ สวนสาธารณะ และกิจกรรมกีฬาเยาวชนริมหาด ลองคลิกดูข้อมูลโรงเรียนแต่ละแห่งด้านล่างได้เลยนะคะ',
  },
}

export const DEMO_EXTRA_PERSPECTIVE_NARRATION: Record<
  'features' | 'neighborhood' | 'schools',
  Record<Exclude<CompassDirection, 'N'>, Record<PropertyLanguageCode, string>>
> = {
  features: {
    E: {
      en: 'Facing East into the private wellness sanctuary — featuring an infrared cedar sauna, cold plunge alcove, and ocean-breeze fitness studio designed for daily longevity.',
      es: 'Mirando al Este hacia el santuario wellness privado con sauna infrarroja de cedro, baño frío y gimnasio con brisa marina.',
      ja: '東側はプライベート・ウェルネス空間。シダー材の赤外線サウナ、コールドプランジ、海風を感じるフィットネスを備えます。',
      th: 'มุมทิศตะวันออกคือโซนเวลเนสส่วนตัว ครบครันด้วยซาวน่าไม้ซีดาร์อินฟราเรด อ่างแช่น้ำเย็น และห้องออกกำลังกายที่เปิดรับลมทะเลค่ะ',
    },
    S: {
      en: 'Facing South toward the smart-home command hub: Lutron HomeWorks lighting scenes, 16 kW concealed solar roof generation, and 40 kWh whole-home battery resilience.',
      es: 'Mirando al Sur hacia el centro inteligente del hogar: escenas Lutron HomeWorks, energía solar de 16 kW y respaldo de baterías de 40 kWh.',
      ja: '南側はスマートホーム設備の中枢。Lutron照明制御、16kW太陽光発電、40kWh全館蓄電池を統合管理します。',
      th: 'มุมทิศใต้แสดงหัวใจระบบสมาร์ทโฮม ควบคุมไฟและผ้าม่านด้วยลูทรอน พร้อมระบบผลิตไฟฟ้าโซลาร์เซลล์และแบตเตอรี่สำรองสี่สิบกิโลวัตต์ชั่วโมงค่ะ',
    },
    W: {
      en: 'Looking West across architectural envelope details: 316 marine-grade stainless steel hardware, thermally broken glazing, and hospital-grade whole-home HEPA filtration.',
      es: 'Mirando al Oeste hacia los detalles constructivos: acero inoxidable marino 316, acristalamiento térmico y filtración HEPA en toda la residencia.',
      ja: '西側は海岸建築仕様の詳細。耐塩害316ステンレス金物、高断熱サッシ、全館HEPA空気清浄システムを採用しています。',
      th: 'มุมทิศตะวันตกเน้นงานวิศวกรรมริมทะเล ใช้วัสดุสเตนเลสเกรดมารีน 316 กระจกกันความร้อน และระบบกรองอากาศ HEPA ทั่วทั้งบ้านค่ะ',
    },
  },
  neighborhood: {
    E: {
      en: 'Eight minutes East lies Malibu Country Mart, Nobu Malibu, farm-to-table cafes, boutique galleries, Whole Foods, and Erewhon organic market.',
      es: 'A ocho minutos al Este se encuentran Malibu Country Mart, Nobu Malibu, galerías, cafés y los mercados orgánicos Whole Foods y Erewhon.',
      ja: '東へ車で8分にはマリブ・カントリーマート、Nobuマリブ、ギャラリー、Whole Foods、Erewhonが揃います。',
      th: 'ขับรถไปทางตะวันออกเพียงแปดนาทีถึงมาลิบูคันทรีมาร์ท ร้านอาหารโนบุ คาเฟ่ริมทะเล และซูเปอร์มาร์เก็ตออร์แกนิกชั้นนำค่ะ',
    },
    S: {
      en: 'Just five minutes inland rise the Santa Monica Mountains — offering scenic ocean-view ridge hikes, cycling routes, and serene equestrian trails.',
      es: 'A solo cinco minutos tierra adentro comienzan las montañas de Santa Mónica, con rutas de senderismo panorámicas, ciclismo y paseos ecuestres.',
      ja: '内陸へわずか5分でサンタモニカ山脈のトレイルへ。太平洋を一望するハイキングやサイクリング、乗馬を楽しめます。',
      th: 'ห่างไปทางทิศใต้เพียงห้านาทีคือแนวเทือกเขาซานตาโมนิกา แหล่งเดินป่าชมวิวทะเล เส้นทางปั่นจักรยาน และเส้นทางขี่ม้าค่ะ',
    },
    W: {
      en: 'Seamless regional access: 25 minutes along Pacific Coast Highway to Santa Monica, 38 minutes to LAX international flights, and 35 minutes to Van Nuys private aviation.',
      es: 'Excelente conectividad: 25 minutos a Santa Mónica por la costa, 38 minutos a vuelos internacionales en LAX y 35 minutos a aviación privada.',
      ja: 'サンタモニカへ25分、LAX国際空港へ38分、プライベート機発着のバンナイズ空港へ35分と広域アクセスも快適です。',
      th: 'เชื่อมต่อการเดินทางอย่างลงตัว เพียงยี่สิบห้านาทีถึงซานตาโมนิกา สามสิบแปดนาทีถึงสนามบินนานาชาติแอลเอเอ็กซ์ และใกล้เทอร์มินัลเครื่องบินส่วนตัวค่ะ',
    },
  },
  schools: {
    E: {
      en: 'Seven minutes East sits Malibu Middle & High School — a California Distinguished campus known for marine biology, STEM innovation, arts, and championship coastal athletics.',
      es: 'A siete minutos al Este se ubica Malibu Middle & High School, destacada por biología marina, programas STEM, artes y deportes.',
      ja: '東へ7分のマリブ中学・高校は、海洋生物学・STEM教育・芸術・スポーツで高い実績を誇る名門公立校です。',
      th: 'ห่างไปทางตะวันออกเจ็ดนาทีคือโรงเรียนมัธยมมาลิบูไฮสคูล โดดเด่นด้านชีววิทยาทางทะเล หลักสูตรสเต็ม ศิลปะ และกีฬาค่ะ',
    },
    S: {
      en: 'Ten minutes down the bluff lies Pepperdine University — bringing collegiate performing arts, lecture series, and scenic coastal campus life minutes from home.',
      es: 'A diez minutos se encuentra Pepperdine University, ofreciendo artes escénicas, conferencias y vida cultural a minutos de casa.',
      ja: '海岸沿いに10分でペパーダイン大学。舞台芸術や講演会など豊かな文化環境が身近に広がります。',
      th: 'เพียงสิบนาทีเลียบชายฝั่งถึงมหาวิทยาลัยเปปเปอร์ไดน์ เติมเต็มชีวิตครอบครัวด้วยศิลปะการแสดง นิทรรศการ และบรรยากาศวิชาการระดับโลกค่ะ',
    },
    W: {
      en: 'Surrounding family parks include Malibu Bluffs Park athletic fields, Zuma Beach Junior Lifeguards, and direct private-academy shuttle routes across the Westside.',
      es: 'Los parques familiares cercanos incluyen Malibu Bluffs Park, el programa Junior Lifeguards en playa Zuma y rutas directas a academias privadas.',
      ja: '周辺にはマリブ・ブラフス公園、ズマビーチのジュニアライフガード、私立校シャトル路線など充実した子育て環境が整っています。',
      th: 'รายล้อมด้วยสวนสาธารณะสนามกีฬามาลิบูบลัฟส์ กิจกรรมเยาวชนริมหาดซูม่า และเส้นทางรถรับส่งสู่โรงเรียนเอกชนชั้นนำอย่างปลอดภัยค่ะ',
    },
  },
}

export const DEMO_EXTRA_ROOM_NAMES: Record<PropertyLanguageCode, Record<string, string>> = {
  en: {
    'room-features-demo': 'Home Features & Smart Systems',
    'room-neighborhood-demo': 'Neighborhood & Beaches',
    'room-schools-demo': 'Top Schools & Community',
  },
  es: {
    'room-features-demo': 'Equipamiento y Hogar Inteligente',
    'room-neighborhood-demo': 'Vecindario y Playas',
    'room-schools-demo': 'Escuelas Top y Comunidad',
  },
  ja: {
    'room-features-demo': '設備・ワイン・スマートホーム',
    'room-neighborhood-demo': '周辺環境・ビーチ・商業施設',
    'room-schools-demo': '名門学区・大学・ファミリー環境',
  },
  th: {
    'room-features-demo': 'จุดเด่นบ้าน เวลเนส และสมาร์ทโฮม',
    'room-neighborhood-demo': 'ทำเล ชายหาด และแหล่งไลฟ์สไตล์',
    'room-schools-demo': 'โรงเรียนชั้นนำและชุมชนครอบครัว',
  },
}

export const DEMO_EXTRA_PERSPECTIVE_LABELS: Record<
  PropertyLanguageCode,
  Record<string, Record<CompassDirection, string>>
> = {
  en: {
    'room-features-demo': {
      N: 'North — 500-Bottle Climate-Controlled Wine Vault & Bar',
      E: 'East — Private Wellness Sauna, Cold Plunge & Gym',
      S: 'South — 16 kW Solar, 40 kWh Backup & Lutron Smart Home',
      W: 'West — 316 Marine-Grade Glazing & HEPA Filtration',
    },
    'room-neighborhood-demo': {
      N: 'North — Deeded Point Dume & Zuma Beach Access (4 Min)',
      E: 'East — Malibu Country Mart, Nobu & Organic Markets (8 Min)',
      S: 'South — Santa Monica Mountains & Coastal Trailheads (5 Min)',
      W: 'West — Santa Monica (25m), LAX (38m) & Private Aviation',
    },
    'room-schools-demo': {
      N: 'North — Webster & Point Dume Elementary (9/10 · 6 Min)',
      E: 'East — Malibu Middle & High School STEM Campus (7 Min)',
      S: 'South — Pepperdine University & Cultural Arts (10 Min)',
      W: 'West — Bluffs Park, Junior Lifeguards & Private Academies',
    },
  },
  es: {
    'room-features-demo': {
      N: 'Norte — Cava Climatizada de 500 Botellas y Bar',
      E: 'Este — Santuario Wellness, Sauna y Gimnasio',
      S: 'Sur — Solar 16 kW, Respaldo 40 kWh y Lutron',
      W: 'Oeste — Acero Marino 316 y Filtración HEPA',
    },
    'room-neighborhood-demo': {
      N: 'Norte — Acceso a Playa Point Dume y Zuma (4 Min)',
      E: 'Este — Malibu Country Mart, Nobu y Mercados (8 Min)',
      S: 'Sur — Montañas de Santa Mónica y Senderos (5 Min)',
      W: 'Oeste — Santa Mónica (25m), LAX (38m) y Aviación Privada',
    },
    'room-schools-demo': {
      N: 'Norte — Primaria Webster y Point Dume (9/10 · 6 Min)',
      E: 'Este — Malibu Middle & High School STEM (7 Min)',
      S: 'Sur — Universidad Pepperdine y Artes (10 Min)',
      W: 'Oeste — Parques Familiares y Colegios Privados',
    },
  },
  ja: {
    'room-features-demo': {
      N: '北 — 500本収容ガラスワインセラー＆バー',
      E: '東 — サウナ・コールドプランジ＆ウェルネス',
      S: '南 — 16kW太陽光・40kWh蓄電池・Lutron制御',
      W: '西 — 耐塩害316マリン仕様＆HEPA空気清浄',
    },
    'room-neighborhood-demo': {
      N: '北 — ポイント・デューム＆ズマビーチ（徒歩4分）',
      E: '東 — マリブ・カントリーマート＆Nobu（車8分）',
      S: '南 — サンタモニカ山脈トレイル（車5分）',
      W: '西 — サンタモニカ25分・LAX38分・プライベート機',
    },
    'room-schools-demo': {
      N: '北 — Webster・Point Dume小学校（9/10・車6分）',
      E: '東 — マリブ中学・高校 STEMキャンパス（車7分）',
      S: '南 — ペパーダイン大学＆劇場（車10分）',
      W: '西 — 公園・ジュニアライフガード＆名門私立校',
    },
  },
  th: {
    'room-features-demo': {
      N: 'เหนือ — ห้องเก็บไวน์กระจก 500 ขวดและบาร์รับรอง',
      E: 'ออก — โซนเวลเนส ซาวน่า อ่างน้ำเย็น และฟิตเนส',
      S: 'ใต้ — โซลาร์ 16 kW แบตเตอรี่ 40 kWh และสมาร์ทโฮม Lutron',
      W: 'ตก — โครงสร้างเกรดมารีน 316 และระบบกรองอากาศ HEPA',
    },
    'room-neighborhood-demo': {
      N: 'เหนือ — ทางลงชายหาดพอยต์ดูมและหาดซูม่า (เดิน 4 นาที)',
      E: 'ออก — มาลิบูคันทรีมาร์ท โนบุ และตลาดออร์แกนิก (8 นาที)',
      S: 'ใต้ — เส้นทางเดินป่าเทือกเขาซานตาโมนิกา (5 นาที)',
      W: 'ตก — ซานตาโมนิกา (25 นาที) และสนามบิน LAX (38 นาที)',
    },
    'room-schools-demo': {
      N: 'เหนือ — โรงเรียนประถม Webster & Point Dume (9/10 · 6 นาที)',
      E: 'ออก — โรงเรียนมัธยม Malibu High หลักสูตร STEM (7 นาที)',
      S: 'ใต้ — มหาวิทยาลัย Pepperdine และศูนย์ศิลปวัฒนธรรม (10 นาที)',
      W: 'ตก — สวนสาธารณะ กีฬาเยาวชน และโรงเรียนเอกชนชั้นนำ',
    },
  },
}

export function findDemoHighlightById(highlightId: string): {
  roomKey: ExtendedDemoRoomKey
  highlight: PropertyRoomHighlight
} | null {
  const target = (highlightId || '').trim().toLowerCase()
  for (const [roomKey, list] of Object.entries(DEMO_ROOM_HIGHLIGHTS) as Array<
    [ExtendedDemoRoomKey, PropertyRoomHighlight[]]
  >) {
    const found = list.find((h) => h.id.toLowerCase() === target)
    if (found) return { roomKey, highlight: found }
  }
  return null
}

/**
 * Builds the 3 additional deep-dive immersive spaces:
 * 6. Home Features & Smart Systems (`room-features-demo`)
 * 7. Neighborhood & Beaches (`room-neighborhood-demo`)
 * 8. Top Schools & Community (`room-schools-demo`)
 */
export function buildDeepDiveDemoSpaces(nowIso: string): PropertyRoom[] {
  const additionWineBar = '/images/property-tours/demo/addition-wine-bar.jpg'
  const additionAduCasita = '/images/property-tours/demo/addition-adu-cabana.jpg'
  const aerialApproach = '/images/property-tours/demo/aerial-coastal-approach.jpg'
  const poolNTwilight = '/images/property-tours/demo/pool-n-twilight.jpg'
  const greatRoomEventParty = '/images/property-tours/demo/great-room-event-party.jpg'
  const greatRoomEventFamily = '/images/property-tours/demo/great-room-event-family.jpg'
  const greatRoomSCoastal = '/images/property-tours/demo/great-room-s-coastal.jpg'
  const primarySuiteOcean = '/images/property-tours/demo/primary-suite-ocean.jpg'
  const agentPresenterPoster = '/images/property-tours/demo/agent-elena-presenter.jpg'

  const clipGrWineBar = getDemoMediaUrl('clip-great-room-addition-wine_cellar_bar.mp4')
  const clipTerraceAdu = getDemoMediaUrl('clip-terrace-addition-adu_casita.mp4')
  const clipAerialApproach = getDemoMediaUrl('clip-aerial-approach-golden.mp4')
  const clipTerracePool = getDemoMediaUrl('clip-terrace-addition-infinity_pool.mp4')
  const clipCurbAppeal = getDemoMediaUrl('clip-curb-appeal-arrival.mp4')
  const clipGrFamily = getDemoMediaUrl('clip-great-room-event-family_gathering.mp4')
  const clipGrParty = getDemoMediaUrl('clip-great-room-event-cocktail_party.mp4')

  const resolveAudio = (
    roomKey: 'features' | 'neighborhood' | 'schools',
    lang: PropertyLanguageCode,
    mode: 'narration' | 'agent'
  ): string =>
    getOptionalDemoMediaUrl(`${mode === 'agent' ? 'agent' : 'narration'}-${roomKey}-${lang}.mp3`) ||
    getOptionalDemoMediaUrl(`narration-${roomKey}-${lang}.mp3`) ||
    buildDemoAudioUrl({ roomKey, lang, mode })

  const resolveAgentVideo = (
    roomKey: 'features' | 'neighborhood' | 'schools',
    lang: PropertyLanguageCode
  ): string | null => getOptionalDemoMediaUrl(`agent-sync-${roomKey}-${lang}.mp4`)

  const resolvePlate = (filename: string, fallbackLocalPath: string): string =>
    getOptionalDemoMediaUrl(filename) || fallbackLocalPath

  const featN = resolvePlate('plate-features-n.jpg', additionWineBar)
  const featE = resolvePlate('plate-features-e.jpg', additionAduCasita)
  const featS = resolvePlate('plate-features-s.jpg', poolNTwilight)
  const featW = resolvePlate('plate-features-w.jpg', greatRoomSCoastal)

  const nbhdN = resolvePlate('plate-neighborhood-n.jpg', aerialApproach)
  const nbhdE = resolvePlate('plate-neighborhood-e.jpg', greatRoomEventParty)
  const nbhdS = resolvePlate('plate-neighborhood-s.jpg', primarySuiteOcean)
  const nbhdW = resolvePlate('plate-neighborhood-w.jpg', additionAduCasita)

  const schN = resolvePlate('plate-schools-n.jpg', greatRoomEventFamily)
  const schE = resolvePlate('plate-schools-e.jpg', aerialApproach)
  const schS = resolvePlate('plate-schools-s.jpg', primarySuiteOcean)
  const schW = resolvePlate('plate-schools-w.jpg', poolNTwilight)

  const buildPerspNarration = (
    roomKey: 'features' | 'neighborhood' | 'schools',
    dir: Exclude<CompassDirection, 'N'>
  ): Record<PropertyLanguageCode, PropertyRoomLocalizedTrack> => {
    const scripts = DEMO_EXTRA_PERSPECTIVE_NARRATION[roomKey][dir]
    return {
      en: {
        script: scripts.en,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-${roomKey}-${dir.toLowerCase()}-en.mp3`) ||
          buildDemoAudioUrl({ roomKey, lang: 'en', mode: 'narration', view: dir }),
      },
      es: {
        script: scripts.es,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-${roomKey}-${dir.toLowerCase()}-es.mp3`) ||
          buildDemoAudioUrl({ roomKey, lang: 'es', mode: 'narration', view: dir }),
      },
      ja: {
        script: scripts.ja,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-${roomKey}-${dir.toLowerCase()}-ja.mp3`) ||
          buildDemoAudioUrl({ roomKey, lang: 'ja', mode: 'narration', view: dir }),
      },
      th: {
        script: scripts.th,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-${roomKey}-${dir.toLowerCase()}-th.mp3`) ||
          buildDemoAudioUrl({ roomKey, lang: 'th', mode: 'narration', view: dir }),
      },
    }
  }

  return [
    {
      id: 'room-features-demo',
      name: 'Home Features & Smart Systems',
      roomType: 'amenity',
      orderIndex: 5,
      description:
        'Deep-dive into estate systems & bespoke features: 500-bottle climate-controlled glass wine vault, private sauna & cold plunge wellness zone, 16 kW solar + 40 kWh battery backup, Lutron HomeWorks, and 316 marine-grade coastal engineering.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: resolveAudio('features', 'en', 'narration'),
      narrationScript:
        'Beyond surface design, explore the bespoke features and invisible engineering that define true estate quality: a 500-bottle glass wine vault, private sauna and cold-plunge sanctuary, 16-kilowatt solar with 40-kilowatt-hour backup, Lutron HomeWorks automation, and marine-grade coastal construction.',
      narrationByLanguage: {
        en: {
          script:
            'Beyond surface design, explore the bespoke features and invisible engineering that define true estate quality: a 500-bottle glass wine vault, private sauna and cold-plunge sanctuary, 16-kilowatt solar with 40-kilowatt-hour backup, Lutron HomeWorks automation, and marine-grade coastal construction.',
          audioUrl: resolveAudio('features', 'en', 'narration'),
        },
        es: {
          script:
            'Más allá del diseño visible, descubra el equipamiento y la ingeniería de alto nivel: cava climatizada de 500 botellas, santuario wellness con sauna y baño frío, energía solar de 16 kW con respaldo de 40 kWh, domótica Lutron HomeWorks y acabados marinos 316.',
          audioUrl: resolveAudio('features', 'es', 'narration'),
        },
        ja: {
          script:
            '洗練された意匠の奥にある本質的な価値をご覧ください。500本収容の定温ワインセラー、専用サウナ＆コールドプランジ、16kW太陽光と40kWh全館蓄電池、Lutronスマート制御、耐塩害マリン仕様建築を網羅しています。',
          audioUrl: resolveAudio('features', 'ja', 'narration'),
        },
        th: {
          script: DEMO_EXTRA_ROOM_THAI_NARRATION.features.narration,
          audioUrl: resolveAudio('features', 'th', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            'What separates a remarkable architectural residence from an ordinary luxury listing is what lives behind the walls — from a five-hundred-bottle wine vault and forty kilowatt-hours of solar backup to a private wellness spa. Tap any feature highlight below for full technical specs.',
          audioUrl: resolveAudio('features', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('features', 'en'),
        },
        es: {
          script:
            'Lo que distingue a una residencia excepcional es la ingeniería detrás de cada muro: cava para quinientas botellas, respaldo solar de cuarenta kilowatts-hora y santuario wellness privado. Toque cualquier detalle debajo para profundizar.',
          audioUrl: resolveAudio('features', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('features', 'es'),
        },
        ja: {
          script:
            '真の邸宅価値は目に見えない設備とエンジニアリングに宿ります。500本ワインセラー、40kWh蓄電池、専用ウェルネス空間まで、下の詳細項目からじっくりご確認ください。',
          audioUrl: resolveAudio('features', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('features', 'ja'),
        },
        th: {
          script: DEMO_EXTRA_ROOM_THAI_NARRATION.features.agentSync,
          audioUrl: resolveAudio('features', 'th', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('features', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS.features,
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — 500-Bottle Climate-Controlled Wine Vault & Bar',
          originalImageUrl: featN,
          transitionToNextVideoUrl: null,
          variants: [
            {
              id: 'var-feat-n-wine',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'none',
              imageUrl: featN,
              motionVideoUrl: clipGrWineBar,
              isVirtuallyModified: true,
              promptSummary: 'Climate-controlled 500-bottle glass wine cellar & quartzite tasting bar',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Private Wellness Sauna, Cold Plunge & Gym',
          originalImageUrl: featE,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('features', 'E'),
          variants: [
            {
              id: 'var-feat-e-wellness',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: featE,
              motionVideoUrl: clipTerraceAdu,
              isVirtuallyModified: true,
              promptSummary: 'Private wellness pavilion with sauna, cold plunge & coastal gym',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — 16 kW Solar, 40 kWh Backup & Lutron Smart Home',
          originalImageUrl: featS,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('features', 'S'),
          variants: [
            {
              id: 'var-feat-s-smart',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: featS,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Smart architectural Lutron lighting scenes & solar battery resilience',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — 316 Marine-Grade Glazing & HEPA Filtration',
          originalImageUrl: featW,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('features', 'W'),
          variants: [
            {
              id: 'var-feat-w-envelope',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: featW,
              isVirtuallyModified: true,
              promptSummary: 'Marine-grade architectural steel, acoustic glass & HEPA filtration',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    {
      id: 'room-neighborhood-demo',
      name: 'Neighborhood & Beaches',
      roomType: 'neighborhood',
      orderIndex: 6,
      description:
        'Explore the surrounding Malibu lifestyle: deeded 4-minute trail to Point Dume & Zuma Beach, 8 minutes to Malibu Country Mart & Nobu dining, 5 minutes to Santa Monica Mountain trails, and 25–38 minutes to Santa Monica & LAX.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: resolveAudio('neighborhood', 'en', 'narration'),
      narrationScript:
        'Step beyond the gates into one of coastal California’s most coveted neighborhoods. Walk four minutes to sheltered Pacific sand at Point Dume, drive eight minutes to Malibu Country Mart and Nobu dining, explore mountain trails five minutes inland, and reach Santa Monica in twenty-five minutes.',
      narrationByLanguage: {
        en: {
          script:
            'Step beyond the gates into one of coastal California’s most coveted neighborhoods. Walk four minutes to sheltered Pacific sand at Point Dume, drive eight minutes to Malibu Country Mart and Nobu dining, explore mountain trails five minutes inland, and reach Santa Monica in twenty-five minutes.',
          audioUrl: resolveAudio('neighborhood', 'en', 'narration'),
        },
        es: {
          script:
            'Salga de la propiedad hacia uno de los vecindarios costeros más exclusivos de California: cuatro minutos a pie hasta la playa de Point Dume, ocho minutos a Malibu Country Mart y Nobu, cinco minutos a senderos de montaña y veinticinco minutos a Santa Mónica.',
          audioUrl: resolveAudio('neighborhood', 'es', 'narration'),
        },
        ja: {
          script:
            '門を出ればカリフォルニア屈指の海岸ライフスタイルが広がります。静かなビーチへ徒歩4分、マリブ・カントリーマートやNobuへ車で8分、山岳トレイルへ5分、サンタモニカへ25分の恵まれたロケーションです。',
          audioUrl: resolveAudio('neighborhood', 'ja', 'narration'),
        },
        th: {
          script: DEMO_EXTRA_ROOM_THAI_NARRATION.neighborhood.narration,
          audioUrl: resolveAudio('neighborhood', 'th', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            'Great real estate is always about location and daily rhythm. From this gate, you are four minutes on foot to uncrowded beach sand, eight minutes to Malibu Country Mart and Nobu, and twenty-five minutes to Santa Monica. Tap any local amenity below for exact walk and drive times.',
          audioUrl: resolveAudio('neighborhood', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('neighborhood', 'en'),
        },
        es: {
          script:
            'Una gran inversión inmobiliaria siempre depende de la ubicación y el estilo de vida. Desde aquí está a cuatro minutos a pie de la playa, ocho minutos de Malibu Country Mart y veinticinco de Santa Mónica. Explore cada amenidad debajo.',
          audioUrl: resolveAudio('neighborhood', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('neighborhood', 'es'),
        },
        ja: {
          script:
            '不動産選びの鍵は日々の暮らしを描く周辺環境にあります。砂浜へ徒歩4分、ショッピングと美食のマリブ中心部へ8分、サンタモニカへ25分。下の項目から詳細な移動時間をご確認ください。',
          audioUrl: resolveAudio('neighborhood', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('neighborhood', 'ja'),
        },
        th: {
          script: DEMO_EXTRA_ROOM_THAI_NARRATION.neighborhood.agentSync,
          audioUrl: resolveAudio('neighborhood', 'th', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('neighborhood', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS.neighborhood,
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — Deeded Point Dume & Zuma Beach Access (4 Min)',
          originalImageUrl: nbhdN,
          transitionToNextVideoUrl: null,
          variants: [
            {
              id: 'var-nbhd-n-beach',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: nbhdN,
              motionVideoUrl: clipAerialApproach,
              isVirtuallyModified: true,
              promptSummary: 'Malibu coastal bluff overlooking Point Dume coves & Zuma Beach access',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Malibu Country Mart, Nobu & Organic Markets (8 Min)',
          originalImageUrl: nbhdE,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('neighborhood', 'E'),
          variants: [
            {
              id: 'var-nbhd-e-dining',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'entertaining',
              event: 'none',
              addition: 'none',
              imageUrl: nbhdE,
              motionVideoUrl: clipGrParty,
              isVirtuallyModified: true,
              promptSummary: 'Coastal Malibu dining, boutique shopping & sunset entertaining culture',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — Santa Monica Mountains & Coastal Trailheads (5 Min)',
          originalImageUrl: nbhdS,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('neighborhood', 'S'),
          variants: [
            {
              id: 'var-nbhd-s-trails',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: nbhdS,
              isVirtuallyModified: true,
              promptSummary: 'Scenic coastal overlook & Santa Monica Mountains trail proximity',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — Santa Monica (25m), LAX (38m) & Private Aviation',
          originalImageUrl: nbhdW,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('neighborhood', 'W'),
          variants: [
            {
              id: 'var-nbhd-w-commute',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: nbhdW,
              motionVideoUrl: clipCurbAppeal,
              isVirtuallyModified: true,
              promptSummary: 'Private coastal departure court toward Santa Monica, LAX & private aviation',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
    {
      id: 'room-schools-demo',
      name: 'Top Schools & Community',
      roomType: 'schools',
      orderIndex: 7,
      description:
        'Award-winning Santa Monica-Malibu Unified School District (9/10 rated K-5 elementary 6 min, Malibu High STEM & Marine Science 7 min), Pepperdine University (10 min), Westside private academies, and Bluffs Park youth sports.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: resolveAudio('schools', 'en', 'narration'),
      narrationScript:
        'For families and long-term investors alike, top-rated schools anchor neighborhood value. Served by the Santa Monica-Malibu Unified School District, California Distinguished elementary schools are six minutes away, Malibu High STEM is seven minutes, and Pepperdine University is ten minutes down the coast.',
      narrationByLanguage: {
        en: {
          script:
            'For families and long-term investors alike, top-rated schools anchor neighborhood value. Served by the Santa Monica-Malibu Unified School District, California Distinguished elementary schools are six minutes away, Malibu High STEM is seven minutes, and Pepperdine University is ten minutes down the coast.',
          audioUrl: resolveAudio('schools', 'en', 'narration'),
        },
        es: {
          script:
            'Para familias e inversionistas, las mejores escuelas respaldan la plusvalía a largo plazo. Dentro del distrito premiado Santa Mónica-Malibú, las primarias destacadas están a seis minutos, Malibu High STEM a siete minutos y Pepperdine University a diez minutos.',
          audioUrl: resolveAudio('schools', 'es', 'narration'),
        },
        ja: {
          script:
            'ファミリー層にも資産価値を重視する投資家にも選ばれる名門学区。高い評価を誇る公立小学校へ6分、STEM・海洋科学教育のマリブ高校へ7分、ペパーダイン大学キャンパスへ10分の安心環境です。',
          audioUrl: resolveAudio('schools', 'ja', 'narration'),
        },
        th: {
          script: DEMO_EXTRA_ROOM_THAI_NARRATION.schools.narration,
          audioUrl: resolveAudio('schools', 'th', 'narration'),
        },
      },
      agentSyncByLanguage: {
        en: {
          script:
            'Schools and community safety are the number-one driver of long-term family demand. Here you are six minutes from nine-out-of-ten public elementary campuses, ten minutes from Pepperdine University, and minutes from Bluffs Park and Junior Lifeguards. Explore each school detail below.',
          audioUrl: resolveAudio('schools', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('schools', 'en'),
        },
        es: {
          script:
            'La calidad educativa y la seguridad comunitaria impulsan la demanda familiar a largo plazo. Aquí está a seis minutos de escuelas primarias calificadas nueve de diez y a diez minutos de Pepperdine University. Explore cada opción debajo.',
          audioUrl: resolveAudio('schools', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('schools', 'es'),
        },
        ja: {
          script:
            '教育水準と地域の安全性は、ファミリー需要と資産価値を支える最大の要素です。高評価の公立校へ6分、ペパーダイン大学へ10分、公園や海洋スポーツ環境も身近です。下の各項目をご覧ください。',
          audioUrl: resolveAudio('schools', 'ja', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('schools', 'ja'),
        },
        th: {
          script: DEMO_EXTRA_ROOM_THAI_NARRATION.schools.agentSync,
          audioUrl: resolveAudio('schools', 'th', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('schools', 'th'),
        },
      },
      highlights: DEMO_ROOM_HIGHLIGHTS.schools,
      perspectives: {
        N: {
          direction: 'N',
          label: 'North — Webster & Point Dume Elementary (9/10 · 6 Min)',
          originalImageUrl: schN,
          transitionToNextVideoUrl: null,
          variants: [
            {
              id: 'var-schools-n-family',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'family_gathering',
              event: 'none',
              addition: 'none',
              imageUrl: schN,
              motionVideoUrl: clipGrFamily,
              isVirtuallyModified: true,
              promptSummary: 'Multi-generational family lifestyle anchored by 9/10 Malibu public schools',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        E: {
          direction: 'E',
          label: 'East — Malibu Middle & High School STEM Campus (7 Min)',
          originalImageUrl: schE,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('schools', 'E'),
          variants: [
            {
              id: 'var-schools-e-high',
              style: 'modern_coastal',
              lighting: 'daylight',
              lifestyle: 'architectural',
              event: 'none',
              addition: 'none',
              imageUrl: schE,
              isVirtuallyModified: true,
              promptSummary: 'Coastal Malibu corridor to Malibu Middle & High STEM campus',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        S: {
          direction: 'S',
          label: 'South — Pepperdine University & Cultural Arts (10 Min)',
          originalImageUrl: schS,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('schools', 'S'),
          variants: [
            {
              id: 'var-schools-s-pepperdine',
              style: 'modern_coastal',
              lighting: 'golden_hour',
              lifestyle: 'quiet_morning',
              event: 'none',
              addition: 'none',
              imageUrl: schS,
              isVirtuallyModified: true,
              promptSummary: 'Oceanfront coastal view toward Pepperdine University & performing arts',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
        W: {
          direction: 'W',
          label: 'West — Bluffs Park, Junior Lifeguards & Private Academies',
          originalImageUrl: schW,
          transitionToNextVideoUrl: null,
          narrationByLanguage: buildPerspNarration('schools', 'W'),
          variants: [
            {
              id: 'var-schools-w-community',
              style: 'modern_coastal',
              lighting: 'twilight',
              lifestyle: 'family_gathering',
              event: 'none',
              addition: 'none',
              imageUrl: schW,
              motionVideoUrl: clipTerracePool,
              isVirtuallyModified: true,
              promptSummary: 'Safe family-centric Malibu community, parks & youth coastal programs',
              generatedAt: nowIso,
              creditsUsed: 30,
            },
          ],
        },
      },
    },
  ]
}
