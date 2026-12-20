import { getDemoMediaUrl, getOptionalDemoMediaUrl } from './demoMediaUrls'
import type {
  CompassDirection,
  CorePropertyLanguageCode,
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
  | 'office'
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
  targetStyle?: PropertyRoomHighlight['targetStyle']
  targetEvent?: PropertyRoomHighlight['targetEvent']
  targetAddition?: PropertyRoomHighlight['targetAddition']
  targetLighting?: PropertyRoomHighlight['targetLighting']
  openCompare?: boolean
  title: Record<CorePropertyLanguageCode, string>
  summary: Record<CorePropertyLanguageCode, string>
  scripts: Record<CorePropertyLanguageCode, string>
}): PropertyRoomHighlight {
  return {
    id: args.id,
    category: args.category,
    badge: args.badge,
    targetDirection: args.targetDirection,
    targetStyle: args.targetStyle,
    targetEvent: args.targetEvent,
    targetAddition: args.targetAddition,
    targetLighting: args.targetLighting,
    openCompare: args.openCompare,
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
      targetAddition: 'wine_cellar_bar',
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
      targetStyle: 'chefs_remodel',
      openCompare: true,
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
      targetDirection: 'N',
      targetAddition: 'outdoor_kitchen',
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
      targetDirection: 'N',
      targetAddition: 'adu_casita',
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

  office: [
    makeHighlight({
      id: 'office-acoustic-fiber',
      roomKey: 'office',
      category: 'smart_home',
      badge: 'Dual 10G Fiber · STC-58',
      targetDirection: 'N',
      title: {
        en: 'Acoustic STC-58 Suite & Redundant 10-Gigabit Fiber',
        es: 'Aislamiento Acústico STC-58 y Fibra Redundante 10G',
        ja: 'STC-58防音仕様・冗長化10ギガ光回線＆Starlink',
        th: 'ห้องทำงานเก็บเสียง STC-58 และไฟเบอร์คู่ 10 กิกะบิต',
      },
      summary: {
        en: 'Double-studded acoustic isolation walls (STC-58), laminated soundproof pocket glass, dual 10G fiber + Starlink failover, and dedicated 40 kWh battery circuit.',
        es: 'Muros acústicos STC-58, fibra simétrica 10G con respaldo Starlink y circuito dedicado conectado a la batería de 40 kWh.',
        ja: 'STC-58遮音壁、10G光回線＋Starlink冗長化、40kWh蓄電池直結の無停電電源を完備。',
        th: 'ผนังเก็บเสียงระดับ STC-58 อินเทอร์เน็ตไฟเบอร์ 10G พร้อมสำรองสัญญาณดาวเทียม Starlink และวงจรไฟสำรองเฉพาะห้อง',
      },
      scripts: {
        en: 'Engineered for global founders and C-suite executives working across New York, London, and Tokyo time zones: STC-58 acoustic wall isolation blocks household noise completely, while dual ten-gigabit fiber lines with automatic Starlink failover and a dedicated battery backup circuit keep every board call uninterrupted.',
        es: 'Diseñada para ejecutivos globales que operan entre Nueva York, Londres y Tokio: el aislamiento acústico STC-58 bloquea cualquier ruido interior, mientras la doble fibra de diez gigabits con respaldo Starlink y circuito de batería dedicado garantizan videollamadas sin interrupciones.',
        ja: 'ニューヨーク・ロンドン・東京と時差を超えて働く経営層のための設計です。STC-58の遮音壁が生活音を完全に遮断し、10ギガ光回線とStarlink自動切替、専用蓄電池回路により重要な役員会議も途切れることがありません。',
        th: 'ออกแบบมาเพื่อผู้บริหารและผู้ก่อตั้งธุรกิจที่ต้องประชุมข้ามโซนเวลาระหว่างนิวยอร์ก ลอนดอน และโตเกียว ด้วยผนังเก็บเสียงระดับ STC-58 ที่ตัดเสียงรบกวนภายในบ้านอย่างสิ้นเชิง พร้อมไฟเบอร์ความเร็วสูงคู่สิบกิกะบิต ระบบสำรองดาวเทียมสตาร์ลิงก์ และวงจรแบตเตอรี่สำรองเฉพาะห้องทำงานค่ะ',
      },
    }),
    makeHighlight({
      id: 'office-walnut-backdrop',
      roomKey: 'office',
      category: 'architecture',
      badge: 'Broadcast Lighting · Walnut',
      targetDirection: 'E',
      title: {
        en: 'Custom Walnut Library & Broadcast Video-Call Backdrop',
        es: 'Biblioteca en Nogal y Fondo Profesional de Video',
        ja: '特注ウォールナット書棚・配信対応ライティング',
        th: 'ชั้นหนังสือไม้วอลนัทสั่งทำและแสงระดับสตูดิโอประชุม',
      },
      summary: {
        en: 'Floor-to-ceiling fluted walnut cabinetry, integrated 97-CRI circadian key lighting preset for executive video conferences, and concealed dual-monitor floor power.',
        es: 'Librero de nogal de piso a techo, iluminación frontal CRI-97 calibrada para videollamadas y cableado oculto en el piso.',
        ja: '床から天井までのウォールナット書棚、演色性CRI97の会議用キーライト、床下電源配線を内蔵。',
        th: 'ตู้หนังสือไม้วอลนัทสูงจรดเพดาน พร้อมระบบแสงหน้ากล้อง CRI 97 สำหรับประชุมทางไกลระดับผู้บริหาร และปลั๊กซ่อนพื้นไร้สายรกตา',
      },
      scripts: {
        en: 'Behind the floating nine-foot white oak executive desk rises a bespoke fluted walnut library wall with museum-grade indirect lighting. Tap the Video Call scene on the Lutron keypad to balance ninety-seven CRI key lighting and lower motorized sheer shades against ocean glare instantly.',
        es: 'Detrás del escritorio flotante de roble blanco se alza una biblioteca de nogal acanalado a medida con iluminación cálida. Con un toque en el panel Lutron, la escena de videollamada equilibra la luz frontal CRI-97 y baja persianas motorizadas contra el reflejo solar.',
        ja: '幅2.7メートルの特注オークデスクの背後には、美しいリブ加工ウォールナット書棚を配置。Lutronのワンタッチ設定で演色性CRI97の会議照明と電動シェードが連動し、海面の反射を抑えた理想的な映像環境を整えます。',
        th: 'ด้านหลังโต๊ะผู้บริหารไม้โอ๊คขาวยาวเก้าฟุต คือผนังชั้นหนังสือไม้วอลนัทเซาะร่องสั่งทำพร้อมไฟซ่อนระดับพิพิธภัณฑ์ เพียงแตะโหมดประชุมวิดีโอบนแผงลูทรอน แสงไฟ CRI 97 และม่านไฟฟ้ากรองแสงทะเลจะปรับสมดุลให้ภาพคมชัดระดับสตูดิโอทันทีค่ะ',
      },
    }),
    makeHighlight({
      id: 'office-private-balcony',
      roomKey: 'office',
      category: 'feature',
      badge: 'Private Ocean Deck · Espresso',
      targetDirection: 'W',
      title: {
        en: 'Private Oceanfront Balcony & Built-In Espresso Bar',
        es: 'Balcón Privado Frente al Mar y Barra de Espresso',
        ja: '海を望む専用バルコニー＆エスプレッソバー',
        th: 'ระเบียงส่วนตัวรับลมทะเลและมุมเอสเปรสโซบาร์ในตัว',
      },
      summary: {
        en: 'Direct corner glass sliders to a secluded Pacific thinking deck, plus a concealed quartzite beverage niche with plumbed espresso, chilled sparkling water, and wine chiller.',
        es: 'Acceso directo a una terraza privada frente al Pacífico y nicho de cuarcita con máquina de espresso, agua con gas y cava personal.',
        ja: '太平洋を見渡す専用思考デッキへ直結。給水式エスプレッソマシン・炭酸水サーバー・小型セラーを内蔵。',
        th: 'ประตูกระจกมุมเปิดตรงสู่ระเบียงคิดงานส่วนตัวริมทะเล พร้อมมุมเครื่องดื่มหินควอตไซต์ เครื่องชงเอสเปรสโซต่อท่อน้ำ และตู้แช่เครื่องดื่มในตัว',
      },
      scripts: {
        en: 'Step straight from your desk onto a private cliffside thinking balcony suspended above the Pacific — ideal for taking walking calls in fresh ocean air. Just inside the south alcove sits a built-in quartzite refreshment bar with plumbed espresso, sparkling water tap, and under-counter beverage chiller.',
        es: 'Salga directamente desde su escritorio hacia un balcón privado frente al Pacífico para atender llamadas con brisa marina. Al interior, un nicho en cuarcita integra cafetera espresso conectada a red, agua con gas y enfriador bajo cubierta.',
        ja: 'デスクから一歩外へ出れば太平洋を望む専用バルコニー。潮風を感じながらの電話やリフレッシュに最適です。室内のアルコーブには給水式エスプレッソマシン、炭酸水タップ、冷蔵ドロワーを備えたバーを内蔵しています。',
        th: 'ก้าวจากโต๊ะทำงานออกสู่ระเบียงส่วนตัวเหนือหน้าผามหาสมุทรแปซิฟิก เหมาะสำหรับเดินคุยสายสำคัญท่ามกลางสายลมทะเล และภายในมุมทิศใต้ยังมีบาร์หินควอตไซต์พร้อมเครื่องชงเอสเปรสโซต่อท่อน้ำตรง น้ำแร่โซดา และตู้แช่เย็นใต้เคาน์เตอร์ครบครันค่ะ',
      },
    }),
  ],
}

export const DEMO_EXTRA_ROOM_THAI_NARRATION: Record<
  'office' | 'features' | 'neighborhood' | 'schools',
  { narration: string; agentSync: string }
> = {
  office: {
    narration:
      'ยินดีต้อนรับสู่ห้องทำงานผู้บริหารวิวมหาสมุทร ซึ่งออกแบบมาเพื่อการทำงานระดับโลกอย่างแท้จริง เริ่มจากทิศเหนือ โต๊ะทำงานไม้โอ๊คขาวสั่งทำยาวเก้าฟุตหันรับวิวแปซิฟิกแบบพาโนรามา พร้อมผนังเก็บเสียงระดับ STC-58 ที่แยกความเงียบสงบออกจากโถงรับแขกอย่างสมบูรณ์ แพนสู่ทิศตะวันออกเพื่อชมชั้นหนังสือไม้วอลนัทเซาะร่องสูงจรดเพดานและไฟโหมดประชุมวิดีโอ CRI 97 ที่ควบคุมด้วยแผงลูทรอนเพียงปลายนิ้ว ทิศใต้ซ่อนบาร์เครื่องดื่มหินควอตไซต์พร้อมเครื่องชงเอสเปรสโซและระบบไฟเบอร์คู่ความเร็วสิบกิกะบิตสำรองด้วยดาวเทียมสตาร์ลิงก์ และปิดท้ายที่ทิศตะวันตก ประตูกระจกเปิดตรงสู่ระเบียงส่วนตัวริมหน้าผาสำหรับพักสายตาหรือรับสายสำคัญกลางลมทะเลค่ะ',
    agentSync:
      'สวัสดีค่ะ ตอนนี้ดิฉันยืนอยู่ในห้องทำงานผู้บริหารวิวมหาสมุทร ซึ่งเป็นพื้นที่ที่ผู้ซื้อระดับซีสูทและผู้ประกอบการถามหามากที่สุดค่ะ ด้านหน้าของคุณคือโต๊ะไม้โอ๊คขาวหันรับวิวมหาสมุทรแบบไร้สิ่งบดบัง ผนังรอบห้องบุฉนวนเก็บเสียงระดับ STC-58 พร้อมไฟเบอร์คู่สิบกิกะบิตและระบบไฟสำรองทั้งห้อง ด้านหลังเป็นชั้นหนังสือไม้วอลนัทสั่งทำพร้อมโหมดไฟประชุมวิดีโอระดับสตูดิโอ และมีระเบียงส่วนตัวพร้อมมุมเอสเปรสโซบาร์ในตัว ลองกดหัวข้อเจาะลึกด้านล่างเพื่อฟังสเปกแต่ละจุดได้เลยนะคะ',
  },
  features: {
    narration:
      'นอกเหนือจากงานออกแบบที่มองเห็นได้ด้วยตา เชิญเจาะลึกระบบวิศวกรรมและฟังก์ชันระดับคฤหาสน์ที่ซ่อนอยู่ทุกตารางนิ้ว เริ่มจากทิศเหนือ ห้องเก็บไวน์กระจกกรองแสงยูวีความจุห้าร้อยขวดพร้อมระบบควบคุมอุณหภูมิและความชื้นคงที่ เคียงคู่บาร์ชิมไวน์หินควอตไซต์ทัชมาฮาล แพนสู่ทิศตะวันออกเพื่อสัมผัสโซนเวลเนสส่วนตัวครบวงจร ทั้งซาวน่าไม้ซีดาร์อินฟราเรด อ่างแช่น้ำเย็น และฟิตเนสรับลมทะเล ทิศใต้คือหัวใจพลังงานอัจฉริยะ แผงโซลาร์เซลล์สิบหกกิโลวัตต์ แบตเตอรี่สำรองสี่สิบกิโลวัตต์ชั่วโมง และระบบสมาร์ทโฮมลูทรอนโฮมเวิร์กส์ และปิดท้ายที่ทิศตะวันตกด้วยวัสดุเกรดมารีน 316 กระจกกันเสียงสองชั้น และระบบกรองอากาศ HEPA ทั่วทั้งบ้านค่ะ',
    agentSync:
      'สิ่งที่ทำให้คฤหาสน์หลังนี้แตกต่างจากบ้านหรูทั่วไปคือคุณภาพของระบบวิศวกรรมเบื้องหลังผนังทุกด้านค่ะ ตั้งแต่ห้องเก็บไวน์กระจกความจุห้าร้อยขวด โซนซาวน่าและอ่างน้ำเย็นส่วนตัว ไปจนถึงระบบโซลาร์เซลล์สิบหกกิโลวัตต์พร้อมแบตเตอรี่สำรองสี่สิบกิโลวัตต์ชั่วโมงที่ดูแลไฟทั้งบ้านได้แม้ยามไฟดับ พร้อมฮาร์ดแวร์สเตนเลสเกรดมารีน 316 ที่ทนไอเค็มทะเลอย่างแท้จริง เชิญกดหัวข้อเจาะลึกด้านล่างเพื่อดูสเปกวิศวกรรมแบบละเอียดได้เลยนะคะ',
  },
  neighborhood: {
    narration:
      'การเลือกบ้านริมทะเลคือการเลือกจังหวะชีวิตในทุกวัน จากประตูหน้าบ้านหลังนี้ แพนสู่ทิศเหนือเพียงเดินสี่นาทีตามเส้นทางส่วนตัวคุณจะลงสู่หาดทรายสีทองอันเงียบสงบของพอยต์ดูมและหาดซูม่า ซึ่งขึ้นชื่อเรื่องคลื่นเซิร์ฟและแนวอ่าวธรรมชาติ แพนไปทางทิศตะวันออกขับรถเพียงแปดนาทีถึงมาลิบูคันทรีมาร์ท ร้านอาหารโนบุริมทะเล คาเฟ่บูติก โฮลฟู้ดส์ และซูเปอร์มาร์เก็ตออร์แกนิกเอเรวอน ทิศใต้ห่างออกไปเพียงห้านาทีคือแนวเทือกเขาซานตาโมนิกาสำหรับเดินป่า ปั่นจักรยาน และขี่ม้าชมวิวมหาสมุทร และทิศตะวันตกเชื่อมต่อสะดวกถึงซานตาโมนิกาในยี่สิบห้านาที และสนามบินนานาชาติแอลเอเอ็กซ์ในสามสิบแปดนาทีค่ะ',
    agentSync:
      'สำหรับผู้ซื้อทั้งอยู่อาศัยเองและนักลงทุน ทำเลคือหัวใจของมูลค่าทรัพย์สินในระยะยาวค่ะ จากรั้วบ้านหลังนี้ คุณเดินเท้าเพียงสี่นาทีถึงชายหาดส่วนตัว ขับรถแปดนาทีถึงมาลิบูคันทรีมาร์ทและร้านอาหารโนบุ ห้านาทีถึงเส้นทางเดินป่าเทือกเขาซานตาโมนิกา และเดินทางสู่ซานตาโมนิกาในยี่สิบห้านาที หรือสนามบินนานาชาติแอลเอเอ็กซ์ภายในสามสิบแปดนาที ลองแตะจุดเด่นด้านล่างเพื่อดูระยะทางและเวลาเดินทางจริงของแต่ละสถานที่ได้เลยนะคะ',
  },
  schools: {
    narration:
      'สำหรับครอบครัวและนักลงทุนระยะยาว คุณภาพการศึกษาคือปัจจัยสำคัญอันดับหนึ่งที่รักษามูลค่าทรัพย์สิน บ้านหลังนี้ตั้งอยู่ในเขตการศึกษาซานตาโมนิกา-มาลิบูอันโด่งดัง เริ่มจากทิศเหนือ ขับรถเพียงหกนาทีถึงโรงเรียนประถมระดับเก้าเต็มสิบอย่างเว็บสเตอร์และพอยต์ดูมเอเลเมนทารีที่ได้รับรางวัลระดับรัฐแคลิฟอร์เนีย แพนสู่ทิศตะวันออกเพียงเจ็ดนาทีถึงโรงเรียนมัธยมมาลิบูไฮสคูลซึ่งโดดเด่นด้านชีววิทยาทางทะเลและหลักสูตรสเต็ม ทิศใต้เพียงสิบนาทีเลียบชายฝั่งคือวิทยาเขตมหาวิทยาลัยเปปเปอร์ไดน์พร้อมศูนย์ศิลปะการแสดง และทิศตะวันตกรายล้อมด้วยสวนสาธารณะมาลิบูบลัฟส์ กิจกรรมเยาวชนริมหาด และรถรับส่งโรงเรียนเอกชนชั้นนำค่ะ',
    agentSync:
      'เรื่องการศึกษาและความปลอดภัยของชุมชนคือเหตุผลอันดับหนึ่งที่ครอบครัวเลือกลงหลักปักฐานที่นี่ค่ะ คุณอยู่ห่างจากโรงเรียนประถมรัฐบาลระดับเก้าเต็มสิบเพียงหกนาที ห่างจากโรงเรียนมัธยมมาลิบูไฮสคูลเจ็ดนาที และเพียงสิบนาทีถึงมหาวิทยาลัยเปปเปอร์ไดน์ พร้อมสวนสาธารณะสนามกีฬา โปรแกรมเยาวชนริมหาดซูม่า และเส้นทางเชื่อมต่อโรงเรียนเอกชนชั้นนำของฝั่งเวสต์ไซด์ ลองกดสำรวจข้อมูลโรงเรียนแต่ละแห่งด้านล่างได้เลยนะคะ',
  },
}

export const DEMO_EXTRA_PERSPECTIVE_NARRATION: Record<
  'office' | 'features' | 'neighborhood' | 'schools',
  Record<Exclude<CompassDirection, 'N'>, Record<CorePropertyLanguageCode, string>>
> = {
  office: {
    E: {
      en: 'Facing East toward the bespoke floor-to-ceiling fluted walnut library wall with integrated museum shelves, concealed file credenzas, and 97-CRI Lutron broadcast video-conference lighting.',
      es: 'Mirando al Este hacia la biblioteca de nogal acanalado de piso a techo con almacenamiento oculto e iluminación Lutron CRI-97 calibrada para videollamadas ejecutivas.',
      ja: '東側は床から天井までの特注ウォールナット書棚と収納キャビネット。演色性CRI97の会議照明によりオンライン会議も完璧な映りです。',
      th: 'มุมทิศตะวันออกโดดเด่นด้วยผนังชั้นหนังสือไม้วอลนัทเซาะร่องสูงจรดเพดาน ตู้เก็บเอกสารแบบซ่อนบาน และระบบแสงประชุมวิดีโอ CRI 97 จากลูทรอนค่ะ',
    },
    S: {
      en: 'Looking South toward the acoustic STC-58 double-laminated pocket entry doors, quiet leather reading alcove, and concealed Taj Mahal quartzite espresso and sparkling water refreshment bar.',
      es: 'Mirando al Sur hacia las puertas corredizas acústicas STC-58, el rincón de lectura y la barra oculta de cuarcita con cafetera espresso y agua con gas.',
      ja: '南側はSTC-58防音ガラス扉、静かな読書ラウンジ、そして給水式エスプレッソマシンと炭酸水サーバーを備えたクォーツァイトバーを配置しています。',
      th: 'มุมทิศใต้แสดงประตูกระจกบานเลื่อนเก็บเสียงระดับ STC-58 มุมโซฟาอ่านหนังสือ และบาร์เครื่องดื่มหินควอตไซต์พร้อมเครื่องชงเอสเปรสโซและน้ำแร่โซดาในตัวค่ะ',
    },
    W: {
      en: 'Facing West across corner-retracting glass sliders onto a private blufftop thinking deck — offering fresh Pacific breezes, unobstructed sunset views, and acoustic serenity for walking executive calls.',
      es: 'Mirando al Oeste a través de ventanales retráctiles hacia una terraza privada frente al Pacífico, ideal para llamadas al aire libre con vistas al atardecer.',
      ja: '西側は角部が大きく開くガラス扉から専用オーシャンデッキへ直結。潮風と夕日を望みながらの電話や集中思索に最適な空間です。',
      th: 'มุมทิศตะวันตกเปิดประตูกระจกเข้ามุมสู่ระเบียงส่วนตัวเหนือหน้าผา รับสายลมทะเลและวิวพระอาทิตย์ตก เหมาะสำหรับการเดินคุยสายงานอย่างเป็นส่วนตัวค่ะ',
    },
  },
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

export const DEMO_EXTRA_ROOM_NAMES: Record<CorePropertyLanguageCode, Record<string, string>> = {
  en: {
    'room-office-demo': 'Remote Executive Office',
    'room-features-demo': 'Home Features & Smart Systems',
    'room-neighborhood-demo': 'Neighborhood & Beaches',
    'room-schools-demo': 'Top Schools & Community',
  },
  es: {
    'room-office-demo': 'Oficina Ejecutiva Remota',
    'room-features-demo': 'Equipamiento y Hogar Inteligente',
    'room-neighborhood-demo': 'Vecindario y Playas',
    'room-schools-demo': 'Escuelas Top y Comunidad',
  },
  ja: {
    'room-office-demo': 'エグゼクティブ・リモート書斎',
    'room-features-demo': '設備・ワイン・スマートホーム',
    'room-neighborhood-demo': '周辺環境・ビーチ・商業施設',
    'room-schools-demo': '名門学区・大学・ファミリー環境',
  },
  th: {
    'room-office-demo': 'ห้องทำงานผู้บริหารวิวมหาสมุทร',
    'room-features-demo': 'จุดเด่นบ้าน เวลเนส และสมาร์ทโฮม',
    'room-neighborhood-demo': 'ทำเล ชายหาด และแหล่งไลฟ์สไตล์',
    'room-schools-demo': 'โรงเรียนชั้นนำและชุมชนครอบครัว',
  },
}

export const DEMO_EXTRA_PERSPECTIVE_LABELS: Partial<
  Record<PropertyLanguageCode, Record<string, Record<CompassDirection, string>>>
> & { en: Record<string, Record<CompassDirection, string>> } = {
  en: {
    'room-office-demo': {
      N: 'North — Oceanfront Executive Desk & Dual-Display Workstation',
      E: 'East — Custom Fluted Walnut Library & Broadcast Call Backdrop',
      S: 'South — STC-58 Acoustic Glass Entry & Quartzite Espresso Bar',
      W: 'West — Private Blufftop Thinking Balcony & Sunset Deck',
    },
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
    'room-office-demo': {
      N: 'Norte — Escritorio Ejecutivo Frente al Mar y Estación Dual',
      E: 'Este — Biblioteca de Nogal y Fondo Profesional de Videollamada',
      S: 'Sur — Puerta Acústica STC-58 y Barra de Espresso en Cuarcita',
      W: 'Oeste — Balcón Privado de Trabajo y Vista al Atardecer',
    },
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
    'room-office-demo': {
      N: '北 — 太平洋を一望する特注オーク執務デスク',
      E: '東 — ウォールナット書棚・配信対応バックドロップ',
      S: '南 — STC-58防音ガラス扉＆クォーツァイト・エスプレッソバー',
      W: '西 — プライベート・オーシャン思考バルコニー',
    },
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
    'room-office-demo': {
      N: 'เหนือ — โต๊ะผู้บริหารไม้โอ๊คขาววิวมหาสมุทรพาโนรามา',
      E: 'ออก — ผนังชั้นหนังสือไม้วอลนัทและไฟประชุมระดับสตูดิโอ',
      S: 'ใต้ — ประตูกระจกเก็บเสียง STC-58 และบาร์เอสเปรสโซหินควอตไซต์',
      W: 'ตก — ระเบียงส่วนตัวริมหน้าผารับลมทะเล',
    },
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
    roomKey: 'office' | 'features' | 'neighborhood' | 'schools',
    lang: PropertyLanguageCode,
    mode: 'narration' | 'agent'
  ): string =>
    getOptionalDemoMediaUrl(`${mode === 'agent' ? 'agent' : 'narration'}-${roomKey}-${lang}.mp3`) ||
    buildDemoAudioUrl({ roomKey, lang, mode })

  const resolveAgentVideo = (
    roomKey: 'office' | 'features' | 'neighborhood' | 'schools',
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
    roomKey: 'office' | 'features' | 'neighborhood' | 'schools',
    dir: Exclude<CompassDirection, 'N'>
  ): Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>> => {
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
      orderIndex: 6,
      overviewTargetDurationSec: 48,
      description:
        'Deep-dive into estate systems & bespoke features: 500-bottle climate-controlled glass wine vault, private sauna & cold plunge wellness zone, 16 kW solar + 40 kWh battery backup, Lutron HomeWorks, and 316 marine-grade coastal engineering.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: resolveAudio('features', 'en', 'narration'),
      narrationScript:
        'Beyond surface design, true estate pedigree lives inside the bespoke features and invisible engineering built into every wall. Starting along the North wall, inspect the climate-controlled, UV-shielded 500-bottle glass wine vault and bookmatched Taj Mahal quartzite tasting bar. Panning East reveals the private wellness sanctuary with a Western Red Cedar infrared sauna, cold-plunge alcove, and sunlit ocean-breeze gym. Along the South facade, a concealed 16-kilowatt solar array pairs with 40 kilowatt-hours of whole-home battery storage and Lutron HomeWorks lighting automation. Finally, the West architectural detail highlights 316 marine-grade stainless steel hardware, double-glazed acoustic glass, and hospital-grade whole-home HEPA air filtration.',
      narrationByLanguage: {
        en: {
          script:
            'Beyond surface design, true estate pedigree lives inside the bespoke features and invisible engineering built into every wall. Starting along the North wall, inspect the climate-controlled, UV-shielded 500-bottle glass wine vault and bookmatched Taj Mahal quartzite tasting bar. Panning East reveals the private wellness sanctuary with a Western Red Cedar infrared sauna, cold-plunge alcove, and sunlit ocean-breeze gym. Along the South facade, a concealed 16-kilowatt solar array pairs with 40 kilowatt-hours of whole-home battery storage and Lutron HomeWorks lighting automation. Finally, the West architectural detail highlights 316 marine-grade stainless steel hardware, double-glazed acoustic glass, and hospital-grade whole-home HEPA air filtration.',
          audioUrl: resolveAudio('features', 'en', 'narration'),
        },
        es: {
          script:
            'Más allá del diseño visible, el verdadero valor patrimonial vive en la ingeniería oculta y el equipamiento de alto nivel de cada muro. Comenzando al Norte, descubra la cava climatizada de vidrio con filtro UV para 500 botellas y barra de cata en cuarcita Taj Mahal. Girando al Este se despliega el santuario wellness privado con sauna infrarroja de cedro, baño frío y gimnasio con brisa marina. Al Sur, un sistema solar de 16 kW con respaldo de baterías de 40 kWh y domótica Lutron HomeWorks mantiene la residencia autónoma y eficiente. Al Oeste destacan los herrajes marinos 316, doble acristalamiento acústico y filtración HEPA integral.',
          audioUrl: resolveAudio('features', 'es', 'narration'),
        },
        ja: {
          script:
            '洗練された意匠の奥に宿る本質的な資産価値をご覧ください。北面はUVカット複層ガラスを採用した500本収容の定温・定湿ワインセラーとタージマハル・クォーツァイトのテイスティングバー。東面にはシダー材の赤外線サウナ、コールドプランジ、海風を感じるプライベートフィットネスを完備しています。南面は16kW太陽光発電、40kWh全館蓄電池、Lutron HomeWorksによる照明・電動シェード統合制御を搭載。さらに西面の詳細では耐塩害316ステンレス金物、防音複層サッシ、全館HEPA空気清浄システムをご確認いただけます。',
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
            'What separates a legacy architectural estate from an ordinary luxury listing is what lives behind every wall. As we pan through this space, notice the 500-bottle UV-shielded wine vault, the private cedar sauna and cold-plunge spa, 16 kilowatts of solar paired with 40 kilowatt-hours of battery backup, Lutron HomeWorks scenes, and 316 marine-grade hardware engineered specifically for salt-air oceanfront longevity. Tap any feature deep-dive below for full technical specs.',
          audioUrl: resolveAudio('features', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('features', 'en'),
        },
        es: {
          script:
            'Lo que distingue a una residencia arquitectónica excepcional es la ingeniería detrás de cada muro: cava climatizada para quinientas botellas, santuario wellness con sauna y baño frío, respaldo solar de cuarenta kilowatts-hora, domótica Lutron y acabados marinos 316 diseñados para el océano. Toque cualquier detalle debajo para profundizar.',
          audioUrl: resolveAudio('features', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('features', 'es'),
        },
        ja: {
          script:
            '真の邸宅価値は目に見えない設備とエンジニアリングに宿ります。500本ワインセラー、専用サウナとコールドプランジ、16kW太陽光と40kWh蓄電池、Lutron制御、そして耐塩害316マリン仕様まで、下の各詳細項目からじっくりご確認ください。',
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
              motionVideoUrl: getOptionalDemoMediaUrl('clip-features-overview-01-n.mp4') || clipGrWineBar,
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
              motionVideoUrl: getOptionalDemoMediaUrl('clip-features-overview-02-e.mp4') || clipTerraceAdu,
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
              motionVideoUrl: getOptionalDemoMediaUrl('clip-features-overview-03-s.mp4') || clipTerracePool,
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
              motionVideoUrl: getOptionalDemoMediaUrl('clip-features-overview-04-w.mp4') || undefined,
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
      orderIndex: 7,
      overviewTargetDurationSec: 46,
      description:
        'Explore the surrounding Malibu lifestyle: deeded 4-minute trail to Point Dume & Zuma Beach, 8 minutes to Malibu Country Mart & Nobu dining, 5 minutes to Santa Monica Mountain trails, and 25–38 minutes to Santa Monica & LAX.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: resolveAudio('neighborhood', 'en', 'narration'),
      narrationScript:
        'Step beyond the private gates into one of coastal California’s most coveted daily rhythms. Looking North along the bluff, a deeded four-minute footpath descends directly to sheltered golden sand at Point Dume and Zuma Beach for morning swims, paddleboarding, and sunset surf. Eight minutes East brings you to Malibu Country Mart, Nobu Malibu, farm-to-table cafes, Whole Foods, and Erewhon organic market. Five minutes South rise the scenic Santa Monica Mountains with ocean-view ridge hiking, cycling, and equestrian trails. And facing West along Pacific Coast Highway, you enjoy effortless regional reach: twenty-five minutes to Santa Monica, thirty-eight minutes to LAX international departures, and thirty-five minutes to Van Nuys private aviation.',
      narrationByLanguage: {
        en: {
          script:
            'Step beyond the private gates into one of coastal California’s most coveted daily rhythms. Looking North along the bluff, a deeded four-minute footpath descends directly to sheltered golden sand at Point Dume and Zuma Beach for morning swims, paddleboarding, and sunset surf. Eight minutes East brings you to Malibu Country Mart, Nobu Malibu, farm-to-table cafes, Whole Foods, and Erewhon organic market. Five minutes South rise the scenic Santa Monica Mountains with ocean-view ridge hiking, cycling, and equestrian trails. And facing West along Pacific Coast Highway, you enjoy effortless regional reach: twenty-five minutes to Santa Monica, thirty-eight minutes to LAX international departures, and thirty-five minutes to Van Nuys private aviation.',
          audioUrl: resolveAudio('neighborhood', 'en', 'narration'),
        },
        es: {
          script:
            'Salga de la propiedad hacia uno de los vecindarios costeros más codiciados de California. Hacia el Norte, un sendero privado de cuatro minutos a pie desciende a las playas tranquilas de Point Dume y Zuma para nadar, hacer surf o caminar al atardecer. A ocho minutos al Este se encuentran Malibu Country Mart, Nobu Malibu, galerías y los mercados orgánicos Whole Foods y Erewhon. Cinco minutos al Sur comienzan las montañas de Santa Mónica con rutas de senderismo panorámico, ciclismo y paseos ecuestres. Y hacia el Oeste por la autopista costera, llegará en veinticinco minutos a Santa Mónica y treinta y ocho minutos al aeropuerto internacional LAX.',
          audioUrl: resolveAudio('neighborhood', 'es', 'narration'),
        },
        ja: {
          script:
            '門を一歩出ればカリフォルニア屈指の海岸ライフスタイルが広がります。北側へ徒歩わずか4分の専用小道を下れば、静かなポイント・デュームとズマビーチの砂浜が広がり、朝のサーフィンや散歩が日常に。東へ車で8分にはマリブ・カントリーマート、Nobuマリブ、Whole Foods、Erewhonなど洗練された美食とショッピングが集まります。南へ5分でサンタモニカ山脈の絶景ハイキングや乗馬トレイルへアクセスでき、西方面へ走ればサンタモニカまで25分、LAX国際空港まで38分、プライベート機発着空港へ35分と広域利便性も抜群です。',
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
            'Great coastal real estate is always anchored by daily lifestyle and scarcity. From this gate, you walk four minutes to sheltered Point Dume and Zuma Beach sand, drive eight minutes to Malibu Country Mart, Nobu, and organic markets, reach Santa Monica Mountain trails in five minutes, and connect to Santa Monica in twenty-five minutes or LAX in thirty-eight. Tap any neighborhood deep-dive below for exact walk and drive times.',
          audioUrl: resolveAudio('neighborhood', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('neighborhood', 'en'),
        },
        es: {
          script:
            'Una gran inversión inmobiliaria siempre se respalda en ubicación y estilo de vida. Desde aquí está a cuatro minutos a pie de la playa, ocho minutos de Malibu Country Mart y Nobu, cinco minutos de senderos de montaña y veinticinco de Santa Mónica. Explore cada amenidad debajo.',
          audioUrl: resolveAudio('neighborhood', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('neighborhood', 'es'),
        },
        ja: {
          script:
            '不動産選びの鍵は日々の暮らしを描く周辺環境にあります。砂浜へ徒歩4分、ショッピングと美食のマリブ中心部へ8分、山岳トレイルへ5分、サンタモニカへ25分。下の項目から詳細な移動時間をご確認ください。',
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-neighborhood-overview-01-n.mp4') || clipAerialApproach,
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-neighborhood-overview-02-e.mp4') || clipGrParty,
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-neighborhood-overview-03-s.mp4') || undefined,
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-neighborhood-overview-04-w.mp4') || clipCurbAppeal,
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
      orderIndex: 8,
      overviewTargetDurationSec: 46,
      description:
        'Award-winning Santa Monica-Malibu Unified School District (9/10 rated K-5 elementary 6 min, Malibu High STEM & Marine Science 7 min), Pepperdine University (10 min), Westside private academies, and Bluffs Park youth sports.',
      renovationEstimateUsd: null,
      anchorDirection: 'N',
      narrationAudioUrl: resolveAudio('schools', 'en', 'narration'),
      narrationScript:
        'For families and long-term investors alike, top-rated schools are the single strongest anchor of enduring neighborhood value. Served by the award-winning Santa Monica-Malibu Unified School District, our North view highlights California Distinguished elementary campuses — Webster and Point Dume Elementary, rated nine out of ten and just six minutes away with intimate class sizes. Panning East brings you seven minutes from Malibu Middle and High School’s celebrated STEM, marine biology, arts, and championship coastal athletics campus. Ten minutes South down the coastline sits Pepperdine University, bringing collegiate performing arts and lecture series close to home. Finally, our West angle showcases Malibu Bluffs Park athletic fields, Zuma Beach Junior Lifeguards, and convenient private-academy shuttle routes.',
      narrationByLanguage: {
        en: {
          script:
            'For families and long-term investors alike, top-rated schools are the single strongest anchor of enduring neighborhood value. Served by the award-winning Santa Monica-Malibu Unified School District, our North view highlights California Distinguished elementary campuses — Webster and Point Dume Elementary, rated nine out of ten and just six minutes away with intimate class sizes. Panning East brings you seven minutes from Malibu Middle and High School’s celebrated STEM, marine biology, arts, and championship coastal athletics campus. Ten minutes South down the coastline sits Pepperdine University, bringing collegiate performing arts and lecture series close to home. Finally, our West angle showcases Malibu Bluffs Park athletic fields, Zuma Beach Junior Lifeguards, and convenient private-academy shuttle routes.',
          audioUrl: resolveAudio('schools', 'en', 'narration'),
        },
        es: {
          script:
            'Para familias e inversionistas a largo plazo, las escuelas de primer nivel respaldan la plusvalía patrimonial. Dentro del premiado distrito Santa Mónica-Malibú, nuestra vista al Norte destaca las primarias Webster y Point Dume, calificadas nueve de diez y a solo seis minutos con aulas reducidas. Al Este, a siete minutos, se encuentra Malibu Middle and High School, reconocida por sus programas STEM, biología marina y deportes. Diez minutos al Sur se ubica Pepperdine University con artes escénicas y vida cultural, mientras al Oeste disfrutará de Malibu Bluffs Park, Junior Lifeguards y rutas directas a academias privadas.',
          audioUrl: resolveAudio('schools', 'es', 'narration'),
        },
        ja: {
          script:
            'ファミリー層にも資産価値を重視する投資家にも選ばれる名門学区環境です。北面では高い評価（9/10）を誇るサンタモニカ・マリブ統一学区の公立小学校へ車でわずか6分。東へ7分のマリブ中学・高校は、海洋生物学・STEM教育・芸術・スポーツで州内有数の実績を誇ります。海岸沿いに南へ10分でペパーダイン大学が広がり、舞台芸術や講演会も身近に。さらに西側にはマリブ・ブラフス公園のスポーツ施設、ズマビーチのジュニアライフガード、私立進学校シャトル路線が整います。',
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
            'Schools and community safety are the number-one driver of long-term family demand and resale resilience. Here you are six minutes from nine-out-of-ten California Distinguished elementary schools, seven minutes from Malibu High’s STEM and marine science campus, ten minutes from Pepperdine University, and surrounded by Bluffs Park athletic fields and Junior Lifeguards. Explore each school and community deep-dive below.',
          audioUrl: resolveAudio('schools', 'en', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('schools', 'en'),
        },
        es: {
          script:
            'La calidad educativa y la seguridad comunitaria impulsan la demanda familiar y el valor de reventa a largo plazo. Aquí está a seis minutos de escuelas primarias calificadas nueve de diez, siete minutos de Malibu High STEM y diez minutos de Pepperdine University. Explore cada opción debajo.',
          audioUrl: resolveAudio('schools', 'es', 'agent'),
          posterImageUrl: agentPresenterPoster,
          videoUrl: resolveAgentVideo('schools', 'es'),
        },
        ja: {
          script:
            '教育水準と地域の安全性は、ファミリー需要と資産価値を支える最大の要素です。高評価の公立小学校へ6分、STEM・海洋科学のマリブ高校へ7分、ペパーダイン大学へ10分、公園や海洋スポーツ環境も身近です。下の各項目をご覧ください。',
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-schools-overview-01-n.mp4') || clipGrFamily,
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-schools-overview-02-e.mp4') || undefined,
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-schools-overview-03-s.mp4') || undefined,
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
              motionVideoUrl:
                getOptionalDemoMediaUrl('clip-schools-overview-04-w.mp4') || clipTerracePool,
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

/**
 * Builds Space #5: Remote Executive Office (`room-office-demo`) — acoustically isolated
 * oceanfront executive study with STC-58 walls, dual 10G fiber + Starlink failover,
 * custom walnut broadcast library backdrop, built-in espresso bar & private bluff deck.
 */
export function buildRemoteExecutiveOfficeSpace(nowIso: string): PropertyRoom {
  const primarySuiteOcean = '/images/property-tours/demo/primary-suite-ocean.jpg'
  const greatRoomECoastal = '/images/property-tours/demo/great-room-e-coastal.jpg'
  const greatRoomSCoastal = '/images/property-tours/demo/great-room-s-coastal.jpg'
  const aerialApproach = '/images/property-tours/demo/aerial-coastal-approach.jpg'
  const additionAduCasita = '/images/property-tours/demo/addition-adu-cabana.jpg'
  const agentPresenterPoster = '/images/property-tours/demo/agent-elena-presenter.jpg'

  const clipPrimarySuite = getDemoMediaUrl('clip-primary-suite-morning.mp4')
  const clipTerraceAdu = getDemoMediaUrl('clip-terrace-addition-adu_casita.mp4')
  const clipAerialApproach = getDemoMediaUrl('clip-aerial-approach-golden.mp4')

  const resolvePlate = (filename: string, fallbackLocalPath: string): string =>
    getOptionalDemoMediaUrl(filename) || fallbackLocalPath

  const officeN = resolvePlate('plate-office-n.jpg', primarySuiteOcean)
  const officeE = resolvePlate('plate-office-e.jpg', greatRoomECoastal)
  const officeS = resolvePlate('plate-office-s.jpg', greatRoomSCoastal)
  const officeW = resolvePlate('plate-office-w.jpg', additionAduCasita)

  const resolveAudio = (lang: PropertyLanguageCode, mode: 'narration' | 'agent'): string =>
    getOptionalDemoMediaUrl(`${mode === 'agent' ? 'agent' : 'narration'}-office-${lang}.mp3`) ||
    buildDemoAudioUrl({ roomKey: 'office', lang, mode })

  const buildPerspNarration = (
    dir: Exclude<CompassDirection, 'N'>
  ): Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>> => {
    const scripts = DEMO_EXTRA_PERSPECTIVE_NARRATION.office[dir]
    return {
      en: {
        script: scripts.en,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-office-${dir.toLowerCase()}-en.mp3`) ||
          buildDemoAudioUrl({ roomKey: 'office', lang: 'en', mode: 'narration', view: dir }),
      },
      es: {
        script: scripts.es,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-office-${dir.toLowerCase()}-es.mp3`) ||
          buildDemoAudioUrl({ roomKey: 'office', lang: 'es', mode: 'narration', view: dir }),
      },
      ja: {
        script: scripts.ja,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-office-${dir.toLowerCase()}-ja.mp3`) ||
          buildDemoAudioUrl({ roomKey: 'office', lang: 'ja', mode: 'narration', view: dir }),
      },
      th: {
        script: scripts.th,
        audioUrl:
          getOptionalDemoMediaUrl(`persp-office-${dir.toLowerCase()}-th.mp3`) ||
          buildDemoAudioUrl({ roomKey: 'office', lang: 'th', mode: 'narration', view: dir }),
      },
    }
  }

  return {
    id: 'room-office-demo',
    name: 'Remote Executive Office',
    roomType: 'office',
    orderIndex: 4,
    overviewTargetDurationSec: 46,
    description:
      'Acoustically isolated STC-58 oceanfront executive office with dual 10G fiber + Starlink failover, custom fluted walnut broadcast video-call backdrop, Lutron 97-CRI lighting, plumbed espresso bar, and private blufftop balcony.',
    renovationEstimateUsd: 38000,
    anchorDirection: 'N',
    narrationAudioUrl: resolveAudio('en', 'narration'),
    narrationScript:
      'Welcome to the Remote Executive Office — a true C-suite oceanfront sanctuary engineered for distraction-free global leadership. Beginning along the North panoramic window wall, a custom nine-foot rift-cut white oak desk floats directly above the Pacific horizon, wired with concealed floor power, dual ten-gigabit fiber, automatic Starlink failover, and a dedicated battery backup circuit. Panning East reveals the floor-to-ceiling fluted walnut library wall with museum-grade indirect shelving and a one-touch Lutron Video Call preset calibrated to ninety-seven CRI key lighting. Along the South wall, STC-58 acoustic double-laminated pocket doors block household sound completely beside a plumbed Taj Mahal quartzite espresso and sparkling water bar. Finally, the West corner glass sliders open onto a secluded cliffside thinking balcony suspended above the surf.',
    narrationByLanguage: {
      en: {
        script:
          'Welcome to the Remote Executive Office — a true C-suite oceanfront sanctuary engineered for distraction-free global leadership. Beginning along the North panoramic window wall, a custom nine-foot rift-cut white oak desk floats directly above the Pacific horizon, wired with concealed floor power, dual ten-gigabit fiber, automatic Starlink failover, and a dedicated battery backup circuit. Panning East reveals the floor-to-ceiling fluted walnut library wall with museum-grade indirect shelving and a one-touch Lutron Video Call preset calibrated to ninety-seven CRI key lighting. Along the South wall, STC-58 acoustic double-laminated pocket doors block household sound completely beside a plumbed Taj Mahal quartzite espresso and sparkling water bar. Finally, the West corner glass sliders open onto a secluded cliffside thinking balcony suspended above the surf.',
        audioUrl: resolveAudio('en', 'narration'),
      },
      es: {
        script:
          'Bienvenidos a la Oficina Ejecutiva Remota, un santuario privado frente al mar diseñado para líderes globales. Comenzando en el muro Norte, un escritorio flotante de roble blanco mira directamente al horizonte del Pacífico, equipado con doble fibra simétrica de diez gigabits, respaldo satelital Starlink y circuito de batería dedicado. Girando al Este se alza una biblioteca de nogal acanalado de piso a techo con iluminación frontal Lutron CRI-97 calibrada para videollamadas ejecutivas. En el muro Sur, puertas corredizas acústicas STC-58 aíslan por completo el ruido interior junto a una barra de cuarcita con cafetera espresso integrada. Y hacia el Oeste, los ventanales abren a un balcón privado frente al océano.',
        audioUrl: resolveAudio('es', 'narration'),
      },
      ja: {
        script:
          'グローバルに活躍する経営層のために設計された、オーシャンフロントのエグゼクティブ・リモート書斎へようこそ。北面のパノラマ窓に沿って幅2.7メートルの特注ホワイトオーク執務デスクを配置し、10ギガ光回線・Starlink冗長化・専用蓄電池回路を完備しています。東面には床から天井までのウォールナット書棚と、演色性CRI97のLutron会議用ライティングを内蔵。南面はSTC-58防音ガラス扉が生活音を遮断し、給水式エスプレッソマシンを備えたクォーツァイトバーを併設。西面のコーナーガラス扉からは潮風を感じる専用バルコニーへ直接出られます。',
        audioUrl: resolveAudio('ja', 'narration'),
      },
      th: {
        script: DEMO_EXTRA_ROOM_THAI_NARRATION.office.narration,
        audioUrl: resolveAudio('th', 'narration'),
      },
    },
    agentSyncByLanguage: {
      en: {
        script:
          'For remote founders and global executives, this dedicated oceanfront office is often the deciding room of the entire estate. You have STC-58 acoustic isolation from the rest of the home, dual ten-gigabit fiber with Starlink failover and battery backup, a tailored fluted walnut broadcast backdrop with 97-CRI Lutron video lighting, a built-in quartzite espresso bar, and your own private bluff balcony for walking calls. Tap any highlight below for full workspace specs.',
        audioUrl: resolveAudio('en', 'agent'),
        posterImageUrl: agentPresenterPoster,
        videoUrl: getOptionalDemoMediaUrl('agent-sync-office-en.mp4'),
      },
      es: {
        script:
          'Para ejecutivos remotos y fundadores globales, esta oficina frente al mar suele ser el espacio decisivo: aislamiento acústico STC-58, fibra redundante 10G con respaldo Starlink, biblioteca en nogal con iluminación CRI-97 para videollamadas, barra de espresso y balcón privado sobre el océano.',
        audioUrl: resolveAudio('es', 'agent'),
        posterImageUrl: agentPresenterPoster,
        videoUrl: getOptionalDemoMediaUrl('agent-sync-office-es.mp4'),
      },
      ja: {
        script:
          'リモートワークを重視するエグゼクティブにとって、この海辺の専用書斎は決定打となる空間です。STC-58防音、10G光回線＋Starlink冗長化、CRI97会議照明を備えたウォールナット書棚、エスプレッソバー、専用バルコニーまで揃っています。',
        audioUrl: resolveAudio('ja', 'agent'),
        posterImageUrl: agentPresenterPoster,
        videoUrl: getOptionalDemoMediaUrl('agent-sync-office-ja.mp4'),
      },
      th: {
        script: DEMO_EXTRA_ROOM_THAI_NARRATION.office.agentSync,
        audioUrl: resolveAudio('th', 'agent'),
        posterImageUrl: agentPresenterPoster,
        videoUrl: getOptionalDemoMediaUrl('agent-sync-office-th.mp4'),
      },
    },
    highlights: DEMO_ROOM_HIGHLIGHTS.office,
    perspectives: {
      N: {
        direction: 'N',
        label: 'North — Oceanfront Executive Desk & Dual-Display Workstation',
        originalImageUrl: officeN,
        transitionToNextVideoUrl: null,
        variants: [
          {
            id: 'var-office-n-coastal',
            style: 'modern_coastal',
            lighting: 'golden_hour',
            lifestyle: 'quiet_morning',
            event: 'none',
            addition: 'none',
            imageUrl: officeN,
            motionVideoUrl:
              getOptionalDemoMediaUrl('clip-office-overview-01-n.mp4') || clipPrimarySuite,
            isVirtuallyModified: true,
            promptSummary: 'Oceanfront Remote Executive Office with 9-ft oak desk & panoramic Pacific workstation',
            generatedAt: nowIso,
            creditsUsed: 30,
          },
          {
            id: 'var-office-n-japandi',
            style: 'japandi_zen',
            lighting: 'daylight',
            lifestyle: 'quiet_morning',
            event: 'none',
            addition: 'none',
            imageUrl: officeN,
            motionVideoUrl:
              getOptionalDemoMediaUrl('clip-office-overview-05-n.mp4') ||
              getOptionalDemoMediaUrl('clip-office-overview-01-n.mp4') ||
              clipPrimarySuite,
            isVirtuallyModified: true,
            promptSummary: 'Minimalist Japandi Zen Executive Study with acoustic ash slats & ocean light',
            generatedAt: nowIso,
            creditsUsed: 30,
          },
          {
            id: 'var-office-n-adu-studio',
            style: 'modern_coastal',
            lighting: 'golden_hour',
            lifestyle: 'architectural',
            event: 'none',
            addition: 'adu_casita',
            imageUrl: additionAduCasita,
            motionVideoUrl: clipTerraceAdu,
            isVirtuallyModified: true,
            promptSummary: 'Detached Glass-Walled Executive Studio Casita / ADU expansion option',
            generatedAt: nowIso,
            creditsUsed: 30,
          },
        ],
      },
      E: {
        direction: 'E',
        label: 'East — Custom Fluted Walnut Library & Broadcast Call Backdrop',
        originalImageUrl: officeE,
        transitionToNextVideoUrl: null,
        narrationByLanguage: buildPerspNarration('E'),
        variants: [
          {
            id: 'var-office-e-library',
            style: 'modern_coastal',
            lighting: 'daylight',
            lifestyle: 'architectural',
            event: 'none',
            addition: 'none',
            imageUrl: officeE,
            motionVideoUrl: getOptionalDemoMediaUrl('clip-office-overview-02-e.mp4') || undefined,
            isVirtuallyModified: true,
            promptSummary: 'Floor-to-ceiling fluted walnut library & broadcast 97-CRI video-call lighting wall',
            generatedAt: nowIso,
            creditsUsed: 30,
          },
        ],
      },
      S: {
        direction: 'S',
        label: 'South — STC-58 Acoustic Glass Entry & Quartzite Espresso Bar',
        originalImageUrl: officeS,
        transitionToNextVideoUrl: null,
        narrationByLanguage: buildPerspNarration('S'),
        variants: [
          {
            id: 'var-office-s-bar',
            style: 'modern_coastal',
            lighting: 'daylight',
            lifestyle: 'architectural',
            event: 'none',
            addition: 'none',
            imageUrl: officeS,
            motionVideoUrl: getOptionalDemoMediaUrl('clip-office-overview-03-s.mp4') || undefined,
            isVirtuallyModified: true,
            promptSummary: 'STC-58 acoustic double-laminated pocket entry & plumbed quartzite espresso bar',
            generatedAt: nowIso,
            creditsUsed: 30,
          },
        ],
      },
      W: {
        direction: 'W',
        label: 'West — Private Blufftop Thinking Balcony & Sunset Deck',
        originalImageUrl: officeW,
        transitionToNextVideoUrl: null,
        narrationByLanguage: buildPerspNarration('W'),
        variants: [
          {
            id: 'var-office-w-deck',
            style: 'modern_coastal',
            lighting: 'golden_hour',
            lifestyle: 'quiet_morning',
            event: 'none',
            addition: 'none',
            imageUrl: officeW,
            motionVideoUrl:
              getOptionalDemoMediaUrl('clip-office-overview-04-w.mp4') || clipAerialApproach,
            isVirtuallyModified: true,
            promptSummary: 'Private cliffside executive thinking deck overlooking Malibu coastline',
            generatedAt: nowIso,
            creditsUsed: 30,
          },
        ],
      },
    },
  }
}
