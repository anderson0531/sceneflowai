import { getDemoMediaUrl, getOptionalDemoMediaUrl } from './demoMediaUrls'
import {
  DEMO_EXTRA_PERSPECTIVE_NARRATION,
  DEMO_EXTRA_ROOM_THAI_NARRATION,
  findDemoHighlightById,
  type ExtendedDemoRoomKey,
} from './demoDeepContent'
import { getPlayerStrings } from './playerI18n'
import type {
  CompassDirection,
  CorePropertyLanguageCode,
  PropertyAdditionId,
  PropertyEventId,
  PropertyGuideMode,
  PropertyLanguageCode,
  PropertyLightingId,
  PropertyRoom,
  PropertyRoomLocalizedTrack,
  PropertyStyleId,
} from './types'

export type DemoRoomKey = ExtendedDemoRoomKey
export type BuyerLifestyleProfile = 'explorer' | 'entertainer' | 'family' | 'executive' | 'investor'

export const DEMO_ROOM_ID_TO_KEY: Record<string, DemoRoomKey> = {
  'room-aerial-demo': 'aerial',
  'room-great-room-demo': 'great-room',
  'room-kitchen-demo': 'kitchen',
  'room-primary-suite-demo': 'primary-suite',
  'room-office-demo': 'office',
  'room-terrace-demo': 'terrace',
  'room-features-demo': 'features',
  'room-neighborhood-demo': 'neighborhood',
  'room-schools-demo': 'schools',
}

export const DEMO_ROOM_KEY_TO_ID: Record<DemoRoomKey, string> = {
  aerial: 'room-aerial-demo',
  'great-room': 'room-great-room-demo',
  kitchen: 'room-kitchen-demo',
  'primary-suite': 'room-primary-suite-demo',
  office: 'room-office-demo',
  terrace: 'room-terrace-demo',
  features: 'room-features-demo',
  neighborhood: 'room-neighborhood-demo',
  schools: 'room-schools-demo',
}

export function buildDemoAudioApiUrl(args: {
  roomKey: DemoRoomKey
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

/**
 * Thai (TH) detailed 30s-60s studio room narration & advisor sync scripts for all 9 demo spaces.
 */
export const DEMO_ROOM_THAI_NARRATION: Record<
  DemoRoomKey,
  { narration: string; agentSync: string }
> = {
  aerial: {
    narration:
      'ยินดีต้อนรับสู่ เซเว่นโฟร์ทู โอเชียนฟรอนต์ เทอร์เรซ คฤหาสน์หรูริมทะเลขนาด 580 ตารางเมตร บนที่ดินส่วนตัวขนาด 0.68 เอเคอร์เหนือหน้าผาแปซิฟิกในมาลิบู ขณะที่มุมกล้องแพนชมรอบตัวบ้าน เริ่มจากทิศเหนือจะเห็นแนวหน้าผาริมทะเลและสระว่ายน้ำอินฟินิตี้ไร้ขอบพร้อมทางเดินส่วนตัวลงชายหาดเพียงสี่นาที แพนสู่ทิศตะวันออกเผยลานรับรองส่วนตัวพร้อมประตูรั้วไม้ซีดาร์สองชั้น โรงจอดรถสามคันและจุดชาร์จรถยนต์ไฟฟ้าคู่ ทิศใต้แสดงแกนพื้นที่เปิดโล่งเชื่อมตั้งแต่โถงทางเข้าสู่โถงรับแขกใหญ่ และทิศตะวันตกหันรับแนวพระอาทิตย์ตกเหนือมหาสมุทรตลอดทั้งปี เชิญสำรวจทุกห้องและฟีเจอร์เด่นได้ตามจังหวะของคุณค่ะ',
    agentSync:
      'สวัสดีค่ะ ดิฉัน เอเลนา แวนซ์ ยินดีต้อนรับสู่ทัวร์ชมคฤหาสน์ เซเว่นโฟร์ทู โอเชียนฟรอนต์ เทอร์เรซ แบบอินเทอร์แอคทีฟครบทุกมิติ คฤหาสน์หลังนี้ครอบคลุมพื้นที่ใช้สอย 580 ตารางเมตร บนที่ดินส่วนตัวริมหน้าผา 0.68 เอเคอร์ คุณสามารถชมภาพแพนรอบบ้านทั้งเก้าพื้นที่ เปรียบเทียบภาพถ่ายจริงกับแนวคิดรีโนเวทด้วย AI สำรวจห้องทำงานผู้บริหาร ระบบสมาร์ทโฮม ทำเลชายหาด และโรงเรียนชั้นนำได้ตามจังหวะของคุณเองเลยค่ะ',
  },
  'great-room': {
    narration:
      'ยินดีต้อนรับสู่โถงรับแขกวิวมหาสมุทร หัวใจหลักของคฤหาสน์หลังนี้ เริ่มจากทิศเหนือ ประตูกระจกบานเลื่อนฟลีตวูดระบบไฟฟ้าสูงกว่าสี่เมตรสามารถเลื่อนเก็บซ่อนเข้าผนังได้ทั้งหมด เปิดพื้นที่รับแขกเชื่อมต่อระเบียงสระอินฟินิตี้และเส้นขอบฟ้ามหาสมุทรแบบไร้รอยต่อ แพนสู่ทิศตะวันออกพบเตาผิงหินไลม์สโตนฝรั่งเศสสูงจรดเพดานพร้อมชั้นบิวท์อินไม้โอ๊คขาวสั่งทำ และพื้นที่เตรียมระบบรองรับการต่อเติมห้องไวน์กระจก ทิศใต้เผยบันไดลอยตัวไม้โอ๊คขาวดีไซน์ประติมากรรมและโถงเพดานสูง และทิศตะวันตกเปิดสายตาตรงผ่านโซนอาหารไปยังเคาน์เตอร์ครัวเชฟ รองรับการรับรองแขกกว่าสามสิบห้าท่านได้อย่างสง่างามค่ะ',
    agentSync:
      'เมื่อยืนอยู่กลางโถงรับแขกใหญ่แห่งนี้ จะสัมผัสได้ถึงความโปร่งโล่งของเพดานไม้ซีดาร์และประตูกระจกสูงสี่เมตรที่ละลายเส้นแบ่งระหว่างในบ้านกับมหาสมุทร ด้านหนึ่งคือเตาผิงหินไลม์สโตนฝรั่งเศสที่รองรับการต่อเติมผนังห้องไวน์กระจก อีกด้านเชื่อมตรงสู่บันไดลอยตัวและห้องอาหารเปิดโล่ง ลองเลื่อนแถบเปรียบเทียบภาพห้องต้นฉบับ หรือเปิดชมบรรยากาศงานเลี้ยงค็อกเทลยามเย็นและหัวข้อเจาะลึกด้านล่างได้เลยนะคะ',
  },
  kitchen: {
    narration:
      'ก้าวเข้าสู่ครัวเชฟรีโมเดล พื้นที่ที่สร้างมูลค่าเพิ่มและแรงดึงดูดใจให้ผู้ซื้อได้อย่างชัดเจนที่สุด เริ่มจากทิศเหนือ จุดศูนย์กลางคือเคาน์เตอร์ไอส์แลนด์หินควอตไซต์ทัชมาฮาลลายน้ำตกยาวเกือบสี่เมตร ปูด้วยแผ่นหินคัดลายคู่และตู้ไม้โอ๊คขาวตัดเสี้ยนพร้อมฮาร์ดแวร์ทองเหลือง ด้านหลังซ่อนครัวเตรียมอาหารสกัลเลอรีพร้อมตู้เย็นซับซีโร่ เตาแก๊สวูล์ฟ และเครื่องล้างจานมิเลอสองเครื่อง แพนสู่ทิศตะวันออกเชื่อมต่อโต๊ะอาหารเปิดโล่ง ทิศใต้มองตรงสู่เตาผิงหินไลม์สโตน และทิศตะวันตกเปิดประตูตรงสู่ระเบียงทะเลสำหรับการจัดเสิร์ฟอาหารกลางแจ้ง ลองใช้แถบเปรียบเทียบเพื่อดูความแตกต่างจากชุดครัวเดิมโดยไม่ต้องทุบผนังโครงสร้างแม้แต่จุดเดียวค่ะ',
    agentSync:
      'สำหรับทั้งผู้ซื้ออยู่อาศัยและนักลงทุน ครัวคือพื้นที่ที่ยกระดับมูลค่าประเมินได้สูงที่สุดค่ะ แนวคิดครัวเชฟรีโมเดลนี้เปลี่ยนจากชุดครัวเดิมสู่เคาน์เตอร์หินควอตไซต์ทัชมาฮาลลายน้ำตก ไม้โอ๊คขาวสั่งทำ และเครื่องใช้ไฟฟ้าระดับเชฟซับซีโร่กับวูล์ฟ พร้อมห้องเตรียมอาหารด้านหลัง โดยยังคงตำแหน่งผนังโครงสร้างและหน้าต่างเดิมครบทุกจุด ลองลากแถบเปรียบเทียบเพื่อชมก่อนและหลังรีโนเวทได้เลยค่ะ',
  },
  'primary-suite': {
    narration:
      'ตื่นรับแสงเช้าสีทองเหนือมหาสมุทรแปซิฟิกในห้องนอนใหญ่มาสเตอร์สวีท ซึ่งออกแบบแยกโซนอย่างเงียบสงบจากพื้นที่รับรองแขก เริ่มจากทิศเหนือ ประตูกระจกบานเลื่อนเข้ามุมเปิดกว้างสู่ระเบียงยื่นส่วนตัวเหนือหน้าผา ผสานพื้นไม้โอ๊คแผ่นกว้างและคานไม้ซีดาร์อบอุ่น แพนสู่ทิศตะวันออกพบมุมเตาผิงหินไลม์สโตนส่วนตัวและเก้าอี้อ่านหนังสือสำหรับพักผ่อนยามค่ำ ทิศใต้นำสู่โถงแกลเลอรีส่วนตัว ห้องแต่งตัววอล์กอินคลอเซ็ตบิวท์อินคู่ และห้องน้ำสปาปูหินทราเวอร์ทีนพร้อมอ่างแช่ตัวชมวิวและพื้นทำความร้อน และทิศตะวันตกเปิดรับแนวชายฝั่งมาลิบูและสายลมทะเลอย่างเป็นส่วนตัวค่ะ',
    agentSync:
      'ห้องนอนใหญ่มาสเตอร์สวีทออกแบบให้เป็นรีสอร์ตส่วนตัวที่ตัดขาดความวุ่นวายจากโซนรับรองแขกอย่างสิ้นเชิงค่ะ ตั้งแต่ระเบียงส่วนตัวรับแสงเช้าริมหน้าผา เตาผิงหินไลม์สโตนภายในห้อง ไปจนถึงห้องแต่งตัววอล์กอินคู่และห้องน้ำสปาหินธรรมชาติพื้นทำความร้อน เป็นพื้นที่พักผ่อนที่ให้ความสงบและความหรูหราครบสมบูรณ์ในทุกวันค่ะ',
  },
  terrace: {
    narration:
      'ก้าวสู่ระเบียงสระว่ายน้ำอินฟินิตี้ริมมหาสมุทรบนพื้นที่ดินริมหน้าผาที่หาได้ยากในมาลิบู เริ่มจากทิศเหนือ สระว่ายน้ำอินฟินิตี้ระบบน้ำเกลือปรับอุณหภูมิยาวสิบหกเมตรพร้อมอ่างสปาในตัวและแสงไฟใต้น้ำยามพลบค่ำ เชื่อมสายตากับผืนน้ำแปซิฟิก แพนสู่ทิศตะวันออกคือพื้นที่ลานเรียบสำหรับต่อเติมเรือนรับรองกระจกแยกส่วนหรือเกสต์คาซิต้าขนาดหกสิบตารางเมตรสำหรับต้อนรับครอบครัวหรือแขกพิเศษ ทิศใต้มองกลับเข้าสู่ครัวเชฟและบาร์เสิร์ฟอาหารอย่างไร้รอยต่อ และทิศตะวันตกคือมุมผิงไฟไม้ซีดาร์ฝังพื้นใต้ซุ้มหลังคาระแนงไฟฟ้าและครัวเอาท์ดอร์พร้อมเตาปิ้งย่างเกรดมารีนค่ะ',
    agentSync:
      'พื้นที่ดินริมทะเลขนาดกว่าสองในสามเอเคอร์แห่งนี้มอบศักยภาพการใช้ชีวิตและการต่อเติมระยะยาวอย่างหาได้ยากค่ะ นอกจากสระอินฟินิตี้ไร้ขอบยาวสิบหกเมตร มุมผิงไฟไม้ซีดาร์ และครัวเอาท์ดอร์แล้ว ลานเรียบด้านตะวันออกยังรองรับเรือนรับรองกระจกแยกส่วนสำหรับครอบครัวหลายเจเนอเรชันหรือเพิ่มมูลค่าทรัพย์สิน ลองเลือกโหมดส่วนต่อเติมด้านล่างเพื่อชมภาพจำลองได้เลยนะคะ',
  },
  ...DEMO_EXTRA_ROOM_THAI_NARRATION,
}

/**
 * Dedicated view-specific narration for every non-anchor cardinal wall (E / S / W)
 * across all 5 demo rooms in EN, ES, JA, and TH so rotating the compass NEVER goes silent.
 */
export const DEMO_PERSPECTIVE_NARRATION: Record<
  DemoRoomKey,
  Record<Exclude<CompassDirection, 'N'>, Partial<Record<PropertyLanguageCode, string>> & { en: string }>
> = {
  aerial: {
    E: {
      en: 'Facing East toward the private arrival court and architectural street facade. Gated motor court privacy, coastal olive landscaping, and clean horizontal rooflines establish an understated Malibu arrival.',
      es: 'Mirando al Este hacia el patio privado de llegada y la fachada arquitectónica. El acceso con portón, los olivos costeros y las líneas horizontales ofrecen una llegada serena y exclusiva.',
      ja: '東側はプライベートな車寄せと建築美が際立つファサードです。門扉付きの静かなアプローチ、オリーブの植栽、水平ラインが美しいマリブ邸宅の品格を演出します。',
      th: 'มุมทิศตะวันออกแสดงหน้าบ้านและลานจอดรับรองส่วนตัวพร้อมประตูรั้วมิดชิด สวนต้นมะกอกสไตล์ชายฝั่งและเส้นสายสถาปัตยกรรมที่เรียบหรู ให้ความรู้สึกเป็นส่วนตัวตั้งแต่วินาทีแรกที่เดินทางมาถึง',
    },
    S: {
      en: 'Gliding South directly from the coastal bluff into the oceanfront Great Room, revealing the uninterrupted indoor-outdoor axis connecting arrival, living, and horizon.',
      es: 'Avanzando hacia el Sur desde el acantilado directamente hacia el Gran Salón, revelando el eje continuo que conecta la llegada, el interior y el horizonte marino.',
      ja: '南側へ進むと、海岸の崖上からオーシャンフロント・グレートルームへと一直線に繋がる開放的な導線と視界の抜けをご覧いただけます。',
      th: 'มุมทิศใต้เชื่อมต่อจากแนวหน้าผาเข้าสู่โถงรับแขกใหญ่แบบไร้รอยต่อ เผยให้เห็นแกนพื้นที่ที่เปิดโล่งเชื่อมตั้งแต่โถงทางเข้า ห้องนั่งเล่น ไปจนถึงเส้นขอบฟ้ามหาสมุทร',
    },
    W: {
      en: 'Looking West over the Pacific sunset horizon and illuminated twilight deck. Direct western exposure captures year-round California sunsets across the infinity edge.',
      es: 'Orientación Oeste sobre el horizonte del Pacífico y la terraza iluminada al atardecer. Su exposición occidental regala puestas de sol espectaculares todo el año sobre la piscina infinita.',
      ja: '西側は太平洋に沈む夕日とライトアップされたトワイライトデッキを望む特等席です。一年を通して美しいカリフォルニアのサンセットを堪能できます。',
      th: 'มุมทิศตะวันตกหันรับวิวพระอาทิตย์ตกเหนือมหาสมุทรแปซิฟิกและระเบียงยามค่ำคืนที่ประดับไฟอย่างอบอุ่น เพลิดเพลินกับแสงอาทิตย์อัสดงริมขอบสระอินฟินิตี้ได้ตลอดทั้งปี',
    },
  },
  'great-room': {
    E: {
      en: 'Facing East toward the floor-to-ceiling honed limestone fireplace and bespoke white oak built-ins. This warm focal wall anchors evening conversation and can also accommodate a custom glass wine cellar.',
      es: 'Mirando al Este hacia la chimenea de piedra caliza pulida de piso a techo y las estanterías de roble blanco a medida. Este muro cálido protagoniza las veladas y permite integrar una cava acristalada.',
      ja: '東側の壁面は、床から天井まで伸びるライムストーン暖炉と特注ホワイトオークの造作シェルフが主役です。温もりある団らんの空間であり、ガラス張りワインセラーの増設にも最適です。',
      th: 'ทิศตะวันออกโดดเด่นด้วยเตาผิงหินไลม์สโตนสูงจรดเพดานและชั้นบิวท์อินไม้โอ๊คขาวสั่งทำ เป็นจุดรวมสายตาที่อบอุ่นสำหรับการสนทนายามค่ำ และยังรองรับการต่อเติมห้องไวน์กระจกได้อย่างลงตัว',
    },
    S: {
      en: 'Looking South toward the sculptural floating white oak staircase and double-height gallery foyer. Clean sightlines welcome guests directly from the front entry into the ocean panorama.',
      es: 'Mirando al Sur hacia la escalera flotante escultórica de roble blanco y el vestíbulo de doble altura. Las líneas visuales abiertas guían a los invitados desde la entrada hacia el mar.',
      ja: '南側には彫刻のように美しいホワイトオークのフローティング階段と吹き抜けホワイエが広がります。玄関から海へと視線が抜ける計算された設計です。',
      th: 'ทิศใต้เผยให้เห็นบันไดลอยตัวไม้โอ๊คขาวดีไซน์ประติมากรรมและโถงต้อนรับเพดานสูง วางผังเส้นสายตาอย่างพิถีพิถันเพื่อนำสายตาแขกจากประตูหน้าตรงสู่วิวมหาสมุทร',
    },
    W: {
      en: 'Facing West across the open dining pavilion into the Chef Kitchen island. Uninterrupted circulation makes hosting thirty-five guests or quiet family dinners equally effortless.',
      es: 'Mirando al Oeste a través del comedor abierto hacia la isla de la cocina de chef. La circulación fluida facilita tanto recepciones de 35 invitados como cenas familiares cotidianas.',
      ja: '西側はオープンダイニングからシェフズキッチンのアイランドへと続く開放的な視界です。35名規模のパーティーから日常の家族の食卓までスムーズに対応します。',
      th: 'ทิศตะวันตกเปิดมุมมองผ่านโซนรับประทานอาหารโปร่งโล่งเชื่อมตรงไปยังเคาน์เตอร์ไอส์แลนด์ในครัวเชฟ ทำให้การรับรองแขกกว่า 35 ท่านหรือมื้ออาหารครอบครัวเป็นไปอย่างราบรื่น',
    },
  },
  kitchen: {
    E: {
      en: 'Looking East from the quartzite island across the open dining table into the living area. Hosts remain part of every conversation while keeping prep sightlines clean and bright.',
      es: 'Mirando al Este desde la isla de cuarcita hacia el comedor abierto y el salón. Quien cocina permanece integrado en cada conversación con luz natural y vistas despejadas.',
      ja: '東側はクォーツァイトのアイランドからダイニング・リビングへ広がる開放的な導線です。料理をしながら家族やゲストと自然に会話を楽しめるレイアウトです。',
      th: 'ทิศตะวันออกจากไอส์แลนด์หินควอตไซต์มองเชื่อมไปยังโต๊ะอาหารและห้องนั่งเล่น ช่วยให้เจ้าของบ้านหรือเชฟสามารถพูดคุยกับครอบครัวและแขกได้ตลอดเวลาในบรรยากาศโปร่งสว่าง',
    },
    S: {
      en: 'Facing South toward the limestone hearth and Great Room lounge. Natural white oak flooring carries continuously across both rooms for cohesive architectural flow.',
      es: 'Mirando al Sur hacia la chimenea de piedra caliza y el salón principal. El piso continuo de roble blanco unifica ambos ambientes con armonía arquitectónica.',
      ja: '南側はライムストーン暖炉とグレートルームのラウンジを望む視点です。ホワイトオークのフローリングが途切れなく続き、空間全体に統一感をもたらします。',
      th: 'ทิศใต้มองตรงสู่เตาผิงหินไลม์สโตนและโซนนั่งเล่น พื้นไม้โอ๊คขาวแผ่นกว้างปูต่อเนื่องไร้รอยต่อระหว่างห้องครัวและห้องรับแขก สร้างความกลมกลืนทางสถาปัตยกรรม',
    },
    W: {
      en: 'Facing West directly toward the retractable oceanfront sliders and pool terrace—ideal for effortless indoor-outdoor catering and sunset aperitifs.',
      es: 'Mirando al Oeste hacia las puertas corredizas de cristal y la terraza de la piscina, ideal para servir cócteles al atardecer y disfrutar la vida exterior.',
      ja: '西側はオーシャンフロントの大型ガラス扉とプールテラスへ直結しています。屋外でのケータリングや夕暮れのアペリティフに最適な動線です。',
      th: 'ทิศตะวันตกเชื่อมต่อตรงสู่ประตูกระจกบานเลื่อนริมทะเลและระเบียงสระว่ายน้ำ เหมาะอย่างยิ่งสำหรับการจัดเสิร์ฟอาหารและเครื่องดื่มยามพระอาทิตย์ตกทั้งภายในและภายนอกบ้าน',
    },
  },
  'primary-suite': {
    E: {
      en: 'Facing East inside the Primary Suite toward the private limestone fireplace and quiet reading lounge—a serene morning sanctuary separated acoustically from the main entertaining wing.',
      es: 'Mirando al Este en la Suite Principal hacia la chimenea privada de piedra caliza y el rincón de lectura, un refugio tranquilo con aislamiento acústico del área social.',
      ja: 'プライマリースイート東側には、プライベート暖炉と静かな読書ラウンジを配置。リビング棟から音環境を切り離した穏やかな隠れ家空間です。',
      th: 'ทิศตะวันออกภายในห้องนอนใหญ่จัดวางเตาผิงหินไลม์สโตนส่วนตัวและมุมเก้าอี้อ่านหนังสืออันเงียบสงบ แยกสัดส่วนและลดเสียงรบกวนจากโซนรับรองแขกอย่างสมบูรณ์แบบ',
    },
    S: {
      en: 'Looking South toward the private gallery hallway, bespoke walk-in dressing closets, and spa bath wing—combining boutique hotel organization with oceanfront calm.',
      es: 'Mirando al Sur hacia la galería privada, el vestidor a medida y el baño tipo spa, combinando la elegancia de un hotel boutique con la serenidad costera.',
      ja: '南側はプライベートギャラリー廊下から特注ウォークインクローゼット、スパバスルームへと続く導線です。ラグジュアリーホテルのような機能美を備えます。',
      th: 'ทิศใต้นำสู่โถงแกลเลอรีส่วนตัว ห้องแต่งตัววอล์กอินคลอเซ็ตบิวท์อิน และห้องน้ำสไตล์สปา มอบความเป็นระเบียบหรูหราเทียบเท่าบูทีคโฮเทลระดับโลก',
    },
    W: {
      en: 'Facing West along the elevated Malibu coastline and private bluff overlook. Enjoy unobstructed coastal breezes and golden afternoon light directly from the primary wing.',
      es: 'Mirando al Oeste a lo largo del acantilado elevado de Malibú. Disfrute de la brisa marina y la luz dorada de la tarde desde la privacidad de su suite.',
      ja: '西側はマリブの海岸線と崖上の絶景を一望する方角です。潮風と午後の柔らかな黄金色の光に包まれる贅沢なひとときをお過ごしいただけます。',
      th: 'ทิศตะวันตกเปิดรับวิวแนวชายฝั่งมาลิบูและหน้าผาส่วนตัวจากมุมสูง สัมผัสสายลมทะเลและแสงแดดสีทองยามบ่ายได้จากพื้นที่ส่วนตัวของห้องนอนใหญ่',
    },
  },
  terrace: {
    E: {
      en: 'Facing East toward the level poolside pad ideal for a detached glass-walled Guest Casita or ADU studio—expanding livable area for visiting family, private office use, or dual-key value.',
      es: 'Mirando al Este hacia la plataforma nivelada junto a la piscina, ideal para una Casita de Invitados acristalada o estudio privado, ampliando el valor y versatilidad del terreno.',
      ja: '東側はプールサイドの平坦な拡張エリアです。独立型ガラス張りゲストカシータ（ADU）や専用スタジオの増設に適しており、資産価値と活用幅を大きく広げます。',
      th: 'ทิศตะวันออกคือพื้นที่ลานเรียบริมสระที่เหมาะสำหรับการต่อเติมเรือนรับรองกระจกแยกส่วนหรือสตูดิโอส่วนตัว ช่วยเพิ่มพื้นที่ใช้สอยสำหรับครอบครัว แขกพิเศษ และเพิ่มมูลค่าการลงทุน',
    },
    S: {
      en: 'Looking South straight back into the Chef Kitchen and indoor serving island—showing how seamlessly pool deck entertaining links to the heart of the home.',
      es: 'Mirando al Sur de regreso hacia la cocina de chef y la barra de servicio, mostrando la conexión directa entre la terraza de la piscina y el corazón del hogar.',
      ja: '南側はテラスからシェフズキッチンとサービングバーへ直結する視点です。屋外プールデッキと室内の中心がシームレスに繋がる快適さを実感できます。',
      th: 'ทิศใต้มองกลับเข้าสู่ครัวเชฟและบาร์เสิร์ฟอาหาร แสดงให้เห็นความสะดวกสบายในการเชื่อมต่อพื้นที่ปาร์ตี้ริมสระว่ายน้ำเข้ากับหัวใจหลักของตัวบ้าน',
    },
    W: {
      en: 'Facing West across the sunken cedar firepit and sunset coastal lounge. Blue-hour illumination and panoramic ocean views turn every evening into a private resort gathering.',
      es: 'Mirando al Oeste sobre el fogón hundido de cedro y el lounge costero. La iluminación crepuscular y las vistas al océano convierten cada noche en una experiencia de resort privado.',
      ja: '西側はシダー材のファイヤーピットを囲むサンセットラウンジです。ブルーアワーの照明と太平洋の広がりが、毎晩をプライベートリゾートへと変えます。',
      th: 'ทิศตะวันตกครอบคลุมมุมผิงไฟไม้ซีดาร์แบบฝังพื้นและเลานจ์ชมพระอาทิตย์ตก แสงไฟยามพลบค่ำผสานวิวมหาสมุทรเปลี่ยนทุกค่ำคืนให้กลายเป็นรีสอร์ตส่วนตัวของคุณ',
    },
  },
  ...DEMO_EXTRA_PERSPECTIVE_NARRATION,
}

/**
 * Localized narration for Visual Experience Modes (Original, Redesign Styles, Live Events, Additions)
 * across EN, ES, JA, and TH so switching ANY mode delivers immediate consultative commentary.
 */
export const EXPERIENCE_MODE_NARRATION: {
  original: Partial<Record<PropertyLanguageCode, string>> & { en: string }
  styles: Record<PropertyStyleId, Partial<Record<PropertyLanguageCode, string>> & { en: string }>
  events: Record<
    Exclude<PropertyEventId, 'none'>,
    Partial<Record<PropertyLanguageCode, string>> & { en: string }
  >
  additions: Record<
    Exclude<PropertyAdditionId, 'none'>,
    Partial<Record<PropertyLanguageCode, string>> & { en: string }
  >
} = {
  original: {
    en: 'You are now inspecting the verified, unaltered original listing photography. Evaluate the true structural bones, natural window light, and existing finishes—then toggle Compare anytime to slide between the original photo and AI concepts.',
    es: 'Está inspeccionando la fotografía original verificada y sin editar de la propiedad. Evalúe la estructura real, la luz natural y los acabados existentes, o abra Comparar para deslizar entre el estado actual y las propuestas de IA.',
    ja: '加工を行っていない実写オリジナル写真をご覧いただいています。実際の構造、採光、既存仕上げをそのまま確認し、いつでも比較スライダーでAIデザイン案と見比べることができます。',
    th: 'ขณะนี้คุณกำลังชมภาพถ่ายจริงต้นฉบับของบ้านโดยไม่ผ่านการตกแต่ง สามารถตรวจสอบโครงสร้างจริง แสงธรรมชาติ และวัสดุเดิมได้อย่างชัดเจน และกดเปรียบเทียบกับแนวคิด AI ได้ตลอดเวลา',
  },
  styles: {
    as_is: {
      en: 'Inspecting the unaltered original listing photography with preserved room geometry and authentic existing finishes.',
      es: 'Inspeccionando la fotografía original sin alterar, conservando la geometría real y los acabados actuales.',
      ja: '既存の仕上げと間取りをそのまま記録したオリジナル実写写真を表示しています。',
      th: 'แสดงภาพถ่ายจริงต้นฉบับของบ้านตามสภาพปัจจุบัน โดยคงสัดส่วนและวัสดุจริงทุกประการ',
    },
    vacant_declutter: {
      en: 'Virtual Declutter view: movable furniture and clutter are cleared digitally so you can evaluate the true room volume, natural light, and existing flooring with zero structural changes.',
      es: 'Vista Despeje Virtual: se retira el mobiliario móvil para apreciar el volumen real, la luz natural y los pisos existentes sin alterar la estructura.',
      ja: 'バーチャル空室ビュー：家具や生活雑貨のみを取り除き、構造を一切変えずに本来の広さ・採光・床材をご確認いただけます。',
      th: 'มุมมองห้องเปล่าเสมือนจริง: นำเฟอร์นิเจอร์และของใช้ส่วนบุคคลออกชั่วคราวเพื่อให้เห็นขนาดห้องจริง แสงธรรมชาติ และพื้นเดิมโดยไม่แก้ไขโครงสร้าง',
    },
    modern_coastal: {
      en: 'Modern Coastal vision: wide-plank white oak flooring, warm alabaster plaster walls, brushed brass hardware, and airy organic linen furnishings tailored to California oceanfront light.',
      es: 'Concepto Costero Moderno: pisos de roble blanco de tabla ancha, muros en alabastro cálido, herrajes en latón cepillado y linos orgánicos pensados para la luz frente al mar.',
      ja: 'モダンコースタル提案：幅広ホワイトオーク床、柔らかなアラバスター壁、ブラッシュドブラス金具、海辺の自然光に映えるリネン家具で開放感を際立たせます。',
      th: 'แนวคิดโมเดิร์นโคสทัล: พื้นไม้โอ๊คขาวแผ่นกว้าง ผนังฉาบโทนอุ่น มือจับทองเหลืองปัดด้าน และเฟอร์นิเจอร์ผ้าลินินธรรมชาติที่รับกับแสงริมทะเลได้อย่างลงตัว',
    },
    warm_transitional: {
      en: 'Warm Transitional vision: tailored walnut millwork, limewash textures, honed limestone accents, and sculptural bronze pendants delivering timeless architectural warmth.',
      es: 'Concepto Transicional Cálido: carpintería en nogal, texturas a la cal, detalles de piedra caliza pulida y luminarias escultóricas en bronce de elegancia atemporal.',
      ja: 'ウォームトランジショナル提案：上質なウォールナット造作、ライムウォッシュ壁、ライムストーンとブロンズ照明が落ち着いた品格を演出します。',
      th: 'แนวคิดวอร์มทรานซิชันนัล: งานไม้จริงวอลนัท ผนังเท็กซ์เจอร์ปูนฉาบไลม์วอช หินไลม์สโตน และโคมไฟบรอนซ์ทรงประติมากรรม มอบความอบอุ่นเหนือกาลเวลา',
    },
    chefs_remodel: {
      en: "Chef's Remodel concept: bookmatched Taj Mahal quartzite waterfall island, custom inset rift-cut white oak cabinetry, panel-ready appliances, and unlacquered brass fixtures—maximizing immediate listing equity without moving structural walls.",
      es: 'Concepto Remodelación de Chef: isla en cascada de cuarcita Taj Mahal, gabinetes a medida en roble blanco, electrodomésticos integrados y detalles en latón sin alterar muros estructurales.',
      ja: 'シェフ仕様リモデル提案：タージマハル・クォーツァイトのウォーターフォールアイランド、特注オーク収納、ビルトイン家電により、構造壁を動かさず高い資産価値を引き出します。',
      th: 'แนวคิดครัวเชฟรีโมเดล: เคาน์เตอร์ไอส์แลนด์หินควอตไซต์ทัชมาฮาลลายน้ำตก ตู้บิวท์อินไม้โอ๊คขาว เครื่องใช้ไฟฟ้าแบบซ่อนหน้าบาน และอุปกรณ์ทองเหลือง ช่วยยกระดับมูลค่าบ้านโดยไม่กระทบผนังโครงสร้าง',
    },
    luxury_contemporary: {
      en: 'Luxury Contemporary vision: large-format matte travertine stone, crisp black architectural framing, recessed linear lighting, and gallery-grade proportions.',
      es: 'Concepto Contemporáneo de Lujo: piedra travertino mate de gran formato, perfiles arquitectónicos negros, iluminación lineal empotrada y proporciones de galería.',
      ja: 'ラグジュアリーモダン提案：大判マットトラバーチン石材、シャープな黒枠フレーム、間接ライン照明がギャラリーのような洗練空間を描き出します。',
      th: 'แนวคิดลักชัวรีคอนเทมโพรารี: หินทราเวอร์ทีนผิวด้านแผ่นใหญ่ กรอบสถาปัตยกรรมสีดำคมชัด แสงไฟซ่อนแนวเส้น และสัดส่วนพื้นที่หรูหราดุจแกลเลอรีศิลปะ',
    },
    scandinavian_minimal: {
      en: 'Scandinavian Minimal decor staging: light birch silhouettes, tactile bouclé seating, warm natural textiles, and serene Nordic styling while keeping the room structure completely unchanged.',
      es: 'Estilismo Minimalista Escandinavo: madera clara de abedul, asientos en bouclé, textiles cálidos y calma nórdica manteniendo intacta la arquitectura real.',
      ja: 'スカンジナビア・ミニマル提案：明るいバーチ材とブークレ生地の家具、温かみのある北欧テキスタイルで、既存構造のまま心地よい空間を演出します。',
      th: 'การตกแต่งสไตล์สแกนดิเนเวียนมินิมอล: เฟอร์นิเจอร์ไม้สีอ่อนและผ้าบูเคล โทนสีอบอุ่นโปร่งสบาย โดยคงโครงสร้างเดิมของห้องไว้ครบถ้วน',
    },
    mediterranean_villa: {
      en: 'Mediterranean Villa vision: hand-troweled warm stucco, aged oak ceiling beams, honed travertine textures, and sun-washed coastal estate elegance.',
      es: 'Concepto Villa Mediterránea: estuco artesanal cálido, vigas de roble envejecido, piedra travertino pulida y el encanto clásico de una residencia costera.',
      ja: '地中海ヴィラ提案：手塗りスタッコ壁、エイジング加工のオーク梁、トラバーチンの質感で、陽光あふれるリゾート邸宅の優雅さを表現します。',
      th: 'แนวคิดเมดิเตอร์เรเนียนวิลล่า: ผนังปูนฉาบมือโทนอบอุ่น คานไม้โอ๊คเก่า ผิวสัมผัสหินทราเวอร์ทีน และเสน่ห์คฤหาสน์ตากอากาศริมชายฝั่ง',
    },
    japandi_zen: {
      en: 'Organic Japandi vision: pale slatted ash joinery, low-profile sculptural oak furniture, textured lime plaster, and diffused tranquil light that turns oceanfront living into a calm daily retreat.',
      es: 'Concepto Japandi Orgánico: listones de fresno claro, mobiliario escultórico bajo en roble, yeso natural a la cal y luz suave para un refugio sereno frente al océano.',
      ja: 'オーガニック・ジャパンディ提案：淡いアッシュ材の格子建具、低重心のオーク家具、漆喰壁と柔らかな光が、海辺の暮らしに深い静寂と調和をもたらします。',
      th: 'แนวคิดออร์แกนิกเจแปนดิ: งานไม้แอชระแนงสีอ่อน เฟอร์นิเจอร์ไม้โอ๊คทรงต่ำ ผนังปูนฉาบธรรมชาติ และแสงนุ่มนวล เปลี่ยนบ้านริมทะเลให้เป็นพื้นที่พักผ่อนแสนสงบในทุกวัน',
    },
    old_money_estate: {
      en: 'European Estate vision: herringbone white oak floors, classical wall paneling, Calacatta Viola marble hearth, antique brass accents, and tailored heirloom upholstery.',
      es: 'Concepto Residencia Europea: pisos de roble en espiga, molduras clásicas, chimenea de mármol Calacatta Viola, detalles en latón antiguo y tapicería atemporal.',
      ja: 'ヨーロピアン・エステート提案：ヘリンボーンのホワイトオーク床、クラシカルな壁面モールディング、カラカッタ・ヴィオラ大理石とアンティーク真鍮が格調高い邸宅美を叶えます。',
      th: 'แนวคิดยูโรเปียนเอสเตท: พื้นไม้โอ๊คลายก้างปลา คิ้วบัวผนังคลาสสิก เตาผิงหินอ่อนคาลาคัตตาวิโอลา และวัสดุทองเหลืองแอนทีค สะท้อนความสง่างามเหนือกาลเวลา',
    },
  },
  events: {
    family_gathering: {
      en: 'Sunday Family Gathering vision: experience multi-generational warmth across the open living area, sunlit hearth, and unobstructed sightlines from kitchen to terrace.',
      es: 'Escena Reunión Familiar: imagine domingos en familia disfrutando de la chimenea soleada, el salón abierto y vistas directas desde la cocina hasta la terraza.',
      ja: 'ファミリーの集まり演出：柔らかな陽射しと暖炉を囲み、キッチンからテラスまで視線が通る開放空間で、多世代が心地よく集う日常を体感できます。',
      th: 'บรรยากาศวันรวมญาติครอบครัว: สัมผัสความอบอุ่นของทุกเจเนอเรชันท่ามกลางโถงนั่งเล่นรับแสงธรรมชาติ เชื่อมสายตาโปร่งโล่งตั้งแต่ห้องครัว เตาผิง ไปจนถึงระเบียงริมสระ',
    },
    cocktail_party: {
      en: 'Sunset Cocktail Party vision: picture effortlessly hosting thirty-five or more guests as fourteen-foot glass sliders retract into twilight views, candlelight, and seamless indoor-outdoor flow.',
      es: 'Escena Cóctel al Atardecer: visualice recibir a más de 35 invitados con ventanales retráctiles abiertos al crepúsculo, luz de velas y una transición impecable hacia la piscina.',
      ja: 'サンセット・カクテルパーティー演出：高さ4mのガラス扉を全開にし、35名以上のゲストを夕暮れの海とキャンドルの光で優雅にもてなす空間力を体感できます。',
      th: 'บรรยากาศปาร์ตี้ค็อกเทลยามเย็น: จินตนาการการต้อนรับแขกกว่า 35 ท่านอย่างราบรื่น เมื่อประตูกระจกสูง 4 เมตรเปิดกว้างรับแสงทไวไลท์ แสงเทียน และพื้นที่สังสรรค์ต่อเนื่องริมทะเล',
    },
    private_dinner: {
      en: 'Private Chef Dinner vision: intimate candlelit dining for twelve overlooking the waterfall quartzite kitchen island and Pacific twilight—designed for memorable culinary evenings.',
      es: 'Escena Cena con Chef Privado: una velada íntima a la luz de las velas frente a la isla de cuarcita y el crepúsculo del Pacífico, perfecta para cenas memorables.',
      ja: 'プライベートシェフ・ディナー演出：クォーツァイトのアイランドと夕暮れの海を背景に、キャンドルが揺れる特別な美食の夜をイメージできます。',
      th: 'บรรยากาศดินเนอร์เชฟส่วนตัว: มื้อค่ำสุดเอ็กซ์คลูซีฟท่ามกลางแสงเทียน ข้างเคาน์เตอร์ไอส์แลนด์หินควอตไซต์และวิวค่ำคืนริมมหาสมุทร ออกแบบมาเพื่อคืนพิเศษที่น่าจดจำ',
    },
    holiday_celebration: {
      en: 'Holiday Celebration vision: warm seasonal garlands, glowing fireplace, and celebratory champagne ambiance showcasing how effortlessly this home shines during winter gatherings.',
      es: 'Escena Celebración Festiva: guirnaldas cálidas, chimenea encendida y ambiente festivo que demuestran cómo brilla esta residencia durante las celebraciones de temporada.',
      ja: 'ホリデー・セレブレーション演出：温かなガーランドと揺らめく暖炉の炎、祝杯の華やぎが、年末年始の集いを特別な思い出に彩ります。',
      th: 'บรรยากาศงานฉลองเทศกาล: การตกแต่งอบอุ่น เตาผิงที่ส่องสว่าง และบรรยากาศการเฉลิมฉลอง แสดงให้เห็นว่าบ้านหลังนี้พร้อมต้อนรับเทศกาลสำคัญได้อย่างสง่างาม',
    },
  },
  additions: {
    wine_cellar_bar: {
      en: 'Architectural Addition concept: Floor-to-Ceiling Glass Wine Wall and Brass Wet Bar, illustrative concept range forty to sixty thousand dollars, subject to permitting and contractor bids.',
      es: 'Concepto de Adición Arquitectónica: Cava de Vinos Acristalada de piso a techo y bar en latón, rango ilustrativo de 40 a 60 mil dólares, sujeto a permisos y cotizaciones de contratistas.',
      ja: '増築コンセプト提案：床から天井までのガラス張りワインセラー＆ブラス製ウェットバー。参考概算レンジは4万〜6万ドル（許認可および施工見積りにより変動）です。',
      th: 'แนวคิดส่วนต่อเติมสถาปัตยกรรม ห้องเก็บไวน์ผนังกระจกสูงจรดเพดานพร้อมบาร์ทองเหลือง ช่วงงบประมาณเบื้องต้นประมาณ 1.4 ถึง 2.1 ล้านบาท ทั้งนี้ขึ้นอยู่กับใบอนุญาตและใบเสนอราคาจากผู้รับเหมาจริงค่ะ',
    },
    outdoor_kitchen: {
      en: 'Architectural Addition concept: Custom Cedar Pergola and Built-In Outdoor Chef Kitchen with quartzite bar seating, illustrative concept range fifty-five to eighty-five thousand dollars.',
      es: 'Concepto de Adición Arquitectónica: Pérgola de cedro a medida y cocina exterior de chef con barra de cuarcita, rango ilustrativo de 55 a 85 mil dólares.',
      ja: '増築コンセプト提案：特注シダー材パーゴラとクォーツァイトカウンター付きアウトドアキッチン。参考概算レンジは5.5万〜8.5万ドルです。',
      th: 'แนวคิดส่วนต่อเติมสถาปัตยกรรม ซุ้มไม้ซีดาร์สั่งทำและครัวเชฟเอาท์ดอร์พร้อมบาร์หินควอตไซต์ ช่วงงบประมาณเบื้องต้นประมาณ 1.9 ถึง 2.9 ล้านบาทค่ะ',
    },
    glass_sunroom: {
      en: 'Architectural Addition concept: Steel-and-Glass Sunroom Pavilion with skylights and retractable pocket doors, illustrative concept range eighty to one hundred twenty thousand dollars.',
      es: 'Concepto de Adición Arquitectónica: Pabellón Solárium de acero y cristal con tragaluces y puertas retráctiles, rango ilustrativo de 80 a 120 mil dólares.',
      ja: '増築コンセプト提案：スチール＆ガラスのサンルームパビリオン。天窓と全開放扉を備え、参考概算レンジは8万〜12万ドルです。',
      th: 'แนวคิดส่วนต่อเติมสถาปัตยกรรม เรือนกระจกซันรูมโครงสร้างเหล็กและกระจกพร้อมช่องแสงหลังคา ช่วงงบประมาณเบื้องต้นประมาณ 2.8 ถึง 4.1 ล้านบาทค่ะ',
    },
    infinity_pool: {
      en: 'Architectural Addition concept: Zero-Edge Infinity Pool, integrated spa, and sunken cedar firepit lounge overlooking the Pacific, illustrative concept range one hundred ten to one hundred fifty thousand dollars.',
      es: 'Concepto de Adición Arquitectónica: Piscina Infinita de borde cero, spa integrado y fogón hundido de cedro frente al Pacífico, rango ilustrativo de 110 a 150 mil dólares.',
      ja: '増築コンセプト提案：太平洋を望むゼロエッジ・インフィニティプール、スパ、シダー材のファイヤーピットラウンジ。参考概算レンジは11万〜15万ドルです。',
      th: 'แนวคิดส่วนต่อเติมสถาปัตยกรรม สระว่ายน้ำอินฟินิตี้ไร้ขอบ สปาในตัว และมุมผิงไฟไม้ซีดาร์ริมทะเล ช่วงงบประมาณเบื้องต้นประมาณ 3.8 ถึง 5.2 ล้านบาทค่ะ',
    },
    adu_casita: {
      en: 'Architectural Addition concept: Detached Glass-Wall Guest Casita and ADU Pavilion—ideal for multi-generational guests, a quiet executive studio, or dual-key equity appeal, illustrative concept range one hundred sixty-five to two hundred twenty thousand dollars.',
      es: 'Concepto de Adición Arquitectónica: Casita de Invitados / ADU independiente acristalada, ideal para familia, estudio privado o atractivo de inversión, rango ilustrativo de 165 a 220 mil dólares.',
      ja: '増築コンセプト提案：独立型ガラス張りゲストカシータ（ADU）。二世帯滞在、静かなエグゼクティブ書斎、高い資産価値に最適で、参考概算レンジは16.5万〜22万ドルです。',
      th: 'แนวคิดส่วนต่อเติมสถาปัตยกรรม เรือนรับรองกระจกแยกส่วน เหมาะสำหรับรองรับครอบครัว แขกพิเศษ โฮมออฟฟิศผู้บริหาร หรือเพิ่มมูลค่าการปล่อยเช่า ช่วงงบประมาณเบื้องต้นประมาณ 5.7 ถึง 7.6 ล้านบาทค่ะ',
    },
  },
}

export interface LocalizedBuyerLifestyleMatch {
  id: BuyerLifestyleProfile
  label: string
  decisionCues: string[]
  recommendation: string
  ctaText: string
  script: string
  audioUrl: string
  targetRoomMatch: RegExp
  targetEvent?: PropertyEventId
  targetAddition?: PropertyAdditionId
  targetStyle?: PropertyStyleId
  targetLighting?: PropertyLightingId
}

const LIFESTYLE_COPY_BY_LANG: Partial<
  Record<
    PropertyLanguageCode,
    Record<
      BuyerLifestyleProfile,
      {
        label: string
        decisionCues: string[]
        recommendation: string
        ctaText: string
        script: string
      }
    >
  >
> & {
  en: Record<
    BuyerLifestyleProfile,
    {
      label: string
      decisionCues: string[]
      recommendation: string
      ctaText: string
      script: string
    }
  >
} = {
  en: {
    explorer: {
      label: 'All Spaces',
      decisionCues: ['4-wall N/E/S/W compass', '1-tap Original Compare', 'Guided 30s Intro'],
      recommendation:
        'Free buyer-controlled exploration — steer N/E/S/W angles, compare unedited photos, or launch a 30s guided intro.',
      ctaText: 'Start 30s Intro',
      script:
        'Explore every room and compass direction at your own pace. Open the Tour Menu anytime to switch between unaltered listing photos, AI redesigns, live events, and structural additions.',
    },
    entertainer: {
      label: 'Entertainer',
      decisionCues: ['Indoor-outdoor flow for 35+ guests', '+ Wine Bar concept ($40K–$60K)', 'Twilight firepit deck'],
      recommendation:
        'Recommended: Sunset Cocktail Party in the Great Room + Glass Wine Bar addition + Twilight Infinity Terrace.',
      ctaText: 'Preview Party Flow',
      script:
        'For buyers who love hosting, the Great Room opens fourteen-foot sliders directly onto the twilight infinity deck for thirty-five or more guests, with space for a custom glass wine cellar and wet bar.',
    },
    family: {
      label: 'Growing Family',
      decisionCues: ['Open kitchen-to-pool sightlines', '5 Beds · 6.5 Baths privacy', 'Multi-gen Guest Casita option'],
      recommendation:
        'Recommended: Sunday Family Gathering in the Great Room, open remodeled Kitchen sightlines, and optional Guest Casita.',
      ctaText: 'Preview Family Living',
      script:
        'For growing families, open sightlines link the remodeled kitchen, hearth, and pool deck—paired with five spacious bedrooms and room on the terrace pad for a multi-generational Guest Casita.',
    },
    executive: {
      label: 'Remote Executive',
      decisionCues: ['Dedicated STC-58 Oceanfront Office', 'Dual 10G Fiber + Starlink', 'Broadcast Walnut Backdrop & Deck'],
      recommendation:
        'Recommended: Dedicated Remote Executive Office with STC-58 acoustic isolation, dual 10G fiber + Starlink, and private ocean balcony.',
      ctaText: 'Preview Executive Office',
      script:
        'For remote executives, the dedicated oceanfront Executive Office delivers STC-58 acoustic isolation, dual ten-gigabit fiber with Starlink failover, 97-CRI Lutron video-call lighting over a fluted walnut library, a built-in espresso bar, and a private Pacific thinking deck.',
    },
    investor: {
      label: 'Equity & Investor',
      decisionCues: ['Kitchen remodel appraisal lift', 'Detached ADU dual-key appeal', 'Malibu coastal scarcity'],
      recommendation:
        'Recommended: Chef Kitchen Remodel (Est. $85K–$110K concept) + Detached Guest Casita ADU for dual-key rental appeal.',
      ctaText: 'Preview Equity Upside',
      script:
        'From an equity perspective, remodeling the kitchen with Taj Mahal quartzite and adding a detached Guest Casita unlocks compelling upside on rare Malibu oceanfront land.',
    },
  },
  es: {
    explorer: {
      label: 'Todos los Espacios',
      decisionCues: ['Brújula N/E/S/O de 4 muros', 'Comparación Original 1 toque', 'Intro guiada de 30s'],
      recommendation:
        'Exploración libre: gire entre las 4 orientaciones, compare fotos sin editar o inicie el recorrido guiado de 30s.',
      ctaText: 'Iniciar Intro 30s',
      script:
        'Explore cada habitación y dirección a su propio ritmo. Abra el Menú del Tour en cualquier momento para alternar entre fotografías originales, rediseños IA, eventos y ampliaciones.',
    },
    entertainer: {
      label: 'Anfitrión Social',
      decisionCues: ['Flujo para 35+ invitados', '+ Cava y Bar ($40K–$60K)', 'Terraza nocturna con fogón'],
      recommendation:
        'Recomendado: Cóctel al Atardecer en el Gran Salón + Cava de Vinos de Cristal + Terraza Infinita nocturna.',
      ctaText: 'Ver Flujo de Eventos',
      script:
        'Para quienes disfrutan recibir invitados, el Gran Salón abre sus ventanales de cuatro metros directamente hacia la terraza infinita para más de 35 personas, con opción de cava de vinos acristalada.',
    },
    family: {
      label: 'Familia en Crecimiento',
      decisionCues: ['Vista abierta cocina-piscina', '5 Hab. · 6.5 Baños', 'Opción Casita multigeneracional'],
      recommendation:
        'Recomendado: Reunión Familiar en el Gran Salón, cocina remodelada abierta y Casita de Invitados opcional.',
      ctaText: 'Ver Vida Familiar',
      script:
        'Para familias, las vistas abiertas conectan la cocina remodelada, la chimenea y la piscina, con cinco amplias habitaciones y espacio para una casita de invitados independiente.',
    },
    executive: {
      label: 'Ejecutivo Remoto',
      decisionCues: ['Oficina Acústica STC-58 frente al mar', 'Fibra 10G Dual + Starlink', 'Biblioteca Nogal y Balcón Privado'],
      recommendation:
        'Recomendado: Oficina Ejecutiva Remota con aislamiento acústico STC-58, doble fibra 10G, iluminación CRI-97 y balcón privado al Pacífico.',
      ctaText: 'Ver Oficina Ejecutiva',
      script:
        'Para ejecutivos remotos, la Oficina Ejecutiva frente al mar ofrece aislamiento acústico STC-58, fibra redundante de diez gigabits con Starlink, biblioteca de nogal con iluminación CRI-97 para videollamadas y balcón privado sobre el océano.',
    },
    investor: {
      label: 'Inversión y Plusvalía',
      decisionCues: ['Plusvalía en remodelación de cocina', 'Atractivo dual con Casita ADU', 'Escasez costera en Malibú'],
      recommendation:
        'Recomendado: Remodelación de Cocina de Chef + Casita de Invitados independiente para maximizar valor patrimonial.',
      ctaText: 'Ver Potencial de Valor',
      script:
        'Desde la perspectiva de inversión, remodelar la cocina con cuarcita Taj Mahal y sumar una casita independiente desbloquea una plusvalía excepcional en terreno costero de Malibú.',
    },
  },
  ja: {
    explorer: {
      label: 'すべての空間',
      decisionCues: ['東西南北4方向コンパス', 'ワンタップ実写比較', '30秒ガイドツアー'],
      recommendation:
        '自由に探索：4方向の視点切替、実写との比較、30秒ハイライトガイドをいつでも体験できます。',
      ctaText: '30秒ツアーを開始',
      script:
        'ご自身のペースですべての空間と4方向ビューをご探索ください。ツアーメニューから実写原本、AIリデザイン、イベント、増築プランをいつでも切り替えられます。',
    },
    entertainer: {
      label: 'おもてなし・パーティー',
      decisionCues: ['35名以上を招ける開放導線', '＋ワインバー提案 ($40K–$60K)', 'トワイライト焚き火テラス'],
      recommendation:
        'おすすめ：グレートルームのサンセットカクテル演出＋ガラス張りワインバー＋夕暮れのインフィニティテラス。',
      ctaText: 'パーティー導線を見る',
      script:
        'ゲストをお招きする暮らしには、高さ4メートルのガラス扉が開くグレートルームと夕暮れのプールテラスが最適。35名以上のパーティーやワインバー増設も叶います。',
    },
    family: {
      label: 'ファミリー向け',
      decisionCues: ['キッチンからプールまで見渡せる視界', '5寝室・6.5浴室のゆとり', '二世帯向けゲストカシータ案'],
      recommendation:
        'おすすめ：グレートルームの家族団らん演出、見通しの良い改装キッチン、独立型ゲストカシータ案。',
      ctaText: 'ファミリー空間を見る',
      script:
        'ご家族での暮らしには、改装キッチンからリビングとプールまで見渡せる安心の視界、5寝室のゆとり、二世帯利用も可能なゲストカシータ増築案が魅力です。',
    },
    executive: {
      label: 'エグゼクティブ・在宅',
      decisionCues: ['STC-58防音オーシャン専用書斎', '10G光回線＋Starlink冗長化', 'CRI97会議照明＆専用デッキ'],
      recommendation:
        'おすすめ：STC-58防音・10G光回線・ウォールナット書棚・専用バルコニーを備えたエグゼクティブ・リモート書斎。',
      ctaText: 'リモート書斎を見る',
      script:
        'グローバルに働くエグゼクティブには、STC-58防音、10ギガ光回線とStarlink自動切替、演色性CRI97会議照明、エスプレッソバー、海を望む専用バルコニーを備えたエグゼクティブ・リモート書斎をおすすめします。',
    },
    investor: {
      label: '資産価値・投資家',
      decisionCues: ['キッチン改装による評価向上', '独立ADUのデュアルキー魅力', '希少なマリブ海沿い立地'],
      recommendation:
        'おすすめ：シェフ仕様キッチンリモデル＋独立型ゲストカシータADUによる高い資産価値向上プラン。',
      ctaText: '資産向上プランを見る',
      script:
        '投資・資産価値の観点では、タージマハル・クォーツァイトのキッチン改装と独立型ゲストカシータ増築により、希少なマリブ海岸立地のポテンシャルを最大限に引き出せます。',
    },
  },
  th: {
    explorer: {
      label: 'ชมทุกพื้นที่อิสระ',
      decisionCues: ['หมุนเข็มทิศครบ 4 ทิศ', 'สลับเทียบภาพจริง 1 คลิก', 'ทัวร์นำชมอัตโนมัติ 30 วินาที'],
      recommendation:
        'สำรวจบ้านด้วยตัวเองอย่างอิสระ หมุนดูมุมมอง 4 ทิศ เปรียบเทียบภาพถ่ายจริง หรือเริ่มทัวร์นำชมอัตโนมัติ 30 วินาที',
      ctaText: 'เริ่มทัวร์ 30 วินาที',
      script:
        'เชิญสำรวจทุกห้องและมุมมองทั้ง 4 ทิศได้ตามจังหวะของคุณ เปิดเมนูทัวร์ได้ทุกเมื่อเพื่อสลับชมภาพถ่ายจริง ดีไซน์ AI งานเลี้ยง และส่วนต่อเติมค่ะ',
    },
    entertainer: {
      label: 'สายรับรองแขกและปาร์ตี้',
      decisionCues: ['รองรับแขก 35+ ท่านเชื่อมใน-นอกบ้าน', '+ บาร์ไวน์กระจก (~฿1.4M–฿2.1M)', 'ระเบียงสระและมุมผิงไฟยามค่ำ'],
      recommendation:
        'แนะนำ: ปาร์ตี้ค็อกเทลยามเย็นในโถงรับแขกใหญ่ + บาร์ไวน์กระจก + ระเบียงสระอินฟินิตี้ยามพลบค่ำ',
      ctaText: 'ชมบรรยากาศปาร์ตี้',
      script:
        'สำหรับผู้ที่รักการสังสรรค์ โถงรับแขกใหญ่เปิดประตูกระจกสูง 4 เมตรเชื่อมสู่ระเบียงสระอินฟินิตี้ยามค่ำ รองรับแขกได้กว่า 35 ท่าน พร้อมพื้นที่ต่อเติมห้องไวน์กระจกและบาร์ค่ะ',
    },
    family: {
      label: 'ครอบครัวขนาดใหญ่',
      decisionCues: ['มองเห็นจากครัวถึงสระว่ายน้ำ', '5 ห้องนอน · 6.5 ห้องน้ำเป็นส่วนตัว', 'ต่อเติมเรือนรับรองหลายเจเนอเรชัน'],
      recommendation:
        'แนะนำ: วันรวมญาติในโถงรับแขกใหญ่ ครัวรีโมเดลแบบเปิดโล่ง และแนวคิดเรือนรับรองแยกส่วนสำหรับครอบครัว',
      ctaText: 'ชมไลฟ์สไตล์ครอบครัว',
      script:
        'สำหรับครอบครัว พื้นที่เปิดโล่งเชื่อมสายตาตั้งแต่ครัวเชฟรีโมเดล ห้องนั่งเล่น ไปจนถึงสระว่ายน้ำ พร้อม 5 ห้องนอนกว้างขวางและพื้นที่ต่อเติมเรือนรับรองสำหรับหลายเจเนอเรชันค่ะ',
    },
    executive: {
      label: 'ผู้บริหารทำงานส่วนตัว',
      decisionCues: ['ห้องทำงานเก็บเสียง STC-58 วิวทะเล', 'ไฟเบอร์คู่ 10G + Starlink', 'ไฟประชุม CRI 97 และระเบียงส่วนตัว'],
      recommendation:
        'แนะนำ: ห้องทำงานผู้บริหารวิวมหาสมุทร เก็บเสียง STC-58 ไฟเบอร์คู่ 10G ผนังไม้วอลนัทพร้อมไฟประชุม และระเบียงส่วนตัว',
      ctaText: 'ชมห้องทำงานผู้บริหาร',
      script:
        'สำหรับผู้บริหารที่ทำงานทางไกล ห้องทำงานผู้บริหารวิวมหาสมุทรแยกสัดส่วนด้วยผนังเก็บเสียง STC-58 ไฟเบอร์คู่สิบกิกะบิตสำรองสตาร์ลิงก์ ผนังชั้นหนังสือไม้วอลนัทพร้อมไฟประชุม CRI 97 บาร์เอสเปรสโซ และระเบียงส่วนตัวรับลมทะเลค่ะ',
    },
    investor: {
      label: 'นักลงทุนและเพิ่มมูลค่า',
      decisionCues: ['รีโนเวทครัวยกระดับราคาประเมิน', 'เรือนรับรองเพิ่มรายได้ปล่อยเช่า', 'ทำเลหายากติดทะเลมาลิบู'],
      recommendation:
        'แนะนำ: ครัวเชฟรีโมเดล (ประมาณ ฿2.9M–฿3.8M) + เรือนรับรองแยกส่วน เพื่อยกระดับมูลค่าและศักยภาพการปล่อยเช่า',
      ctaText: 'ชมศักยภาพการลงทุน',
      script:
        'ในมุมมองนักลงทุน การรีโนเวทครัวหินควอตไซต์ทัชมาฮาลควบคู่กับการต่อเติมเรือนรับรองแยกส่วน ช่วยปลดล็อกมูลค่าเพิ่มและศักยภาพปล่อยเช่าบนทำเลติดทะเลหายากแห่งนี้ค่ะ',
    },
  },
}

const LIFESTYLE_TARGETS: Record<
  BuyerLifestyleProfile,
  {
    targetRoomMatch: RegExp
    targetEvent?: PropertyEventId
    targetAddition?: PropertyAdditionId
    targetStyle?: PropertyStyleId
    targetLighting?: PropertyLightingId
    enCdnFilename?: string
  }
> = {
  explorer: {
    targetRoomMatch: /great|living|aerial/i,
  },
  entertainer: {
    targetRoomMatch: /great|living/i,
    targetEvent: 'cocktail_party',
    targetLighting: 'twilight',
    enCdnFilename: 'rec-entertainer-en.mp3',
  },
  family: {
    targetRoomMatch: /great|living/i,
    targetEvent: 'family_gathering',
    targetLighting: 'golden_hour',
    enCdnFilename: 'rec-family-en.mp3',
  },
  executive: {
    targetRoomMatch: /office|executive/i,
    targetStyle: 'modern_coastal',
    targetLighting: 'golden_hour',
    enCdnFilename: 'rec-executive-en.mp3',
  },
  investor: {
    targetRoomMatch: /kitchen/i,
    targetStyle: 'chefs_remodel',
    targetLighting: 'daylight',
    enCdnFilename: 'rec-investor-en.mp3',
  },
}

const LIFESTYLE_ORDER: readonly BuyerLifestyleProfile[] = [
  'explorer',
  'entertainer',
  'family',
  'executive',
  'investor',
] as const

export function getLocalizedBuyerLifestyleMatches(
  lang: PropertyLanguageCode
): LocalizedBuyerLifestyleMatch[] {
  const dict = LIFESTYLE_COPY_BY_LANG[lang] ?? LIFESTYLE_COPY_BY_LANG.en
  return LIFESTYLE_ORDER.map((id) => {
    const copy = dict[id]
    const target = LIFESTYLE_TARGETS[id]
    const audioUrl =
      lang === 'en' && target.enCdnFilename
        ? getDemoMediaUrl(target.enCdnFilename)
        : buildDemoAudioApiUrl({
            roomKey: 'great-room',
            lang,
            mode: 'narration',
            view: `lifestyle:${id}`,
          })
    return {
      id,
      label: copy.label,
      decisionCues: copy.decisionCues,
      recommendation: copy.recommendation,
      ctaText: copy.ctaText,
      script: copy.script,
      audioUrl,
      targetRoomMatch: target.targetRoomMatch,
      targetEvent: target.targetEvent,
      targetAddition: target.targetAddition,
      targetStyle: target.targetStyle,
      targetLighting: target.targetLighting,
    }
  })
}

export interface ResolvedViewNarration {
  /** Stable key that changes whenever the narration context changes (room, wall, experience mode, or language) */
  trackKey: string
  /** Human-readable localized badge label describing what this narration covers */
  viewContextLabel: string
  script: string
  audioUrl?: string | null
  videoUrl?: string | null
  posterImageUrl?: string | null
  /** True when the track is tailored specifically to the active perspective wall or visual mode */
  isViewSpecific: boolean
}

function buildCustomFallbackScript(args: {
  roomName: string
  direction: CompassDirection
  perspectiveLabel?: string
  language: PropertyLanguageCode
}): string {
  const strings = getPlayerStrings(args.language)
  const dirLabel = strings.compassFull[args.direction]
  const label = args.perspectiveLabel?.trim() || `${dirLabel}`
  if (args.language === 'es') {
    return `Explorando ${args.roomName}, vista ${dirLabel}: ${label}. Use el Menú del Tour para comparar la foto original, probar rediseños de IA o cambiar la iluminación.`
  }
  if (args.language === 'ja') {
    return `${args.roomName}の${dirLabel}側ビュー（${label}）をご覧いただいています。ツアーメニューから実写比較、AIリデザイン、時間帯切替をお試しいただけます。`
  }
  if (args.language === 'th') {
    return `กำลังชมพื้นที่ ${args.roomName} มุมมอง${dirLabel} (${label}) คุณสามารถเปิดเมนูทัวร์เพื่อเปรียบเทียบภาพถ่ายจริง ทดลองรีดีไซน์ด้วย AI หรือปรับช่วงเวลาแสงได้ตลอดเวลา`
  }
  return `Exploring ${args.roomName}, ${dirLabel} view: ${label}. Open the Tour Menu anytime to compare unaltered photos, preview AI redesigns, or adjust lighting.`
}

/**
 * Resolves a guaranteed, localized narration track for EVERY view in the player:
 * - Every room anchor view (N)
 * - Every rotated compass perspective (E / S / W)
 * - Original (As-Is) inspection view
 * - Every AI Redesign style, Live Event, and Architectural Addition
 * - Every language: EN, ES, JA, TH
 */
export function resolveViewNarration(args: {
  room: PropertyRoom | undefined
  direction: CompassDirection
  style: PropertyStyleId
  lighting: PropertyLightingId
  event: PropertyEventId
  addition: PropertyAdditionId
  quickViewOriginal: boolean
  /** True when the user actively selected a specific Redesign style override for the current view */
  styleExplicitlySelected?: boolean
  /** When true (during Guided Overview Auto-Tour), keep the room's continuous ~20s overview video/audio playing while panning N->E->S->W */
  lockToRoomOverview?: boolean
  guideMode: PropertyGuideMode
  language: PropertyLanguageCode
  captionsEnabled: boolean
}): ResolvedViewNarration | null {
  const {
    room,
    direction,
    style,
    event,
    addition,
    quickViewOriginal,
    styleExplicitlySelected = false,
    lockToRoomOverview = false,
    guideMode,
    language,
    captionsEnabled,
  } = args
  if (!room) return null
  if (guideMode === 'off' && !captionsEnabled) return null

  const strings = getPlayerStrings(language)
  const demoKey: DemoRoomKey | undefined = DEMO_ROOM_ID_TO_KEY[room.id]
  const localizedRoomName = strings.demoRoomNames[room.id] || room.name
  const localizedPerspLabel =
    strings.demoPerspectiveLabels[room.id]?.[direction] ||
    room.perspectives?.[direction]?.label ||
    `${strings.compassFull[direction]}`

  const defaultPoster =
    room.agentSyncByLanguage?.[language]?.posterImageUrl ||
    room.agentSyncByLanguage?.en?.posterImageUrl ||
    null

  const isOriginalView =
    quickViewOriginal || (style === 'as_is' && event === 'none' && addition === 'none')
  const isTrueSpace360Room = Boolean(room.room360?.asIsMasterUrl)

  // 1. Original (As-Is) View Narration
  // For True-Space 360° rooms (which open in Reality-First As-Is by default), preserve the room's
  // dedicated studio narration track instead of replacing it with a generic disclaimer fallback.
  if (isOriginalView && (demoKey || (!isTrueSpace360Room && quickViewOriginal))) {
    const script = EXPERIENCE_MODE_NARRATION.original[language] || EXPERIENCE_MODE_NARRATION.original.en
    return {
      trackKey: `${room.id}:${direction}:original:${language}`,
      viewContextLabel: `${localizedRoomName} · ${strings.sceneModes.original.shortLabel}`,
      script,
      audioUrl: demoKey
        ? getOptionalDemoMediaUrl(`view-original-${language}.mp3`) ||
          buildDemoAudioApiUrl({
            roomKey: demoKey,
            lang: language,
            mode: 'narration',
            view: 'original',
          })
        : null,
      videoUrl: null,
      posterImageUrl: guideMode === 'agent_sync' ? defaultPoster : null,
      isViewSpecific: true,
    }
  }

  // 2. Architectural Addition View Narration
  if (addition !== 'none') {
    const script =
      EXPERIENCE_MODE_NARRATION.additions[addition]?.[language] ||
      EXPERIENCE_MODE_NARRATION.additions[addition]?.en ||
      buildCustomFallbackScript({
        roomName: localizedRoomName,
        direction,
        perspectiveLabel: localizedPerspLabel,
        language,
      })
    return {
      trackKey: `${room.id}:addition:${addition}:${language}`,
      viewContextLabel: `${localizedRoomName} · ${strings.additions[addition]?.shortLabel || addition}`,
      script,
      audioUrl: demoKey
        ? getOptionalDemoMediaUrl(`view-addition-${addition}-${language}.mp3`) ||
          buildDemoAudioApiUrl({
            roomKey: demoKey,
            lang: language,
            mode: 'narration',
            view: `addition:${addition}`,
          })
        : null,
      videoUrl: null,
      posterImageUrl: guideMode === 'agent_sync' ? defaultPoster : null,
      isViewSpecific: true,
    }
  }

  // 3. Live Event View Narration
  if (event !== 'none') {
    const script =
      EXPERIENCE_MODE_NARRATION.events[event]?.[language] ||
      EXPERIENCE_MODE_NARRATION.events[event]?.en ||
      buildCustomFallbackScript({
        roomName: localizedRoomName,
        direction,
        perspectiveLabel: localizedPerspLabel,
        language,
      })
    return {
      trackKey: `${room.id}:event:${event}:${language}`,
      viewContextLabel: `${localizedRoomName} · ${strings.events[event]?.shortLabel || event}`,
      script,
      audioUrl: demoKey
        ? getOptionalDemoMediaUrl(`view-event-${event}-${language}.mp3`) ||
          buildDemoAudioApiUrl({
            roomKey: demoKey,
            lang: language,
            mode: 'narration',
            view: `event:${event}`,
          })
        : null,
      videoUrl: null,
      posterImageUrl: guideMode === 'agent_sync' ? defaultPoster : null,
      isViewSpecific: true,
    }
  }

  // 4. Explicit Redesign Style View Narration (when buyer selects a specific style concept like Japandi or European Estate)
  // On True-Space 360° rooms with their own room-level studio audio, keep the room's studio narration flowing uninterrupted
  // as the buyer crossfades between 360° decor layers.
  const anchorFirstStyle =
    room.perspectives?.[room.anchorDirection ?? 'N']?.variants?.[0]?.style ?? 'modern_coastal'
  const isAlternateNonDefaultStyle =
    style !== 'as_is' &&
    (!isTrueSpace360Room || Boolean(demoKey)) &&
    (styleExplicitlySelected ||
      (style !== anchorFirstStyle && style !== 'modern_coastal' && style !== 'chefs_remodel'))
  if (isAlternateNonDefaultStyle) {
    const script =
      EXPERIENCE_MODE_NARRATION.styles[style]?.[language] ||
      EXPERIENCE_MODE_NARRATION.styles[style]?.en
    if (script) {
      return {
        trackKey: `${room.id}:style:${style}:${language}`,
        viewContextLabel: `${localizedRoomName} · ${strings.styles[style]?.shortLabel || style}`,
        script,
        audioUrl: demoKey
          ? getOptionalDemoMediaUrl(`view-style-${style}-${language}.mp3`) ||
            buildDemoAudioApiUrl({
              roomKey: demoKey,
              lang: language,
              mode: 'narration',
              view: `style:${style}`,
            })
          : null,
        videoUrl: null,
        posterImageUrl: guideMode === 'agent_sync' ? defaultPoster : null,
        isViewSpecific: true,
      }
    }
  }

  // 5. Non-Anchor Cardinal Perspective View Narration (E, S, W)
  // Skipped when lockToRoomOverview is active so the room's ~30s-60s overview video/audio continues uninterrupted while panning.
  const anchorDir = room.anchorDirection ?? 'N'
  if (direction !== anchorDir && !lockToRoomOverview) {
    const persp = room.perspectives?.[direction]
    const perspCdnUrl = demoKey
      ? getOptionalDemoMediaUrl(`persp-${demoKey}-${direction.toLowerCase()}-${language}.mp3`)
      : null
    const explicitTrack: PropertyRoomLocalizedTrack | undefined =
      persp?.narrationByLanguage?.[language]
    if (explicitTrack?.script) {
      return {
        trackKey: `${room.id}:dir:${direction}:${language}`,
        viewContextLabel: `${localizedRoomName} · ${strings.compassFull[direction]}`,
        script: explicitTrack.script,
        audioUrl:
          perspCdnUrl ||
          explicitTrack.audioUrl ||
          (demoKey
            ? buildDemoAudioApiUrl({
                roomKey: demoKey,
                lang: language,
                mode: 'narration',
                view: direction,
              })
            : null),
        videoUrl: explicitTrack.videoUrl || null,
        posterImageUrl: guideMode === 'agent_sync' ? explicitTrack.posterImageUrl || defaultPoster : null,
        isViewSpecific: true,
      }
    }

    const demoPerspScript =
      demoKey && direction !== 'N'
        ? DEMO_PERSPECTIVE_NARRATION[demoKey]?.[direction]?.[language] ||
          DEMO_PERSPECTIVE_NARRATION[demoKey]?.[direction]?.en
        : undefined

    const fallbackScript =
      demoPerspScript ||
      buildCustomFallbackScript({
        roomName: localizedRoomName,
        direction,
        perspectiveLabel: localizedPerspLabel,
        language,
      })

    return {
      trackKey: `${room.id}:dir:${direction}:${language}`,
      viewContextLabel: `${localizedRoomName} · ${strings.compassFull[direction]}`,
      script: fallbackScript,
      audioUrl:
        perspCdnUrl ||
        (demoKey
          ? buildDemoAudioApiUrl({
              roomKey: demoKey,
              lang: language,
              mode: 'narration',
              view: direction,
            })
          : null),
      videoUrl: null,
      posterImageUrl: guideMode === 'agent_sync' ? defaultPoster : null,
      isViewSpecific: true,
    }
  }

  // 6. Primary Anchor Room Track (Narration OR In-Scene Agent Sync)
  const roomTrack: PropertyRoomLocalizedTrack | null =
    guideMode === 'agent_sync'
      ? room.agentSyncByLanguage?.[language] ||
        room.narrationByLanguage?.[language] ||
        room.agentSyncByLanguage?.en ||
        room.narrationByLanguage?.en ||
        (room.narrationScript
          ? { script: room.narrationScript, audioUrl: room.narrationAudioUrl }
          : null)
      : room.narrationByLanguage?.[language] ||
        room.narrationByLanguage?.en ||
        (room.narrationScript
          ? { script: room.narrationScript, audioUrl: room.narrationAudioUrl }
          : null)

  if (roomTrack?.script) {
    return {
      trackKey: `${room.id}:anchor:${guideMode}:${language}`,
      viewContextLabel: `${localizedRoomName} · ${strings.compassFull[direction]}`,
      script: roomTrack.script,
      audioUrl:
        roomTrack.audioUrl ||
        (demoKey
          ? buildDemoAudioApiUrl({
              roomKey: demoKey,
              lang: language,
              mode: guideMode === 'agent_sync' ? 'agent' : 'narration',
            })
          : null),
      videoUrl: guideMode === 'agent_sync' ? roomTrack.videoUrl || null : null,
      posterImageUrl: guideMode === 'agent_sync' ? roomTrack.posterImageUrl || defaultPoster : null,
      isViewSpecific: false,
    }
  }

  // Guaranteed fallback for custom rooms with no narration configured yet
  return {
    trackKey: `${room.id}:fallback:${direction}:${language}`,
    viewContextLabel: `${localizedRoomName} · ${strings.compassFull[direction]}`,
    script: buildCustomFallbackScript({
      roomName: localizedRoomName,
      direction,
      perspectiveLabel: localizedPerspLabel,
      language,
    }),
    audioUrl: null,
    videoUrl: null,
    posterImageUrl: guideMode === 'agent_sync' ? defaultPoster : null,
    isViewSpecific: false,
  }
}

/**
 * Shared server/client lookup used by `/api/property-tours/demo-audio` so every
 * room, perspective wall, redesign, event, addition, and lifestyle match audio URL
 * resolves to the exact localized script in EN / ES / JA / TH.
 */
export function resolveDemoAudioScript(args: {
  roomKey: string
  lang: PropertyLanguageCode
  mode: 'narration' | 'agent'
  view?: string | null
  demoRooms?: PropertyRoom[]
}): { script: string; cacheSlug: string } | null {
  const normalizedRoom = (args.roomKey || 'great-room').trim().toLowerCase() as DemoRoomKey
  const validRoomKeys: readonly DemoRoomKey[] = [
    'aerial',
    'great-room',
    'kitchen',
    'primary-suite',
    'office',
    'terrace',
    'features',
    'neighborhood',
    'schools',
  ]
  const safeRoomKey: DemoRoomKey = validRoomKeys.includes(normalizedRoom)
    ? normalizedRoom
    : 'great-room'
  const lang = args.lang
  const view = (args.view || '').trim()

  if (view.startsWith('highlight:')) {
    const highlightId = view.slice('highlight:'.length).trim()
    const match = findDemoHighlightById(highlightId)
    if (match) {
      const track = match.highlight.narrationByLanguage[lang] || match.highlight.narrationByLanguage.en
      if (track?.script) {
        return {
          script: track.script,
          cacheSlug: `highlight-${match.highlight.id}-${lang}`,
        }
      }
    }
  }

  if (view === 'original') {
    const script = EXPERIENCE_MODE_NARRATION.original[lang] || EXPERIENCE_MODE_NARRATION.original.en
    return { script, cacheSlug: `view-original-${lang}` }
  }

  if (view.startsWith('style:')) {
    const styleId = view.slice('style:'.length) as PropertyStyleId
    const entry = EXPERIENCE_MODE_NARRATION.styles[styleId]
    if (entry) {
      return {
        script: entry[lang] || entry.en,
        cacheSlug: `view-style-${styleId}-${lang}`,
      }
    }
  }

  if (view.startsWith('event:')) {
    const eventId = view.slice('event:'.length) as Exclude<PropertyEventId, 'none'>
    const entry = EXPERIENCE_MODE_NARRATION.events[eventId]
    if (entry) {
      return {
        script: entry[lang] || entry.en,
        cacheSlug: `view-event-${eventId}-${lang}`,
      }
    }
  }

  if (view.startsWith('addition:')) {
    const addId = view.slice('addition:'.length) as Exclude<PropertyAdditionId, 'none'>
    const entry = EXPERIENCE_MODE_NARRATION.additions[addId]
    if (entry) {
      return {
        script: entry[lang] || entry.en,
        cacheSlug: `view-addition-${addId}-${lang}`,
      }
    }
  }

  if (view.startsWith('lifestyle:')) {
    const profileId = view.slice('lifestyle:'.length) as BuyerLifestyleProfile
    const dict = LIFESTYLE_COPY_BY_LANG[lang] ?? LIFESTYLE_COPY_BY_LANG.en
    const entry = dict[profileId]
    if (entry?.script) {
      return {
        script: entry.script,
        cacheSlug: `view-lifestyle-${profileId}-${lang}`,
      }
    }
  }

  if (view === 'E' || view === 'S' || view === 'W') {
    const persp = DEMO_PERSPECTIVE_NARRATION[safeRoomKey]?.[view]
    if (persp) {
      return {
        script: persp[lang] || persp.en,
        cacheSlug: `persp-${safeRoomKey}-${view.toLowerCase()}-${lang}`,
      }
    }
  }

  // Room-level overview / agent sync track
  if (lang === 'th') {
    const thRoom = DEMO_ROOM_THAI_NARRATION[safeRoomKey]
    if (thRoom) {
      return {
        script: args.mode === 'agent' ? thRoom.agentSync : thRoom.narration,
        cacheSlug: `${args.mode}-${safeRoomKey}-th`,
      }
    }
  }

  const roomId = DEMO_ROOM_KEY_TO_ID[safeRoomKey]
  const room = args.demoRooms?.find((r) => r.id === roomId)
  const track =
    args.mode === 'agent' ? room?.agentSyncByLanguage?.[lang] : room?.narrationByLanguage?.[lang]
  const script = track?.script?.trim()
  if (script) {
    return {
      script,
      cacheSlug: `${args.mode}-${safeRoomKey}-${lang}`,
    }
  }

  return null
}
