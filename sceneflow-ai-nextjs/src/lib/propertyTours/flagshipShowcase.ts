/**
 * Flagship Real-Location True-Space 360° Showcase
 * "2840 Willow Creek Terrace — Modern Architectural Residence (Santa Barbara Foothills, CA)"
 *
 * Designed as the industry-accepted, MLS / California AB 723 Reality-First reference tour:
 * - Every room is reconstructed directly from 4 clockwise eye-level real-camera-style photos (N/E/S/W)
 *   into a zero-seam 4K 2:1 equirectangular As-Is 360° Reality Master via Nano Banana 3 + Roll-and-Mask Healer.
 * - Every decor layer (Virtual Declutter, Modern Coastal, Organic Japandi, Warm Transitional,
 *   Scandinavian Minimal, European Estate, Mediterranean Twilight) is pixel-locked 1:1 to each room's
 *   As-Is Master so buyers can switch styles in 360° and drag the live 360° Before/After Compare Curtain
 *   without walls, ceilings, cabinetry, or live-oak garden views ever shifting.
 * - All 4 unedited source photos per room remain inspectable in-player via the AB 723 Source Photos drawer.
 * - Studio Chirp 3 HD multilingual narration (EN / ES / JA / TH) + 3D spatial doorway portals connect all 4 spaces.
 */

import { FLAGSHIP_SHOWCASE_MANIFEST, type FlagshipManifestRoomEntry } from './flagshipMediaManifest'
import { getDemoMediaUrl } from './demoMediaUrls'
import { FLAGSHIP_NEIGHBORHOOD_PROFILE, FLAGSHIP_SHOWCASE_FLOOR_PLAN } from './floorPlanEngine'
import { ALL_PROPERTY_LANGUAGE_CODES } from './globalPlayerLanguages'
import {
  COMPASS_DIRECTIONS,
  type CompassDirection,
  type CorePropertyLanguageCode,
  type PropertyLanguageCode,
  type PropertyRoom,
  type PropertyRoom360Hotspot,
  type PropertyRoom360Keyframe,
  type PropertyRoom360LivingExperience,
  type PropertyRoomHighlight,
  type PropertyRoomLocalizedTrack,
  type PropertyRoomType,
  type PropertyStyleId,
  type PropertyTourDTO,
} from './types'

export const FLAGSHIP_TOUR_SLUGS = ['flagship', 'willow-creek-flagship'] as const

export function isFlagshipTourSlug(slug: string): boolean {
  const normalized = (slug || '').trim().toLowerCase()
  return (FLAGSHIP_TOUR_SLUGS as readonly string[]).includes(normalized)
}

interface FlagshipRoomConfig {
  id: string
  orderIndex: number
  name: string
  roomType: PropertyRoomType
  description: string
  overviewTargetDurationSec: number
  wallLabels: Record<CompassDirection, string>
  narration: Record<CorePropertyLanguageCode, string>
  hotspots: PropertyRoom360Hotspot[]
  tourKeyframes: PropertyRoom360Keyframe[]
  livingExperiences?: PropertyRoom360LivingExperience[]
  highlights: PropertyRoomHighlight[]
}

const FLAGSHIP_ROOM_CONFIGS: FlagshipRoomConfig[] = [
  {
    id: 'flagship-living',
    orderIndex: 0,
    name: 'Great Room & Hearth',
    roomType: 'living',
    overviewTargetDurationSec: 38,
    description:
      'Sun-drenched open-plan Great Room with vaulted white ceiling and pale oak beams, matte-black tri-panel glass sliders opening to the limestone courtyard and live oaks, painted brick hearth, and open cased passage to the Chef Kitchen.',
    wallLabels: {
      N: 'Courtyard Glass Sliders & Live Oak Garden',
      E: 'Painted Brick Hearth & Primary Suite Passage',
      S: 'Entry Foyer & Oak Console Wall',
      W: 'Open Sightline to Chef Kitchen & Island',
    },
    narration: {
      en: 'Welcome to 2840 Willow Creek Terrace. You are standing inside the sunlit Great Room in verified As-Is 360-degree capture—reconstructed directly from four clockwise real room photographs. Notice the vaulted white oak beams, continuous European white oak floors, and matte-black glass sliders framing the live oak courtyard. Tap any style in the 360-degree Decor bar below to virtually declutter the room or preview Modern Coastal and Organic Japandi staging while dragging the live Before and After curtain—or tap the Kitchen doorway to walk right in.',
      es: 'Bienvenidos a 2840 Willow Creek Terrace. Se encuentra dentro del Gran Salón en captura real verificada de 360 grados, reconstruida directamente a partir de cuatro fotografías reales de la habitación. Observe las vigas de roble blanco, los pisos continuos y los ventanales hacia el patio de robles. Seleccione cualquier estilo en la barra inferior de decoración 360 para despejar la sala o comparar estilos en tiempo real con el divisor Antes y Después.',
      ja: '2840ウィロークリーク・テラスへようこそ。現在は4枚の実写写真から正確に再構成された実在そのままの360度グレートルームをご覧いただいています。ホワイトオークの梁、幅広フローリング、中庭のオーク樹を望む黒枠ガラス扉にご注目ください。下の360度デコレーションバーからバーチャル空室やジャパンディ家具配置をリアルタイムで切り替え、ビフォー・アフター比較も自在にお試しいただけます。',
      th: 'ยินดีต้อนรับสู่ 2840 วิลโลว์ ครีก เทอร์เรซ ขณะนี้คุณกำลังยืนอยู่ในห้องนั่งเล่นหลักแบบ 360 องศาจากสภาพจริงที่สร้างขึ้นจากภาพถ่ายจริง 4 มุม สังเกตคานไม้โอ๊คขาว พื้นไม้โอ๊คยุโรป และประตูกระจกกรอบดำที่เปิดรับวิวสวนต้นโอ๊ค คุณสามารถแตะแถบตกแต่ง 360 องศาด้านล่างเพื่อดูห้องเปล่าเสมือนจริงหรือลองสไตล์การแต่งบ้านได้ทันทีพร้อมสไลเดอร์เปรียบเทียบก่อนและหลัง',
    },
    hotspots: [
      {
        id: 'portal-living-to-courtyard',
        type: 'portal',
        yawDeg: -2,
        pitchDeg: -4,
        label: 'Step Outside: Limestone Courtyard',
        labelsByLanguage: {
          en: 'Step Outside: Limestone Courtyard',
          es: 'Salir: Patio de Piedra Caliza',
          ja: '外へ出る：ライムストーン中庭',
          th: 'ออกสู่ลานหินไลม์สโตน',
        },
        targetRoomId: 'flagship-courtyard',
        targetEntryYawDeg: 0,
      },
      {
        id: 'portal-living-to-kitchen',
        type: 'portal',
        yawDeg: -66,
        pitchDeg: -5,
        label: "Walk Into Chef's Kitchen",
        labelsByLanguage: {
          en: "Walk Into Chef's Kitchen",
          es: 'Entrar a la Cocina de Chef',
          ja: 'シェフズキッチンへ移動',
          th: 'เดินเข้าสู่ครัวเชฟ',
        },
        targetRoomId: 'flagship-kitchen',
        targetEntryYawDeg: -6,
      },
      {
        id: 'portal-living-to-primary',
        type: 'portal',
        yawDeg: 124,
        pitchDeg: -5,
        label: 'Hallway to Primary Suite',
        labelsByLanguage: {
          en: 'Hallway to Primary Suite',
          es: 'Pasillo a la Suite Principal',
          ja: 'プライマリースイートへ移動',
          th: 'ทางเดินสู่มาสเตอร์สวีท',
        },
        targetRoomId: 'flagship-primary-suite',
        targetEntryYawDeg: 8,
      },
      {
        id: 'feature-living-hearth',
        type: 'feature',
        yawDeg: 72,
        pitchDeg: 4,
        label: 'Painted Brick Hearth & Oak Beams',
        labelsByLanguage: {
          en: 'Painted Brick Hearth & Oak Beams',
          es: 'Chimenea de Ladrillo y Vigas de Roble',
          ja: 'ペイント煉瓦の暖炉＆オーク梁',
          th: 'เตาผิงอิฐสีขาวและคานไม้โอ๊ค',
        },
        highlightId: 'hl-living-architecture',
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: -8, pitchDeg: -3, fov: 60 },
      { timeSec: 9, yawDeg: 45, pitchDeg: 2, fov: 58 },
      { timeSec: 18, yawDeg: 95, pitchDeg: -2, fov: 58 },
      { timeSec: 27, yawDeg: -145, pitchDeg: -3, fov: 60 },
      { timeSec: 34, yawDeg: -82, pitchDeg: -3, fov: 58 },
      { timeSec: 38, yawDeg: 0, pitchDeg: -3, fov: 60 },
    ],
    livingExperiences: [
      {
        id: 'flagship-living-family-gathering',
        category: 'family',
        eventId: 'family_gathering',
        label: 'Family Gathering',
        labelsByLanguage: {
          en: 'Family Gathering',
          es: 'Reunión Familiar',
          ja: '日曜の家族団らん',
          th: 'ช่วงเวลาครอบครัวอบอุ่น',
        },
        summary:
          'Active living-experience motion clip grounded to this exact vaulted Great Room showing multi-generational Sunday family flow toward the courtyard.',
        summaryByLanguage: {
          en: 'Active living-experience motion clip grounded to this exact vaulted Great Room showing multi-generational Sunday family flow toward the courtyard.',
          es: 'Video de experiencia de vida en este mismo Gran Salón mostrando una cálida reunión familiar hacia el patio.',
          ja: '実在のグレートルームそのままに、中庭へ広がる日曜の家族団らんを動画で体感できます。',
          th: 'คลิปจำลองบรรยากาศครอบครัวอบอุ่นในโถงรับแขกจริงที่เชื่อมต่อสู่ลานสวนต้นโอ๊ค',
        },
        videoUrl:
          'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/property-tours/flagship/01-living/living-family-gathering.mp4',
        posterUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-living']?.sourcePhotos?.N ?? null,
      },
      {
        id: 'flagship-living-cocktail-party',
        category: 'entertaining',
        eventId: 'cocktail_party',
        label: 'Sunset Cocktail Party',
        labelsByLanguage: {
          en: 'Sunset Cocktail Party',
          es: 'Cóctel al Atardecer',
          ja: 'サンセットパーティー',
          th: 'ปาร์ตี้ค็อกเทลยามเย็น',
        },
        summary:
          'Golden-hour entertaining motion clip anchored to the exact white oak beams and matte-black courtyard sliders.',
        summaryByLanguage: {
          en: 'Golden-hour entertaining motion clip anchored to the exact white oak beams and matte-black courtyard sliders.',
          es: 'Video de cóctel al atardecer con invitados fluyendo entre el Gran Salón y el patio de piedra caliza.',
          ja: '夕暮れの光に包まれた室内から中庭へゲストが行き交うホームパーティー演出を動画で比較できます。',
          th: 'บรรยากาศปาร์ตี้ค็อกเทลรับแสงเย็น เชื่อมต่อพื้นที่สังสรรค์จากห้องนั่งเล่นสู่ลานหินกลางแจ้ง',
        },
        videoUrl:
          'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/property-tours/flagship/01-living/living-cocktail-party.mp4',
        posterUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-living']?.sourcePhotos?.N ?? null,
      },
    ],
    highlights: [
      {
        id: 'hl-living-architecture',
        category: 'architecture',
        badge: 'True-Space 1:1 Lock',
        targetDirection: 'E',
        targetStyle: 'as_is',
        titleByLanguage: {
          en: 'Vaulted European White Oak Beams & Painted Brick Hearth',
          es: 'Vigas Abovedadas de Roble Blanco y Chimenea de Ladrillo',
          ja: '勾配天井ホワイトオーク梁＆ペイント煉瓦の暖炉',
          th: 'คานไม้โอ๊คขาวยุโรปและเตาผิงอิฐทาสีขาว',
        },
        summaryByLanguage: {
          en: 'Three solid European white oak structural beams, wide-plank matte hardwood, and matte-black aluminum tri-panel sliders remain pixel-locked across every decor style.',
          es: 'Tres vigas estructurales de roble blanco europeo, pisos continuos y ventanales de aluminio negro permanecen intactos en cada estilo.',
          ja: '3本のホワイトオーク構造梁、幅広オーク床、黒枠ガラス扉はすべてのスタイル切替でも一切変更されません。',
          th: 'คานไม้โอ๊คขาว 3 แนว พื้นไม้โอ๊คหน้ากว้าง และประตูกระจกกรอบดำคงโครงสร้างเดิม 100% ทุกสไตล์',
        },
        narrationByLanguage: {
          en: { script: 'Every structural beam, brick course, window frame, and live oak tree outside stays locked identically between the real capture and every virtual decor option.' },
          es: { script: 'Cada viga, ladrillo, marco de ventana y roble exterior permanece idéntico entre la captura real y cada opción de decoración.' },
          ja: { script: '構造梁、煉瓦、窓枠、屋外のオーク樹まで、実写とすべてのバーチャル家具案で1ミリもずれず一致します。' },
          th: { script: 'ทุกแนวคานไม้ อิฐเตาผิง กรอบหน้าต่าง และต้นโอ๊คภายนอกถูกล็อกตำแหน่งตรงกับภาพจริงทุกประการ' },
        },
      },
    ],
  },
  {
    id: 'flagship-kitchen',
    orderIndex: 1,
    name: "Chef's Kitchen & Dining",
    roomType: 'kitchen',
    overviewTargetDurationSec: 34,
    description:
      'Bright architectural kitchen with natural rift-cut white oak perimeter cabinetry, honed light quartzite center island, stainless pro range, black-framed garden sink window, sunlit breakfast dining nook, and open passage back to the Great Room.',
    wallLabels: {
      N: 'Center Island, Oak Cabinetry & Garden Window',
      E: 'Open Passage Back to Great Room',
      S: 'Sunlit Breakfast Dining Nook',
      W: 'Pantry & Integrated Appliance Wall',
    },
    narration: {
      en: 'Step into the Chef Kitchen and Breakfast Nook. Captured directly from four real eye-level room photos, you can inspect the genuine rift-cut white oak cabinetry, honed quartzite island, and sunlit garden window over the sink. Try Virtual Declutter to clear everyday countertop items instantly, or switch to Warm Transitional and Scandinavian Minimal dining and counter styling—all while keeping cabinetry, appliances, and architecture completely unchanged.',
      es: 'Entramos a la Cocina de Chef y comedor diario. A partir de cuatro fotografías reales, puede inspeccionar la carpintería en roble blanco, la isla de cuarcita pulida y la ventana al jardín. Pruebe Despeje Virtual para ver las encimeras completamente libres, o alterne entre estilismo Transicional Cálido y Minimalista Escandinavo sin modificar gabinetes ni arquitectura.',
      ja: 'シェフズキッチンとダイニングエリアへ進みました。4枚の実写写真から忠実に再現されたホワイトオーク収納、クォーツァイトアイランド、庭を望むシンク上の窓をご確認いただけます。バーチャル空室でカウンターの生活感を一瞬でクリアにしたり、家具・スツールのみを北欧スタイルやトランジショナルスタイルへ着せ替えて比較できます。',
      th: 'ก้าวเข้าสู่ห้องครัวเชฟและมุมรับประทานอาหารเช้า ซึ่งสร้างจากภาพถ่ายจริง 4 มุม เผยให้เห็นตู้บิวท์อินไม้โอ๊คขาว ไอส์แลนด์หินควอตไซต์ และหน้าต่างวิวสวน ลองกดห้องเปล่าเสมือนจริงเพื่อเคลียร์ของบนเคาน์เตอร์ หรือสลับสไตล์เก้าอี้บาร์และโต๊ะอาหารแบบวอร์มทรานซิชันนัลและสแกนดิเนเวียนโดยไม่เปลี่ยนแปลงโครงสร้างครัวเดิม',
    },
    hotspots: [
      {
        id: 'portal-kitchen-to-living',
        type: 'portal',
        yawDeg: 88,
        pitchDeg: -5,
        label: 'Return to Great Room & Hearth',
        labelsByLanguage: {
          en: 'Return to Great Room & Hearth',
          es: 'Volver al Gran Salón y Chimenea',
          ja: 'グレートルームへ戻る',
          th: 'กลับสู่ห้องนั่งเล่นหลัก',
        },
        targetRoomId: 'flagship-living',
        targetEntryYawDeg: 42,
      },
      {
        id: 'feature-kitchen-island',
        type: 'feature',
        yawDeg: 0,
        pitchDeg: -8,
        label: 'Honed Quartzite Island & Rift-Cut Oak',
        labelsByLanguage: {
          en: 'Honed Quartzite Island & Rift-Cut Oak',
          es: 'Isla de Cuarcita y Roble Blanco',
          ja: 'クォーツァイト島＆オーク収納',
          th: 'ไอส์แลนด์หินควอตไซต์และไม้โอ๊คขาว',
        },
        highlightId: 'hl-kitchen-millwork',
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: 0, pitchDeg: -3, fov: 60 },
      { timeSec: 10, yawDeg: 85, pitchDeg: -2, fov: 58 },
      { timeSec: 20, yawDeg: 175, pitchDeg: -3, fov: 58 },
      { timeSec: 28, yawDeg: -90, pitchDeg: -2, fov: 60 },
      { timeSec: 34, yawDeg: 0, pitchDeg: -3, fov: 60 },
    ],
    livingExperiences: [
      {
        id: 'flagship-kitchen-private-dinner',
        category: 'entertaining',
        eventId: 'private_dinner',
        label: 'Private Chef Dinner',
        labelsByLanguage: {
          en: 'Private Chef Dinner',
          es: 'Cena con Chef Privado',
          ja: 'プライベートシェフ・ディナー',
          th: 'ดินเนอร์เชฟส่วนตัว',
        },
        summary:
          'Active culinary hosting motion clip anchored directly to the honed quartzite island and rift-cut white oak cabinetry.',
        summaryByLanguage: {
          en: 'Active culinary hosting motion clip anchored directly to the honed quartzite island and rift-cut white oak cabinetry.',
          es: 'Escena en movimiento de cena con chef alrededor de la isla de cuarcita y gabinetes de roble.',
          ja: 'クォーツァイト中央アイランドを囲むプライベートシェフ・ディナーの臨場感を動画で体感できます。',
          th: 'วิดีโอบรรยากาศดินเนอร์เชฟส่วนตัวรอบไอส์แลนด์หินควอตไซต์และตู้ไม้โอ๊คขาวของจริง',
        },
        videoUrl:
          'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/property-tours/flagship/02-kitchen/living-private-dinner.mp4',
        posterUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-kitchen']?.sourcePhotos?.N ?? null,
      },
    ],
    highlights: [
      {
        id: 'hl-kitchen-millwork',
        category: 'appliance',
        badge: 'MLS Permanent Fixtures Locked',
        targetDirection: 'N',
        targetStyle: 'vacant_declutter',
        openCompare: true,
        titleByLanguage: {
          en: 'Rift-Cut White Oak Millwork & Honed Quartzite Island',
          es: 'Carpintería de Roble Blanco e Isla de Cuarcita Pulida',
          ja: 'ホワイトオーク特注キャビネット＆クォーツァイト島型カウンター',
          th: 'ตู้ครัวไม้โอ๊คขาวและไอส์แลนด์หินควอตไซต์ขัดด้าน',
        },
        summaryByLanguage: {
          en: 'Virtual Declutter removes everyday seller countertop clutter so buyers evaluate true stone expanse and storage—without altering a single cabinet, appliance, or window.',
          es: 'El Despeje Virtual retira objetos cotidianos de la encimera para apreciar la piedra real sin alterar gabinetes ni electrodomésticos.',
          ja: 'バーチャル空室機能で生活小物を一掃し、収納や石材カウンター本来の広さを確認できます。設備変更は一切ありません。',
          th: 'โหมดห้องเปล่าเสมือนจริงช่วยเคลียร์ของใช้บนเคาน์เตอร์ให้เห็นพื้นที่หินจริง โดยไม่แก้ไขตู้หรือเครื่องใช้ไฟฟ้า',
        },
        narrationByLanguage: {
          en: { script: 'Notice how Virtual Declutter clears everyday espresso machines and personal items while keeping the quartzite island, 36-inch pro range, and oak cabinetry 100 percent unchanged.' },
          es: { script: 'Observe cómo el Despeje Virtual despeja la encimera manteniendo intactos la isla, la cocina y los gabinetes.' },
          ja: { script: 'カウンター上の生活小物だけを取り除き、アイランドやレンジ、キャビネットは実物そのまま保たれます。' },
          th: { script: 'สังเกตว่าโหมดเคลียร์ห้องจะลบของใช้ชิ้นเล็กออกโดยคงไอส์แลนด์ เตา และตู้ไม้โอ๊คเดิมไว้ครบถ้วน' },
        },
      },
    ],
  },
  {
    id: 'flagship-primary-suite',
    orderIndex: 2,
    name: 'Primary Bedroom Suite',
    roomType: 'primary_suite',
    overviewTargetDurationSec: 32,
    description:
      'Tranquil vaulted Primary Suite featuring wide-plank European white oak floors, expansive matte-black picture window onto mature live oaks, private French glass doors to the garden courtyard, and double oak doors to the en-suite spa bath.',
    wallLabels: {
      N: 'Vaulted Ceiling & Live Oak Picture Window',
      E: 'Private Courtyard French Doors & Reading Corner',
      S: 'En-Suite Spa Bath & Walk-In Closet Doors',
      W: 'Gallery Entry Wall',
    },
    narration: {
      en: 'Here in the Primary Bedroom Suite, notice the vaulted plaster ceiling, natural morning light across the European white oak floors, and private matte-black French doors stepping directly onto the limestone garden. Switch between the authentic lived-in capture, Virtual Declutter to measure the true floor space, and Modern Coastal or European Estate bedroom styling in full 360 degrees.',
      es: 'En la Suite Principal destacan el techo abovedado, la luz natural sobre los pisos de roble europeo y las puertas francesas hacia el jardín de piedra caliza. Alterne en 360 grados entre la captura real, el Despeje Virtual para evaluar las dimensiones exactas, y los estilos Costero Moderno o Residencia Europea.',
      ja: 'プライマリーベッドルームスイートでは、勾配天井の開放感、ホワイトオーク床に差し込む朝の自然光、そしてライムストーンの中庭へ直接出られるフレンチドアをご体感ください。360度ビューのまま空室確認やモダンコースタル・ヨーロピアンスタイルの家具イメージを瞬時に比較できます。',
      th: 'ภายในห้องนอนใหญ่มาสเตอร์สวีท โดดเด่นด้วยเพดานทรงสูงโปร่ง แสงแดดอ่อนยามเช้าบนพื้นไม้โอ๊คขาว และประตูกระจกคู่ที่เปิดตรงสู่สวนหินไลม์สโตน สามารถสลับดูสภาพห้องจริง ห้องเปล่าเสมือนจริง หรือลองการตกแต่งสไตล์โมเดิร์นโคสทัลและยูโรเปียนเอสเตทได้รอบทิศ 360 องศา',
    },
    hotspots: [
      {
        id: 'portal-primary-to-courtyard',
        type: 'portal',
        yawDeg: 108,
        pitchDeg: -5,
        label: 'French Doors to Limestone Courtyard',
        labelsByLanguage: {
          en: 'French Doors to Limestone Courtyard',
          es: 'Puertas al Patio de Piedra Caliza',
          ja: '中庭へのフレンチドア',
          th: 'ประตูกระจกคู่สู่ลานสวน',
        },
        targetRoomId: 'flagship-courtyard',
        targetEntryYawDeg: -15,
      },
      {
        id: 'portal-primary-to-living',
        type: 'portal',
        yawDeg: -61,
        pitchDeg: -5,
        label: 'Return to Great Room',
        labelsByLanguage: {
          en: 'Return to Great Room',
          es: 'Volver al Gran Salón',
          ja: 'グレートルームへ戻る',
          th: 'กลับสู่ห้องนั่งเล่นหลัก',
        },
        targetRoomId: 'flagship-living',
        targetEntryYawDeg: -22,
      },
      {
        id: 'feature-primary-vault',
        type: 'feature',
        yawDeg: 58,
        pitchDeg: 4,
        label: 'Vaulted Ridge Beam & Oak Views',
        labelsByLanguage: {
          en: 'Vaulted Ridge Beam & Oak Views',
          es: 'Viga Abovedada y Vista a los Robles',
          ja: '勾配天井梁とオーク樹の眺望',
          th: 'คานเพดานสูงและวิวต้นโอ๊ค',
        },
        highlightId: 'hl-primary-sanctuary',
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: 6, pitchDeg: -2, fov: 60 },
      { timeSec: 10, yawDeg: 88, pitchDeg: -2, fov: 58 },
      { timeSec: 20, yawDeg: 175, pitchDeg: -2, fov: 58 },
      { timeSec: 28, yawDeg: -85, pitchDeg: -2, fov: 60 },
      { timeSec: 32, yawDeg: 0, pitchDeg: -2, fov: 60 },
    ],
    highlights: [
      {
        id: 'hl-primary-sanctuary',
        category: 'architecture',
        badge: 'Private Garden Access',
        targetDirection: 'E',
        targetStyle: 'modern_coastal',
        openCompare: true,
        titleByLanguage: {
          en: 'Vaulted Primary Sanctuary & Private Courtyard French Doors',
          es: 'Suite Abovedada con Puertas Francesas al Jardín Privado',
          ja: '勾配天井の主寝室＆中庭へ続く専用フレンチドア',
          th: 'มาสเตอร์สวีทเพดานสูงพร้อมประตูสวนส่วนตัว',
        },
        summaryByLanguage: {
          en: 'Compare seller-occupied As-Is rooms directly against empty Virtual Declutter and designer bedroom furnishings without shifting window sightlines or French doors.',
          es: 'Compare la habitación real ocupada con el Despeje Virtual y estilos de dormitorio manteniendo exactas ventanas y puertas.',
          ja: '居住中の実写から空室確認、さらにデザイナー家具配置まで窓外の景色を保ったまま比較できます。',
          th: 'เปรียบเทียบห้องจริง ห้องเปล่าเสมือนจริง และสไตล์ห้องนอนหรูได้โดยไม่เปลี่ยนตำแหน่งหน้าต่างและประตูสวน',
        },
        narrationByLanguage: {
          en: { script: 'Drag the live 360-degree Before and After curtain across the king bed wall to compare the authentic lived-in bedroom directly against empty floors or tailored staging.' },
          es: { script: 'Deslice el divisor Antes y Después en 360 grados para comparar la captura real con el cuarto vacío o amueblado.' },
          ja: { script: '360度画面上のビフォー・アフター境界をドラッグし、実写と空室・家具配置を直感的に見比べられます。' },
          th: { script: 'ลากม่านเปรียบเทียบก่อนและหลังบนภาพ 360 องศา เพื่อเทียบห้องจริงกับห้องเปล่าหรือสไตล์ที่ต้องการได้ทันที' },
        },
      },
    ],
  },
  {
    id: 'flagship-courtyard',
    orderIndex: 3,
    name: 'Limestone Courtyard & Covered Loggia',
    roomType: 'backyard_pool',
    overviewTargetDurationSec: 32,
    description:
      'Indoor-outdoor covered cedar-beam loggia paved in honed pale limestone overlooking mature California live oaks, serene private lawn, and the residence rear architectural elevation with matte-black glass sliders back into the Great Room.',
    wallLabels: {
      N: 'Covered Cedar Loggia & Mature Live Oak Lawn',
      E: 'Stone Garden Wall & Primary Suite Patio Path',
      S: 'Residence Rear Glass Sliders & Great Room Elevation',
      W: 'Outdoor Kitchen Counter & Side Garden',
    },
    narration: {
      en: 'Stepping outside onto the covered cedar-beam loggia and limestone courtyard, you experience seamless indoor-outdoor California living framed by mature live oaks. Orbit 360 degrees to inspect the residence elevation, built-in barbecue counter, and garden privacy—then preview Coastal Outdoor Lounge or Mediterranean Golden-Hour styling before tapping the glass sliders to step back inside the Great Room.',
      es: 'Al salir a la galería cubierta con vigas de cedro y patio de piedra caliza, disfrutará la vida interior-exterior rodeada de robles maduros. Gire 360 grados para observar la fachada, la parrilla integrada y la privacidad del jardín, o visualice el lounge costero y la terraza mediterránea al atardecer.',
      ja: 'シダー材の梁が美しい屋根付きロッジアとライムストーンの中庭へ出ると、成熟したオーク樹に包まれた穏やかなインドア・アウトドア空間が広がります。360度見回して建物外観やビルトインBBQを確認し、コースタルラウンジや夕暮れの地中海テラス演出もお楽しみください。',
      th: 'ก้าวออกสู่เฉลียงไม้ซีดาร์และลานหินไลม์สโตนกลางแจ้งที่โอบล้อมด้วยต้นโอ๊คใหญ่ มอบการใช้ชีวิตที่เชื่อมต่อระหว่างภายในและภายนอกอย่างลงตัว หมุนชมรอบทิศ 360 องศาเพื่อดูตัวบ้าน มุมบาร์บีคิวบิวท์อิน และความเป็นส่วนตัวของสวน พร้อมทดลองสไตล์การตกแต่งเอาท์ดอร์ได้ทันที',
    },
    hotspots: [
      {
        id: 'portal-courtyard-to-living',
        type: 'portal',
        yawDeg: 180,
        pitchDeg: -4,
        label: 'Step Inside: Great Room & Hearth',
        labelsByLanguage: {
          en: 'Step Inside: Great Room & Hearth',
          es: 'Entrar: Gran Salón y Chimenea',
          ja: '室内へ：グレートルーム',
          th: 'เข้าสู่ห้องนั่งเล่นหลัก',
        },
        targetRoomId: 'flagship-living',
        targetEntryYawDeg: 72,
      },
      {
        id: 'portal-courtyard-to-primary',
        type: 'portal',
        yawDeg: 72,
        pitchDeg: -5,
        label: 'Enter Primary Suite French Doors',
        labelsByLanguage: {
          en: 'Enter Primary Suite French Doors',
          es: 'Entrar a la Suite Principal',
          ja: '主寝室フレンチドアへ',
          th: 'เข้าสู่ห้องนอนใหญ่มาสเตอร์สวีท',
        },
        targetRoomId: 'flagship-primary-suite',
        targetEntryYawDeg: -10,
      },
      {
        id: 'feature-courtyard-loggia',
        type: 'feature',
        yawDeg: -2,
        pitchDeg: 8,
        label: 'Cedar Loggia & Mature Live Oaks',
        labelsByLanguage: {
          en: 'Cedar Loggia & Mature Live Oaks',
          es: 'Galería de Cedro y Robles Maduros',
          ja: 'シダーロッジアと成熟オーク樹',
          th: 'เฉลียงไม้ซีดาร์และต้นโอ๊คใหญ่',
        },
        highlightId: 'hl-courtyard-indoor-outdoor',
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: 0, pitchDeg: -2, fov: 60 },
      { timeSec: 10, yawDeg: 90, pitchDeg: -2, fov: 58 },
      { timeSec: 20, yawDeg: 180, pitchDeg: -2, fov: 58 },
      { timeSec: 28, yawDeg: -88, pitchDeg: -3, fov: 58 },
      { timeSec: 32, yawDeg: 0, pitchDeg: -2, fov: 60 },
    ],
    livingExperiences: [
      {
        id: 'flagship-courtyard-private-enjoyment',
        category: 'private_enjoyment',
        label: 'Private Morning Enjoyment',
        labelsByLanguage: {
          en: 'Private Morning Enjoyment',
          es: 'Mañana Privada en el Jardín',
          ja: '中庭での静かな朝のひととき',
          th: 'พักผ่อนส่วนตัวท่ามกลางสวนโอ๊ค',
        },
        summary:
          'Tranquil private enjoyment vignette beneath the western red cedar loggia framed by mature California live oaks.',
        summaryByLanguage: {
          en: 'Tranquil private enjoyment vignette beneath the western red cedar loggia framed by mature California live oaks.',
          es: 'Momento tranquilo por la mañana bajo la galería de cedro rodeada de robles maduros.',
          ja: '成熟したオーク樹とシダー屋根の下で過ごす穏やかなプライベートタイムを動画で体感できます。',
          th: 'ภาพเคลื่อนไหวบรรยากาศพักผ่อนเงียบสงบใต้เฉลียงไม้ซีดาร์และร่มเงาต้นโอ๊คใหญ่',
        },
        videoUrl:
          'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/property-tours/flagship/04-courtyard/living-private-enjoyment.mp4',
        posterUrl: FLAGSHIP_SHOWCASE_MANIFEST.rooms['flagship-courtyard']?.sourcePhotos?.N ?? null,
      },
    ],
    highlights: [
      {
        id: 'hl-courtyard-indoor-outdoor',
        category: 'feature',
        badge: 'Indoor-Outdoor Living',
        targetDirection: 'N',
        targetStyle: 'modern_coastal',
        openCompare: true,
        titleByLanguage: {
          en: 'Western Red Cedar Loggia, Built-In Grill & Live Oak Privacy',
          es: 'Galería de Cedro Rojo, Parrilla Integrada y Privacidad Natural',
          ja: 'レッドシダー庇のロッジア＆ビルトインBBQと成熟オークの庭',
          th: 'เฉลียงไม้ซีดาร์ มุมบาร์บีคิวบิวท์อิน และสวนต้นโอ๊คส่วนตัว',
        },
        summaryByLanguage: {
          en: 'Honed pale limestone pavers extend flush from the Great Room sliders beneath a deep cedar overhang—visualize resort teak lounge furniture or golden-hour al-fresco dining.',
          es: 'Losas de piedra caliza pulida conectan sin desnivel desde el Gran Salón bajo el techo de cedro.',
          ja: 'ライムストーン敷きのテラスがグレートルームからフラットに繋がり、四季折々の屋外ダイニングを楽しめます。',
          th: 'พื้นหินไลม์สโตนเชื่อมต่อระดับเดียวกับห้องนั่งเล่นใต้ชายคาไม้ซีดาร์ รองรับการพักผ่อนและดินเนอร์กลางแจ้งตลอดปี',
        },
        narrationByLanguage: {
          en: { script: 'Toggle between the authentic everyday patio furniture and Coastal Outdoor Lounge or Mediterranean Golden-Hour terrace styling while keeping the cedar ceiling, limestone pavers, and mature live oaks 100 percent unchanged.' },
          es: { script: 'Alterne entre el mobiliario real del patio y el lounge costero o terraza mediterránea manteniendo intactos el techo de cedro y los robles.' },
          ja: { script: '既存のパティオ家具からチーク材ラウンジや夕暮れテラス演出まで、屋根や石畳、オーク樹を一切変えずに比較できます。' },
          th: { script: 'สลับดูชุดเฟอร์นิเจอร์เดิมกับโซฟาไม้สักเอาท์ดอร์หรือบรรยากาศดินเนอร์ยามเย็นได้โดยคงโครงสร้างเฉลียงและต้นไม้เดิมทั้งหมด' },
        },
      },
      {
        id: 'hl-flagship-community-foothills',
        category: 'neighborhood',
        badge: 'Community & Schools',
        targetDirection: 'N',
        targetStyle: 'as_is',
        titleByLanguage: {
          en: 'Santa Barbara Foothills Trails, Top Schools & Coastal Village',
          es: 'Senderos de Santa Barbara, Escuelas Destacadas y Zona Costera',
          ja: 'サンタバーバラ山麓トレイル・名門学区＆沿岸ビレッジ',
          th: 'ชุมชนซานตาบาร์บารา เส้นทางธรรมชาติ โรงเรียนชั้นนำ และชายฝั่ง',
        },
        summaryByLanguage: {
          en: 'Set on a quiet 0.42-acre oak-shaded lane just 8 minutes from Mission Canyon trails, acclaimed Santa Barbara schools, and Upper State / Montecito dining.',
          es: 'En una calle tranquila rodeada de robles a 8 minutos de senderos, escuelas reconocidas y gastronomía de Montecito.',
          ja: 'オーク並木の静かな立地にあり、ハイキングコース、評判の高い学区、モンテシートのダイニングへも車で8分です。',
          th: 'ตั้งอยู่ในซอยสงบร่มรื่นด้วยต้นโอ๊ค เพียง 8 นาทีถึงเส้นทางธรรมชาติ โรงเรียนชื่อดัง และย่านร้านอาหารริมชายฝั่ง',
        },
        narrationByLanguage: {
          en: { script: 'Beyond the garden wall lies one of Santa Barbara’s most cherished foothill enclaves—minutes from coastal beaches, hiking trails, acclaimed schools, and village dining.' },
          es: { script: 'Más allá del jardín se encuentra una de las zonas más valoradas de Santa Barbara, a minutos de playas, senderos y colegios.' },
          ja: { script: '庭の先にはサンタバーバラ有数の静かな丘陵住宅地が広がり、ビーチやトレイル、名門校へもすぐの距離です。' },
          th: { script: 'ถัดจากสวนส่วนตัวออกไปคือย่านเชิงเขาอันเงียบสงบของซานตาบาร์บารา ใกล้ชายหาด เส้นทางเดินป่า และโรงเรียนชั้นนำ' },
        },
      },
    ],
  },
]

const FLAGSHIP_DECOR_LABELS_BY_NAME: Record<string, Partial<Record<PropertyLanguageCode, string>>> = {
  'Real Room (As-Is)': {
    en: 'Real Room (As-Is)',
    es: 'Habitación Real (Tal Cual)',
    ja: '実写ルーム（現状）',
    th: 'ห้องจริง (สภาพเดิม)',
  },
  'Virtual Declutter (Empty)': {
    en: 'Virtual Declutter (Empty)',
    es: 'Despeje Virtual (Vacío)',
    ja: 'バーチャル空室（整理済）',
    th: 'ห้องเปล่าเสมือนจริง',
  },
  'Coastal Outdoor Lounge': {
    en: 'Coastal Outdoor Lounge',
    es: 'Lounge Costero Exterior',
    ja: 'コースタル・屋外ラウンジ',
    th: 'เลานจ์กลางแจ้งสไตล์โคสทัล',
  },
  'Mediterranean Golden Hour': {
    en: 'Mediterranean Golden Hour',
    es: 'Terraza Mediterránea al Atardecer',
    ja: '地中海・ゴールデンアワー',
    th: 'เมดิเตอร์เรเนียนแสงเย็นสีทอง',
  },
}

function buildRoomFromManifest(
  cfg: FlagshipRoomConfig,
  manifestRoom: FlagshipManifestRoomEntry | undefined,
  generatedAt: string
): PropertyRoom {
  const sourcePhotos = manifestRoom?.sourcePhotos
  const asIsMasterUrl = manifestRoom?.asIsMasterUrl ?? null

  const decorLayers = (manifestRoom?.decorLayers ?? []).map((layer) => ({
    id: layer.id,
    style: layer.style,
    lighting: layer.lighting,
    tier: layer.tier,
    label: layer.label,
    labelsByLanguage: FLAGSHIP_DECOR_LABELS_BY_NAME[layer.label],
    panoramaUrl: layer.panoramaUrl,
    seamHealed: layer.seamHealed,
    seamL1Delta: layer.seamL1Delta,
    isVirtuallyModified: layer.style !== 'as_is',
    disclosureLabel: layer.disclosureLabel,
    generatedAt,
  }))

  const narrationByLanguage: Partial<Record<PropertyLanguageCode, PropertyRoomLocalizedTrack>> = {
    en: { script: cfg.narration.en, audioUrl: manifestRoom?.narrationAudio?.en ?? null },
    es: { script: cfg.narration.es, audioUrl: manifestRoom?.narrationAudio?.es ?? null },
    ja: { script: cfg.narration.ja, audioUrl: manifestRoom?.narrationAudio?.ja ?? null },
    th: { script: cfg.narration.th, audioUrl: manifestRoom?.narrationAudio?.th ?? null },
  }

  // Filter hotspots so portals only point to rooms that are present in the built manifest
  const availableRoomIds = new Set(Object.keys(FLAGSHIP_SHOWCASE_MANIFEST.rooms))
  const activeHotspots = cfg.hotspots.filter(
    (h) => h.type !== 'portal' || !h.targetRoomId || availableRoomIds.has(h.targetRoomId)
  )

  const perspectives = COMPASS_DIRECTIONS.reduce(
    (acc, dir) => {
      const origUrl = sourcePhotos?.[dir] ?? null
      acc[dir] = {
        direction: dir,
        label: cfg.wallLabels[dir],
        originalImageUrl: origUrl,
        variants: [],
      }
      return acc
    },
    {} as PropertyRoom['perspectives']
  )

  return {
    id: cfg.id,
    name: cfg.name,
    roomType: cfg.roomType,
    orderIndex: cfg.orderIndex,
    description: cfg.description,
    overviewTargetDurationSec: cfg.overviewTargetDurationSec,
    renovationEstimateUsd: null,
    anchorDirection: 'N',
    panorama360Url: asIsMasterUrl,
    narrationScript: cfg.narration.en,
    narrationAudioUrl: manifestRoom?.narrationAudio?.en ?? null,
    narrationByLanguage,
    highlights: cfg.highlights,
    perspectives,
    room360: asIsMasterUrl
      ? {
          captureMode: 'four_photo_nb3',
          asIsMasterUrl,
          asIsApprovedAt: generatedAt,
          seamHealed: manifestRoom?.seamHealed ?? true,
          seamL1Delta: manifestRoom?.seamL1Delta ?? null,
          architecturalLedger: manifestRoom?.architecturalLedger ?? null,
          decorLayers,
          hotspots: activeHotspots,
          tourKeyframes: cfg.tourKeyframes,
          livingExperiences: cfg.livingExperiences ?? [],
        }
      : undefined,
  }
}

export function buildFlagshipShowcaseRooms(): PropertyRoom[] {
  const generatedAt = FLAGSHIP_SHOWCASE_MANIFEST.generatedAt || new Date().toISOString()
  return FLAGSHIP_ROOM_CONFIGS.filter((cfg) => Boolean(FLAGSHIP_SHOWCASE_MANIFEST.rooms[cfg.id])).map(
    (cfg) => buildRoomFromManifest(cfg, FLAGSHIP_SHOWCASE_MANIFEST.rooms[cfg.id], generatedAt)
  )
}

export function buildFlagshipShowcaseTourDTO(slug: string = 'flagship'): PropertyTourDTO {
  const generatedAt = FLAGSHIP_SHOWCASE_MANIFEST.generatedAt || new Date().toISOString()
  const rooms = buildFlagshipShowcaseRooms()

  // Derive exact union of available styles from the built 360° decor layers
  const styleSet = new Set<PropertyStyleId>(['as_is'])
  for (const room of rooms) {
    for (const layer of room.room360?.decorLayers ?? []) {
      styleSet.add(layer.style)
    }
  }

  return {
    id: 'public-flagship-willow-creek-2840',
    userId: 'public-demo',
    producerProfileId: null,
    slug,
    title: '2840 Willow Creek Terrace — Modern Architectural Residence',
    propertyAddress: '2840 Willow Creek Terrace, Santa Barbara, CA 93105',
    propertySpecs: {
      currency: 'USD',
      priceAmount: 2450000,
      priceUsd: 2450000,
      beds: 4,
      baths: 3.5,
      sqft: 3680,
      areaSqm: 342,
      lotSize: '1,700 m² (0.42 Acres)',
      yearBuilt: 2019,
      listingRef: 'SB-26-2840WC',
      mlsNumber: '26-2840WC',
      tenure: 'Fee Simple',
      propertyType: 'Single-Story Architectural Residence',
      deliveryMode: 'stills_audio',
      complianceMode: 'mls_strict',
      hoaMonthlyUsd: 0,
      propertyTaxAnnualUsd: 26400,
      parkingSummary: '2-Car Attached EV-Ready Garage + Private Motor Court',
      petPolicy: 'Fenced Live-Oak Garden & Courtyard · No HOA Pet Restrictions',
      rentalPolicy: 'Single-Family Fee Simple Residence (Standard SB Municipal Rules)',
      floorPlan: FLAGSHIP_SHOWCASE_FLOOR_PLAN,
      neighborhoodProfile: FLAGSHIP_NEIGHBORHOOD_PROFILE,
    },
    status: 'published',
    hostingTier: 'standard',
    deliveryMode: 'stills_audio',
    monthlyHostingCredits: 150,
    publishedAt: generatedAt,
    hostingRenewedAt: generatedAt,
    branding: {
      agencyName: 'Oak & Stone Architectural Realty',
      logoUrl: null,
      primaryColor: '#06b6d4',
      agentName: 'Claire Bennett',
      agentTitle: 'Architectural Listing Specialist · CA DRE #02084192',
      agentEmail: 'claire@oakandstonerealty.example',
      agentPhone: '+1 (805) 555-0148',
      agentWhatsapp: '+18055550148',
      agentPhotoUrl: null,
      ctaLabel: 'Request Private Showing',
      ctaUrl: null,
      hideSceneFlowBranding: false,
      disclosureText:
        'True-Space 360° Reality-First Capture · Virtual Staging Alters Removable Decor Only (CA AB 723 / MLS Compliant)',
    },
    defaultRoomId: rooms[0]?.id ?? 'flagship-living',
    availableStyles: Array.from(styleSet),
    availableLighting: ['daylight', 'golden_hour'],
    availableLifestyles: ['architectural', 'quiet_morning'],
    availableEvents: ['none'],
    availableAdditions: ['none'],
    availableLanguages: [...ALL_PROPERTY_LANGUAGE_CODES],
    musicTracks: [
      {
        id: 'coastal_ambient',
        label: 'Foothills Acoustic',
        mood: 'Warm daytime architectural guitar & light organic texture',
        audioUrl: getDemoMediaUrl('music-coastal-ambient.mp3'),
      },
      {
        id: 'morning_zen',
        label: 'Morning Zen',
        mood: 'Calm minimalist piano & soft cello harmonics',
        audioUrl: getDemoMediaUrl('music-morning-zen.mp3'),
      },
      {
        id: 'twilight_lounge',
        label: 'Golden Hour Lounge',
        mood: 'Warm late-afternoon piano & subtle Rhodes chords',
        audioUrl: getDemoMediaUrl('music-twilight-lounge.mp3'),
      },
    ],
    rooms,
    viewCount: 312,
    leadCount: 9,
    totalGenerationCredits: 220,
    createdAt: generatedAt,
    updatedAt: generatedAt,
  }
}
