/**
 * Accessible $185K 4-Room Urban Condo True-Space 360° Showcase
 * "412 Maple Grove Ave #304 — Sunlit 2-Bedroom Urban Condo (Columbus, OH 43215)"
 *
 * Built with the exact same zero-LiDAR 4-photo True-Space 360° pipeline as luxury estates,
 * proving that 360° interactive tours + Virtual Declutter & Staging are accessible for every
 * property seller starting around 520 SceneCredits (~$5.20 compute).
 */

import { CONDO_SHOWCASE_MANIFEST, type CondoManifestRoomEntry } from './condoMediaManifest'
import { getDemoMediaUrl } from './demoMediaUrls'
import { CONDO_NEIGHBORHOOD_PROFILE, CONDO_SHOWCASE_FLOOR_PLAN } from './floorPlanEngine'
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

export const CONDO_TOUR_SLUGS = ['condo', 'maple-grove-condo', 'condo-starter'] as const

export function isCondoTourSlug(slug: string): boolean {
  const normalized = (slug || '').trim().toLowerCase()
  return (CONDO_TOUR_SLUGS as readonly string[]).includes(normalized)
}

interface CondoRoomConfig {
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

const CONDO_ROOM_CONFIGS: CondoRoomConfig[] = [
  {
    id: 'condo-living',
    orderIndex: 0,
    name: 'Open Living Room & Dining Alcove',
    roomType: 'living',
    overviewTargetDurationSec: 32,
    description:
      'Sun-filled open-concept third-floor condo living area with honey-light engineered oak floors, south-facing white vinyl windows with blinds, sliding glass door to the private covered balcony, and open breakfast-bar pass-through to the kitchen.',
    wallLabels: {
      N: 'South Windows & Sliding Door to Balcony',
      E: 'Media Wall & Hallway to Primary Bedroom',
      S: 'Entry Coat Closet & Compact Dining Alcove',
      W: 'Open Breakfast Bar & Updated Kitchen',
    },
    narration: {
      en: 'Welcome to 412 Maple Grove Avenue, Unit 304—listed at 185 thousand dollars. You are standing inside the sunlit open living room in verified As-Is 360-degree capture, built from four ordinary smartphone photos in minutes. Notice the engineered oak floors, south-facing windows, and sliding door to the private balcony. Tap Virtual Declutter below to see the true floor plan empty, or preview Bright Modern Condo staging with the live Before and After curtain.',
      es: 'Bienvenidos a 412 Maple Grove Avenue, Unidad 304, en 185 mil dólares. Está dentro de la luminosa sala abierta en captura real 360 grados creada con solo cuatro fotos de teléfono. Observe los pisos de roble y la salida al balcón privado. Pruebe Despeje Virtual o el estilo Moderno en la barra inferior y deslice el comparador Antes y Después.',
      ja: '18万5千ドルの都市型2ベッドルームコンドミニアム、412メイプルグローブ通り304号室へようこそ。スマートフォン写真4枚から構築された実在そのままの360度リビングルームです。下のバーからバーチャル空室やモダンな家具配置を瞬時に比較できます。',
      th: 'ยินดีต้อนรับสู่คอนโด 2 ห้องนอนราคาเข้าถึงง่าย 185,000 ดอลลาร์ ที่ 412 เมเปิล โกรฟ ยูนิต 304 ห้องนั่งเล่น 360 องศานี้สร้างจากภาพถ่ายสมาร์ทโฟนเพียง 4 ภาพ ลองกดปุ่มห้องเปล่าเสมือนจริงหรือสไตล์คอนโดโมเดิร์นด้านล่างเพื่อเปรียบเทียบก่อนและหลังได้ทันที',
    },
    hotspots: [
      {
        id: 'portal-condo-living-to-balcony',
        type: 'portal',
        yawDeg: -22,
        pitchDeg: -4,
        label: 'Step Out: Private Covered Balcony',
        labelsByLanguage: {
          en: 'Step Out: Private Covered Balcony',
          es: 'Salir: Balcón Privado Cubierto',
          ja: '外へ出る：専用バルコニー',
          th: 'ออกสู่ระเบียงส่วนตัว',
        },
        targetRoomId: 'condo-balcony',
        targetEntryYawDeg: 0,
      },
      {
        id: 'portal-condo-living-to-kitchen',
        type: 'portal',
        yawDeg: -82,
        pitchDeg: -4,
        label: 'Walk Into Updated Quartz Kitchen',
        labelsByLanguage: {
          en: 'Walk Into Updated Quartz Kitchen',
          es: 'Entrar a la Cocina de Cuarzo',
          ja: 'クォーツキッチンへ移動',
          th: 'เดินเข้าห้องครัวหินควอตซ์',
        },
        targetRoomId: 'condo-kitchen',
        targetEntryYawDeg: 0,
      },
      {
        id: 'portal-condo-living-to-primary',
        type: 'portal',
        yawDeg: 112,
        pitchDeg: -4,
        label: 'Hallway to Primary Bedroom',
        labelsByLanguage: {
          en: 'Hallway to Primary Bedroom',
          es: 'Pasillo al Dormitorio Principal',
          ja: '主寝室へ移動',
          th: 'ทางเดินไปห้องนอนหลัก',
        },
        targetRoomId: 'condo-primary',
        targetEntryYawDeg: 0,
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: 0, pitchDeg: -3, fov: 60 },
      { timeSec: 8, yawDeg: 85, pitchDeg: -2, fov: 58 },
      { timeSec: 16, yawDeg: 175, pitchDeg: -3, fov: 58 },
      { timeSec: 24, yawDeg: -85, pitchDeg: -3, fov: 58 },
      { timeSec: 32, yawDeg: 0, pitchDeg: -3, fov: 60 },
    ],
    livingExperiences: [
      {
        id: 'condo-living-family-evening',
        category: 'family',
        eventId: 'family_gathering',
        label: 'Weekend Living Motion',
        labelsByLanguage: {
          en: 'Weekend Living Motion',
          es: 'Vida de Fin de Semana',
          ja: '週末のリビング体験',
          th: 'บรรยากาศพักผ่อนวันหยุด',
        },
        summary:
          'Active motion vignette grounded to the exact condo living room showing warm everyday relaxation by the sunlit balcony slider.',
        summaryByLanguage: {
          en: 'Active motion vignette grounded to the exact condo living room showing warm everyday relaxation by the sunlit balcony slider.',
          es: 'Video de vida real basado en esta misma sala mostrando una tarde cálida junto al balcón.',
          ja: '実在のリビング構造のまま、日当たりの良いバルコニー前でくつろぐ日常の暮らしを動画で体感できます。',
          th: 'วิดีโอบรรยากาศการใช้ชีวิตจริงในห้องนั่งเล่นเดียวกัน เผยความอบอุ่นริมประตูกระจกระเบียงรับแสงธรรมชาติ',
        },
        videoUrl:
          'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/property-tours/condo/01-living/living-family-evening.mp4',
        posterUrl: CONDO_SHOWCASE_MANIFEST.rooms['condo-living']?.sourcePhotos?.N ?? null,
      },
    ],
    highlights: [
      {
        id: 'hl-condo-living-open-plan',
        category: 'architecture',
        badge: '520 cr (~$5.20) Full Condo Tour',
        targetDirection: 'N',
        targetStyle: 'vacant_declutter',
        openCompare: true,
        titleByLanguage: {
          en: 'Open-Concept Living & South Daylight — Zero LiDAR Rig',
          es: 'Sala Abierta y Luz Natural — Sin Equipo LiDAR',
          ja: '自然光あふれるオープンリビング＆バーチャル空室',
          th: 'ห้องนั่งเล่นเปิดโปร่งรับแสงธรรมชาติ — ไม่ต้องใช้กล้อง LiDAR',
        },
        summaryByLanguage: {
          en: 'Built from 4 ordinary smartphone photos in minutes. Drag the live 360° Before/After curtain to compare seller furniture directly against uncluttered floors.',
          es: 'Creado en minutos con 4 fotos de teléfono. Compare la habitación real con el despeje virtual en 360 grados.',
          ja: 'スマートフォン写真4枚から数分で構築。360度スライダーで実写と空室・家具配置を比較できます。',
          th: 'สร้างจากภาพถ่ายสมาร์ทโฟน 4 ภาพในไม่กี่นาที ลากสไลเดอร์ 360 องศาเปรียบเทียบห้องจริงกับห้องเปล่าได้ทันที',
        },
        narrationByLanguage: {
          en: {
            script:
              'Drag the live 360-degree curtain to compare everyday seller furniture directly against empty oak floors or modern condo staging while keeping walls and windows locked.',
          },
          es: {
            script:
              'Deslice el divisor 360 grados para comparar los muebles reales con el cuarto vacío o decorado manteniendo intactas paredes y ventanas.',
          },
          ja: {
            script:
              '360度スライダーをドラッグして、壁や窓を一切変えずに実写家具と空室・ステージングを比較できます。',
          },
          th: {
            script:
              'ลากสไลเดอร์ 360 องศาเพื่อเทียบเฟอร์นิเจอร์เดิมกับห้องเปล่าหรือสไตล์คอนโดโมเดิร์นโดยไม่เปลี่ยนผนังและหน้าต่าง',
          },
        },
      },
    ],
  },
  {
    id: 'condo-kitchen',
    orderIndex: 1,
    name: 'Updated Quartz Kitchen & Bar',
    roomType: 'kitchen',
    overviewTargetDurationSec: 28,
    description:
      'Efficient, move-in-ready condo kitchen with white shaker cabinets, light grey-veined quartz countertops, white subway tile backsplash, stainless steel appliances, and open breakfast-bar peninsula connecting to the living room.',
    wallLabels: {
      N: 'Stainless Range, White Shaker Cabinets & Quartz',
      E: 'Breakfast Bar Pass-Through to Living Room',
      S: 'Stainless Refrigerator & Pantry Wall',
      W: 'Double Sink, Dishwasher & Countertop Prep Zone',
    },
    narration: {
      en: 'Step into the updated condo kitchen. Even in a compact floor plan, eye-level 360-degree capture lets buyers inspect every inch of the white shaker cabinetry, quartz countertops, subway tile backsplash, and stainless steel appliances. Toggle Virtual Declutter to clear everyday coffee makers and dish racks in one tap, or preview clean Scandinavian styling.',
      es: 'Entre a la cocina renovada del condominio. La vista 360 a la altura de los ojos muestra con claridad los gabinetes blancos, encimeras de cuarzo y electrodomésticos de acero inoxidable. Use Despeje Virtual para despejar la encimera al instante.',
      ja: 'アップデートされたコンドミニアムのキッチンです。白いシェーカーキャビネット、クォーツ天板、ステンレス製家電をリアルな目線高さの360度で確認できます。バーチャル空室で生活小物を一瞬でクリアにできます。',
      th: 'ก้าวเข้าสู่ห้องครัวคอนโดปรับปรุงใหม่ มุมมอง 360 องศาระดับสายตาเผยให้เห็นตู้สีขาว ท็อปหินควอตซ์ และเครื่องใช้ไฟฟ้าสแตนเลสอย่างชัดเจน แตะห้องเปล่าเสมือนจริงเพื่อเคลียร์ของใช้บนเคาน์เตอร์ได้ในคลิกเดียว',
    },
    hotspots: [
      {
        id: 'portal-condo-kitchen-to-living',
        type: 'portal',
        yawDeg: 86,
        pitchDeg: -4,
        label: 'Return to Living Room & Balcony',
        labelsByLanguage: {
          en: 'Return to Living Room & Balcony',
          es: 'Volver a la Sala y Balcón',
          ja: 'リビング・バルコニーへ戻る',
          th: 'กลับสู่ห้องนั่งเล่นและระเบียง',
        },
        targetRoomId: 'condo-living',
        targetEntryYawDeg: 20,
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: 0, pitchDeg: -3, fov: 60 },
      { timeSec: 7, yawDeg: 88, pitchDeg: -2, fov: 58 },
      { timeSec: 15, yawDeg: 180, pitchDeg: -3, fov: 58 },
      { timeSec: 22, yawDeg: -88, pitchDeg: -3, fov: 58 },
      { timeSec: 28, yawDeg: 0, pitchDeg: -3, fov: 60 },
    ],
    highlights: [
      {
        id: 'hl-condo-kitchen-quartz',
        category: 'appliance',
        badge: 'MLS Fixtures 100% Locked',
        targetDirection: 'N',
        targetStyle: 'vacant_declutter',
        openCompare: true,
        titleByLanguage: {
          en: 'White Shaker Cabinets, Quartz Counters & Stainless Suite',
          es: 'Gabinetes Blancos, Encimeras de Cuarzo y Acero Inoxidable',
          ja: '白シェーカーキャビネット＆クォーツ天板・ステンレス家電',
          th: 'ตู้ครัวสีขาว ท็อปหินควอตซ์ และชุดเครื่องใช้ไฟฟ้าสแตนเลส',
        },
        summaryByLanguage: {
          en: 'Virtual Declutter removes everyday countertop clutter so condo buyers evaluate true prep space and permanent finishes without altering a single cabinet.',
          es: 'El Despeje Virtual despeja la encimera manteniendo intactos gabinetes y electrodomésticos.',
          ja: 'カウンターの生活小物だけを取り除き、収納と作業スペース本来の広さを確認できます。',
          th: 'โหมดห้องเปล่าเสมือนจริงช่วยเคลียร์ของใช้บนเคาน์เตอร์โดยคงตู้และเครื่องใช้ไฟฟ้าเดิม 100%',
        },
        narrationByLanguage: {
          en: {
            script:
              'Virtual Declutter clears everyday appliances and dishes while keeping the quartz countertops, subway tile backsplash, and stainless range completely untouched.',
          },
          es: {
            script:
              'El Despeje Virtual retira pequeños electrodomésticos manteniendo intactos el cuarzo, el azulejo y los gabinetes.',
          },
          ja: {
            script:
              'バーチャル空室で調理小物だけを取り除き、クォーツ天板やキャビネットは実物そのまま保たれます。',
          },
          th: {
            script:
              'โหมดห้องเปล่าเสมือนจริงช่วยเคลียร์เครื่องใช้บนเคาน์เตอร์โดยคงหินควอตซ์และตู้ครัวเดิมไว้ทั้งหมด',
          },
        },
      },
    ],
  },
  {
    id: 'condo-primary',
    orderIndex: 2,
    name: 'Primary Bedroom & En-Suite',
    roomType: 'primary_suite',
    overviewTargetDurationSec: 28,
    description:
      'Comfortable 12×13 third-floor primary bedroom with soft neutral carpeting, sunny double vinyl window overlooking neighborhood trees, walk-in closet, and private tiled en-suite bathroom entry.',
    wallLabels: {
      N: 'Queen Bed Wall & Sunny Neighborhood Window',
      E: 'En-Suite Bath & Walk-In Closet Doors',
      S: 'Dresser Wall & Hallway Entry Door',
      W: 'Quiet Accent Wall & Reading Nook',
    },
    narration: {
      en: 'Here in the primary bedroom suite, buyers can gauge true queen-bed clearance, natural window light, and direct access to both the walk-in closet and private en-suite bath. Switch between the real lived-in capture, Virtual Declutter to measure empty floor space, and Warm Transitional staging with architecture locked 1 to 1.',
      es: 'En el dormitorio principal, los compradores pueden evaluar el espacio real, la luz natural de la ventana y el acceso directo al baño privado y vestidor. Compare la captura real con el cuarto despejado o decorado.',
      ja: 'プライマリーベッドルームでは、ベッド配置の余裕、自然光、専用バスルームやウォークインクローゼットへの動線を正確に確認できます。空室表示とステージングを自在に比較できます。',
      th: 'ในห้องนอนหลัก ผู้ซื้อสามารถประเมินขนาดพื้นที่วางเตียง แสงธรรมชาติจากหน้าต่าง และทางเข้าห้องน้ำในตัวกับตู้เสื้อผ้าวอล์กอินได้อย่างแม่นยำ พร้อมสลับดูห้องเปล่าและสไตล์ตกแต่งได้ทันที',
    },
    hotspots: [
      {
        id: 'portal-condo-primary-to-living',
        type: 'portal',
        yawDeg: 155,
        pitchDeg: -4,
        label: 'Return to Living Room',
        labelsByLanguage: {
          en: 'Return to Living Room',
          es: 'Volver a la Sala',
          ja: 'リビングルームへ戻る',
          th: 'กลับสู่ห้องนั่งเล่น',
        },
        targetRoomId: 'condo-living',
        targetEntryYawDeg: -25,
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: 0, pitchDeg: -3, fov: 60 },
      { timeSec: 7, yawDeg: 90, pitchDeg: -2, fov: 58 },
      { timeSec: 15, yawDeg: 180, pitchDeg: -3, fov: 58 },
      { timeSec: 22, yawDeg: -90, pitchDeg: -3, fov: 58 },
      { timeSec: 28, yawDeg: 0, pitchDeg: -3, fov: 60 },
    ],
    highlights: [],
  },
  {
    id: 'condo-balcony',
    orderIndex: 3,
    name: 'Private Covered Balcony',
    roomType: 'backyard_pool',
    overviewTargetDurationSec: 26,
    description:
      'Sunlit third-floor private covered condo balcony with poured concrete deck, dark metal safety railing, brick-and-siding building exterior, sliding glass door back to the living room, and peaceful treetop courtyard views.',
    wallLabels: {
      N: 'Treetop Courtyard & Brick Neighborhood View',
      E: 'Covered Balcony Privacy Wall & Exterior Light',
      S: 'Sliding Glass Door Back to Living Room',
      W: 'Side Railing & Tree-Lined Street View',
    },
    narration: {
      en: 'Step out onto the private covered third-floor balcony overlooking mature courtyard trees. Even on an affordable 185 thousand dollar condo, buyers can orbit 360 degrees, inspect the outdoor footprint empty, or envision morning coffee with Cozy Café Balcony styling—then tap the sliding door to step right back inside.',
      es: 'Salga al balcón privado cubierto en el tercer piso con vista a los árboles del patio. Incluso en un condominio accesible de 185 mil dólares, los compradores pueden explorar en 360 grados y visualizar el espacio amueblado.',
      ja: '緑豊かな中庭の樹々を望む3階の専用カバー付きバルコニーです。18万5千ドルのコンドミニアムでも、360度ビューで広さを確認し、カフェ風バルコニーの演出まで手軽に比較できます。',
      th: 'ก้าวออกสู่ระเบียงส่วนตัวชั้น 3 พร้อมวิวต้นไม้ร่มรื่น แม้จะเป็นคอนโดราคาจับต้องได้ 185,000 ดอลลาร์ ผู้ซื้อก็สามารถหมุนดูรอบทิศ 360 องศาและเปรียบเทียบมุมกาแฟกลางแจ้งได้ทันที',
    },
    hotspots: [
      {
        id: 'portal-condo-balcony-to-living',
        type: 'portal',
        yawDeg: 180,
        pitchDeg: -4,
        label: 'Step Inside: Open Living Room',
        labelsByLanguage: {
          en: 'Step Inside: Open Living Room',
          es: 'Entrar: Sala Abierta',
          ja: '室内へ：オープンリビング',
          th: 'ก้าวเข้าสู่ห้องนั่งเล่น',
        },
        targetRoomId: 'condo-living',
        targetEntryYawDeg: 180,
      },
    ],
    tourKeyframes: [
      { timeSec: 0, yawDeg: 0, pitchDeg: -2, fov: 60 },
      { timeSec: 7, yawDeg: 90, pitchDeg: -2, fov: 58 },
      { timeSec: 14, yawDeg: 180, pitchDeg: -3, fov: 58 },
      { timeSec: 20, yawDeg: -90, pitchDeg: -2, fov: 58 },
      { timeSec: 26, yawDeg: 0, pitchDeg: -2, fov: 60 },
    ],
    livingExperiences: [
      {
        id: 'condo-balcony-morning-coffee',
        category: 'private_enjoyment',
        label: 'Morning Coffee Enjoyment',
        labelsByLanguage: {
          en: 'Morning Coffee Enjoyment',
          es: 'Café Matutino en el Balcón',
          ja: '朝のバルコニー・カフェ時間',
          th: 'จิบกาแฟยามเช้าบนระเบียง',
        },
        summary:
          'Private sunlit morning enjoyment vignette anchored to the exact 3rd-floor balcony railing and treetop courtyard view.',
        summaryByLanguage: {
          en: 'Private sunlit morning enjoyment vignette anchored to the exact 3rd-floor balcony railing and treetop courtyard view.',
          es: 'Momento privado de café por la mañana en este mismo balcón rodeado de árboles.',
          ja: '3階バルコニーからの緑の眺望そのままに、穏やかな朝のコーヒータイムを動画でイメージできます。',
          th: 'ภาพเคลื่อนไหวบรรยากาศส่วนตัวรับแสงแดดยามเช้าและวิวสวนต้นไม้จากระเบียงชั้น 3 จริง',
        },
        videoUrl:
          'https://xxavfkdhdebrqida.public.blob.vercel-storage.com/property-tours/condo/04-balcony/living-morning-coffee.mp4',
        posterUrl: CONDO_SHOWCASE_MANIFEST.rooms['condo-balcony']?.sourcePhotos?.N ?? null,
      },
    ],
    highlights: [
      {
        id: 'hl-condo-community-walkability',
        category: 'neighborhood',
        badge: 'Community & Amenities',
        targetDirection: 'N',
        targetStyle: 'as_is',
        titleByLanguage: {
          en: 'Walkable Columbus Neighborhood, Courtyard & Transit Access',
          es: 'Vecindario Caminable en Columbus, Patio y Transporte',
          ja: '徒歩圏の生活利便性・緑の中庭と交通アクセス',
          th: 'ทำเลเดินสะดวกในโคลัมบัส สวนส่วนกลาง และการเดินทาง',
        },
        summaryByLanguage: {
          en: 'Minutes to cafés, grocery markets, neighborhood parks, and downtown Columbus transit—with low HOA fees, covered parking, and quiet tree-lined courtyard views.',
          es: 'A minutos de cafés, mercados, parques y transporte hacia el centro, con cuotas HOA bajas y vistas arboladas.',
          ja: 'カフェやスーパー、公園、ダウンタウンへの交通アクセスも至近。管理費を抑えた緑豊かな環境です。',
          th: 'ใกล้คาเฟ่ ซูเปอร์มาร์เก็ต สวนสาธารณะ และรถโดยสารเข้าเมือง พร้อมค่าส่วนกลางประหยัดและวิวต้นไม้ร่มรื่น',
        },
        narrationByLanguage: {
          en: {
            script:
              'Beyond the balcony railing sits a quiet, tree-lined Columbus neighborhood just minutes from local coffee shops, parks, and downtown transit—proving that even a 185 thousand dollar condo can deliver deep community storytelling.',
          },
          es: {
            script:
              'Más allá del balcón se extiende un vecindario arbolado y caminable a minutos de cafés, parques y transporte al centro.',
          },
          ja: {
            script:
              'バルコニーの先には緑豊かな住宅街が広がり、カフェや公園、中心部へのアクセスも抜群です。',
          },
          th: {
            script:
              'ถัดจากระเบียงออกไปคือย่านที่อยู่อาศัยร่มรื่น ใกล้ร้านกาแฟ สวนสาธารณะ และการเดินทางเข้าสู่ใจกลางเมืองอย่างสะดวกสบาย',
          },
        },
      },
    ],
  },
]

const CONDO_DECOR_LABELS_BY_NAME: Record<string, Partial<Record<PropertyLanguageCode, string>>> = {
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
  'Bright Modern Condo': {
    en: 'Bright Modern Condo',
    es: 'Condominio Moderno Luminoso',
    ja: '明るいモダン・コンド',
    th: 'คอนโดโมเดิร์นโปร่งสว่าง',
  },
  'Scandinavian Clean': {
    en: 'Scandinavian Clean',
    es: 'Escandinavo Limpio',
    ja: '北欧クリーン・ミニマル',
    th: 'สแกนดิเนเวียนคลีน',
  },
  'Warm Transitional': {
    en: 'Warm Transitional',
    es: 'Transicional Cálido',
    ja: 'ウォーム・トランジショナル',
    th: 'วอร์มทรานซิชันนัล',
  },
  'Cozy Café Balcony': {
    en: 'Cozy Café Balcony',
    es: 'Balcón Café Acogedor',
    ja: 'カフェ風バルコニー',
    th: 'ระเบียงคาเฟ่อบอุ่น',
  },
}

function buildCondoRoomFromManifest(
  cfg: CondoRoomConfig,
  manifestRoom: CondoManifestRoomEntry | undefined,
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
    labelsByLanguage: CONDO_DECOR_LABELS_BY_NAME[layer.label],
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

  const availableRoomIds = new Set(Object.keys(CONDO_SHOWCASE_MANIFEST.rooms))
  const activeHotspots = cfg.hotspots.filter(
    (h) => h.type !== 'portal' || !h.targetRoomId || availableRoomIds.has(h.targetRoomId)
  )

  const perspectives = COMPASS_DIRECTIONS.reduce(
    (acc, dir) => {
      acc[dir] = {
        direction: dir,
        label: cfg.wallLabels[dir],
        originalImageUrl: sourcePhotos?.[dir] ?? null,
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

export function buildCondoShowcaseRooms(): PropertyRoom[] {
  const generatedAt = CONDO_SHOWCASE_MANIFEST.generatedAt || new Date().toISOString()
  return CONDO_ROOM_CONFIGS.filter((cfg) => Boolean(CONDO_SHOWCASE_MANIFEST.rooms[cfg.id])).map(
    (cfg) => buildCondoRoomFromManifest(cfg, CONDO_SHOWCASE_MANIFEST.rooms[cfg.id], generatedAt)
  )
}

export function buildCondoShowcaseTourDTO(slug: string = 'condo'): PropertyTourDTO {
  const generatedAt = CONDO_SHOWCASE_MANIFEST.generatedAt || new Date().toISOString()
  const rooms = buildCondoShowcaseRooms()

  const styleSet = new Set<PropertyStyleId>(['as_is'])
  for (const room of rooms) {
    for (const layer of room.room360?.decorLayers ?? []) {
      styleSet.add(layer.style)
    }
  }

  return {
    id: 'public-condo-maple-grove-304',
    userId: 'public-demo',
    producerProfileId: null,
    slug,
    title: '412 Maple Grove Ave #304 — Sunlit 2-Bedroom Urban Condo',
    propertyAddress: '412 Maple Grove Ave #304, Columbus, OH 43215',
    propertySpecs: {
      currency: 'USD',
      priceAmount: 185000,
      priceUsd: 185000,
      beds: 2,
      baths: 2,
      sqft: 1040,
      areaSqm: 97,
      yearBuilt: 2006,
      listingRef: 'OH-26-412MG',
      mlsNumber: '26-412304',
      tenure: 'Condominium',
      floorLevel: 'Floor 3',
      propertyType: '2-Bedroom Urban Condominium',
      deliveryMode: 'stills_audio',
      complianceMode: 'mls_strict',
      hoaMonthlyUsd: 265,
      propertyTaxAnnualUsd: 3180,
      parkingSummary: '1 Assigned Covered Carport + Visitor Parking',
      petPolicy: 'Pets Welcome (Up to 2 pets, 45 lb max)',
      rentalPolicy: 'Long-term leasing permitted (12-month minimum)',
      floorPlan: CONDO_SHOWCASE_FLOOR_PLAN,
      neighborhoodProfile: CONDO_NEIGHBORHOOD_PROFILE,
    },
    status: 'published',
    hostingTier: 'standard',
    deliveryMode: 'stills_audio',
    monthlyHostingCredits: 150,
    publishedAt: generatedAt,
    hostingRenewedAt: generatedAt,
    branding: {
      agencyName: 'Heartland Neighborhood Realty',
      logoUrl: null,
      primaryColor: '#10b981',
      agentName: 'Marcus Rivera',
      agentTitle: 'Neighborhood Listing Specialist · OH Lic #2024008142',
      agentEmail: 'marcus@heartlandrealty.example',
      agentPhone: '+1 (614) 555-0192',
      agentPhotoUrl: null,
      ctaLabel: 'Schedule Condo Showing',
      ctaUrl: null,
      hideSceneFlowBranding: false,
      disclosureText:
        'True-Space 360° Reality-First Capture · 4-Room Condo Built for ~520 Credits ($5.20 Compute) · Virtual Staging Alters Removable Decor Only',
    },
    defaultRoomId: rooms[0]?.id ?? 'condo-living',
    availableStyles: Array.from(styleSet),
    availableLighting: ['daylight'],
    availableLifestyles: ['architectural'],
    availableEvents: ['none'],
    availableAdditions: ['none'],
    availableLanguages: [...ALL_PROPERTY_LANGUAGE_CODES],
    musicTracks: [
      {
        id: 'morning_zen',
        label: 'Neighborhood Acoustic',
        mood: 'Warm, inviting daytime acoustic background',
        audioUrl: getDemoMediaUrl('music-coastal-ambient.mp3'),
      },
    ],
    rooms,
    viewCount: 184,
    leadCount: 6,
    totalGenerationCredits: 520,
    createdAt: generatedAt,
    updatedAt: generatedAt,
  }
}
