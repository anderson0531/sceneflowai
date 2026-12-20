import type {
  PropertyFloorPlan,
  PropertyFloorPlanRoomNode,
  PropertyNeighborhoodProfile,
  PropertyRoom,
  PropertyTourDTO,
} from './types'

/**
 * Deterministic 2D architectural schematic layout generator.
 * Guarantees every True-Space 360° property tour immediately offers an interactive
 * clickable 2D floor plan minimap synced with doorway portal connections — even before
 * an optional AI Vision layout refinement pass.
 */
export function buildDeterministicFloorPlan(
  tour: Pick<PropertyTourDTO, 'rooms' | 'propertySpecs'>
): PropertyFloorPlan {
  const rooms = [...(tour.rooms || [])].sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0))
  const totalSqft = tour.propertySpecs?.sqft || 1400
  const count = Math.max(1, rooms.length)

  // Extract portal links directly from room360 hotspots
  const connSet = new Set<string>()
  const connections: Array<{ fromRoomId: string; toRoomId: string }> = []
  for (const room of rooms) {
    for (const hs of room.room360?.hotspots ?? []) {
      if (hs.type === 'portal' && hs.targetRoomId && hs.targetRoomId !== room.id) {
        const key = [room.id, hs.targetRoomId].sort().join('::')
        if (!connSet.has(key)) {
          connSet.add(key)
          connections.push({ fromRoomId: room.id, toRoomId: hs.targetRoomId })
        }
      }
    }
  }
  // Fallback linear connectivity if no hotspots exist yet
  if (connections.length === 0 && rooms.length > 1) {
    for (let i = 0; i < rooms.length - 1; i++) {
      connections.push({ fromRoomId: rooms[i].id, toRoomId: rooms[i + 1].id })
    }
  }

  // Clean architectural grid placement inside a 0..100 SVG canvas (with padding)
  const cols = count <= 2 ? count : count <= 4 ? 2 : count <= 6 ? 3 : 4
  const rows = Math.ceil(count / cols)
  const padX = 6
  const padY = 8
  const gapX = 3.5
  const gapY = 4
  const cellW = (100 - padX * 2 - gapX * (cols - 1)) / cols
  const cellH = (100 - padY * 2 - gapY * (rows - 1)) / rows

  const roomWeights: Record<string, number> = {
    living: 1.45,
    kitchen: 1.05,
    primary_suite: 1.25,
    backyard_pool: 1.1,
    exterior: 1.0,
    dining: 0.9,
    bedroom: 0.95,
    office: 0.85,
    bathroom: 0.65,
  }
  const weightSum = rooms.reduce((acc, r) => acc + (roomWeights[r.roomType] ?? 0.9), 0) || 1

  const nodes: PropertyFloorPlanRoomNode[] = rooms.map((room, idx) => {
    const col = idx % cols
    const row = Math.floor(idx / cols)
    const share = (roomWeights[room.roomType] ?? 0.9) / weightSum
    const approxSqft = Math.max(85, Math.round((totalSqft * share) / 10) * 10)
    return {
      roomId: room.id,
      label: room.name,
      roomType: room.roomType,
      x: Number((padX + col * (cellW + gapX)).toFixed(1)),
      y: Number((padY + row * (cellH + gapY)).toFixed(1)),
      w: Number(cellW.toFixed(1)),
      h: Number(cellH.toFixed(1)),
      approxSqft,
      level: tour.propertySpecs?.floorLevel || 'Main Level',
    }
  })

  return {
    levelLabel: tour.propertySpecs?.floorLevel || 'Main Level · Schematic',
    isIllustrative: true,
    disclosureLabel: 'Illustrative Architectural Schematic · Not a Licensed Survey',
    rooms: nodes,
    connections,
    source: 'deterministic_blueprint',
    generatedAt: '2026-12-20T00:00:00.000Z',
  }
}

export function resolveTourFloorPlan(
  tour: Pick<PropertyTourDTO, 'rooms' | 'propertySpecs'>
): PropertyFloorPlan {
  if (tour.propertySpecs?.floorPlan && tour.propertySpecs.floorPlan.rooms?.length > 0) {
    return tour.propertySpecs.floorPlan
  }
  return buildDeterministicFloorPlan(tour)
}

/** Architecturally proportioned schematic floor plan for the $185K 4-Room Columbus Condo showcase */
export const CONDO_SHOWCASE_FLOOR_PLAN: PropertyFloorPlan = {
  levelLabel: '3rd Floor Residence · 1,040 Sq Ft',
  isIllustrative: true,
  disclosureLabel: 'Illustrative Architectural Schematic · Not a Licensed Survey',
  source: 'ai_vision',
  generatedAt: '2026-12-20T00:00:00.000Z',
  rooms: [
    {
      roomId: 'condo-living',
      label: 'Open Living & Dining',
      roomType: 'living',
      x: 8,
      y: 12,
      w: 44,
      h: 46,
      approxSqft: 390,
      level: 'Floor 3',
    },
    {
      roomId: 'condo-kitchen',
      label: 'Compact Galley Kitchen',
      roomType: 'kitchen',
      x: 54,
      y: 12,
      w: 38,
      h: 32,
      approxSqft: 190,
      level: 'Floor 3',
    },
    {
      roomId: 'condo-bedroom',
      label: 'Primary Bedroom Suite',
      roomType: 'primary_suite',
      x: 54,
      y: 47,
      w: 38,
      h: 40,
      approxSqft: 320,
      level: 'Floor 3',
    },
    {
      roomId: 'condo-balcony',
      label: 'Private Covered Balcony',
      roomType: 'backyard_pool',
      x: 8,
      y: 61,
      w: 44,
      h: 26,
      approxSqft: 140,
      level: 'Floor 3',
    },
  ],
  connections: [
    { fromRoomId: 'condo-living', toRoomId: 'condo-kitchen' },
    { fromRoomId: 'condo-living', toRoomId: 'condo-balcony' },
    { fromRoomId: 'condo-kitchen', toRoomId: 'condo-bedroom' },
  ],
}

/** Architecturally proportioned schematic floor plan for the $2.45M Santa Barbara Flagship showcase */
export const FLAGSHIP_SHOWCASE_FLOOR_PLAN: PropertyFloorPlan = {
  levelLabel: 'Main Pavilion & Courtyard · 3,680 Sq Ft',
  isIllustrative: true,
  disclosureLabel: 'Illustrative Architectural Schematic · Not a Licensed Survey',
  source: 'ai_vision',
  generatedAt: '2026-12-20T00:00:00.000Z',
  rooms: [
    {
      roomId: 'flagship-courtyard',
      label: 'Limestone Courtyard & Garden',
      roomType: 'backyard_pool',
      x: 8,
      y: 8,
      w: 84,
      h: 26,
      approxSqft: 1120,
      level: 'Exterior',
    },
    {
      roomId: 'flagship-living',
      label: 'Great Room & Hearth',
      roomType: 'living',
      x: 8,
      y: 37,
      w: 46,
      h: 52,
      approxSqft: 1080,
      level: 'Main Wing',
    },
    {
      roomId: 'flagship-kitchen',
      label: "Chef's Kitchen & Island",
      roomType: 'kitchen',
      x: 56,
      y: 37,
      w: 36,
      h: 25,
      approxSqft: 640,
      level: 'Main Wing',
    },
    {
      roomId: 'flagship-primary-suite',
      label: 'Primary Sanctuary Suite',
      roomType: 'primary_suite',
      x: 56,
      y: 65,
      w: 36,
      h: 24,
      approxSqft: 840,
      level: 'Private Wing',
    },
  ],
  connections: [
    { fromRoomId: 'flagship-living', toRoomId: 'flagship-courtyard' },
    { fromRoomId: 'flagship-living', toRoomId: 'flagship-kitchen' },
    { fromRoomId: 'flagship-kitchen', toRoomId: 'flagship-primary-suite' },
    { fromRoomId: 'flagship-primary-suite', toRoomId: 'flagship-courtyard' },
  ],
}

export const CONDO_NEIGHBORHOOD_PROFILE: PropertyNeighborhoodProfile = {
  headline: 'Walkable Urban Columbus Corridor · Parks, Cafés & Rapid Transit',
  summary:
    'Minutes from Short North dining, Goodale Park trails, downtown employment centers, and direct express transit — combining accessible \$185K ownership with everyday urban walkability.',
  summaryByLanguage: {
    en: 'Minutes from Short North dining, Goodale Park trails, downtown employment centers, and direct express transit — combining accessible $185K ownership with everyday urban walkability.',
    es: 'A minutos de restaurantes en Short North, senderos de Goodale Park, el centro financiero y transporte directo — combinando un precio accesible con vida urbana caminable.',
    ja: 'ショートノースのカフェ街、グッドエール公園、ダウンタウンへの直通アクセスが徒歩・数分圏内に揃う利便性の高い都市型立地です。',
    th: 'เพียงไม่กี่นาทีถึงย่านร้านอาหาร Short North สวน Goodale Park ศูนย์กลางธุรกิจ และรถโดยสารด่วน ผสานราคาที่เข้าถึงได้กับไลฟ์สไตล์เดินสบาย',
    zh: '步行与短途即可到达 Short North 餐饮街区、Goodale 公园步道、市中心商务区及直达公交线路，兼具高性价比与便利都市生活。',
    ar: 'على بُعد دقائق من مطاعم Short North ومسارات حديقة Goodale Park ووسط المدينة ووسائل النقل السريعة.',
  },
  walkScore: 86,
  transitScore: 74,
  diningScore: 91,
  schoolsScore: 78,
  generatedAt: '2026-12-20T00:00:00.000Z',
  places: [
    {
      id: 'condo-park',
      name: 'Goodale Park & Greenbelt Trails',
      category: 'parks',
      distanceLabel: '0.3 mi',
      walkMinutes: 5,
      driveMinutes: 2,
      note: '32-acre historic urban park with shaded walking loops, tennis courts & pond.',
    },
    {
      id: 'condo-dining',
      name: 'Short North Arts & Café District',
      category: 'dining',
      distanceLabel: '0.4 mi',
      walkMinutes: 7,
      driveMinutes: 3,
      note: 'Independent coffee roasters, neighborhood bakeries, galleries & local bistros.',
    },
    {
      id: 'condo-transit',
      name: 'High Street Express Transit Stop',
      category: 'transit',
      distanceLabel: '0.2 mi',
      walkMinutes: 4,
      driveMinutes: 2,
      note: 'Direct 8-minute corridor to Downtown Columbus, Arena District & OSU campus.',
    },
    {
      id: 'condo-medical',
      name: 'OSU Wexner Medical Center',
      category: 'healthcare',
      distanceLabel: '1.9 mi',
      walkMinutes: null,
      driveMinutes: 7,
      note: 'Top-ranked regional medical center & major local employment anchor.',
    },
  ],
}

export const FLAGSHIP_NEIGHBORHOOD_PROFILE: PropertyNeighborhoodProfile = {
  headline: 'Santa Barbara Foothills · Botanical Gardens, Charter Schools & Coast',
  summary:
    'Set beneath mature California live oaks in the quiet Mission/Foothills pocket of Santa Barbara — 5 minutes to the Botanic Garden, 8 minutes to State Street dining, and 12 minutes to Montecito beaches.',
  summaryByLanguage: {
    en: 'Set beneath mature California live oaks in the quiet Mission/Foothills pocket of Santa Barbara — 5 minutes to the Botanic Garden, 8 minutes to State Street dining, and 12 minutes to Montecito beaches.',
    es: 'Rodeada de robles californianos en la tranquila zona de las colinas de Santa Bárbara — a 5 min del Jardín Botánico, 8 min de State Street y 12 min de las playas de Montecito.',
    ja: 'サンタバーバラ山麓の閑静なオーク林に囲まれた邸宅街。植物園まで車5分、ステート・ストリートのダイニングまで8分、モンテシート海岸まで12分の好立地です。',
    th: 'โอบล้อมด้วยต้นโอ๊คแคลิฟอร์เนียในย่านเชิงเขาอันเงียบสงบของซานตาบาร์บารา ขับรถเพียง 5 นาทีถึงสวนพฤกษศาสตร์ 8 นาทีถึงย่าน State Street และ 12 นาทีถึงชายหาด Montecito',
    zh: '坐落于圣巴巴拉静谧山麓橡树林间——距植物园 5 分钟车程，距 State Street 美食商业街 8 分钟，距蒙特西托海滩仅 12 分钟。',
    ar: 'يقع بين أشجار البلوط الهادئة في تلال سانتا باربرا — على بُعد 5 دقائق من الحديقة النباتية و8 دقائق من شارع State و12 دقيقة من شواطئ مونتيسيتو.',
  },
  walkScore: 68,
  transitScore: 54,
  diningScore: 92,
  schoolsScore: 95,
  generatedAt: '2026-12-20T00:00:00.000Z',
  places: [
    {
      id: 'flagship-school',
      name: 'Peabody Charter Elementary (9/10)',
      category: 'schools',
      distanceLabel: '1.4 mi',
      walkMinutes: 22,
      driveMinutes: 4,
      note: 'Highly rated Santa Barbara charter elementary school serving the Foothills corridor.',
    },
    {
      id: 'flagship-botanic',
      name: 'Santa Barbara Botanic Garden & Mission Trails',
      category: 'parks',
      distanceLabel: '1.8 mi',
      walkMinutes: null,
      driveMinutes: 5,
      note: '78 acres of native redwood & live-oak canyon trails minutes from the courtyard.',
    },
    {
      id: 'flagship-state',
      name: 'State Street Dining & Arts Corridor',
      category: 'dining',
      distanceLabel: '2.9 mi',
      walkMinutes: null,
      driveMinutes: 8,
      note: 'Farm-to-table restaurants, tasting rooms, farmers markets & Paseo Nuevo.',
    },
    {
      id: 'flagship-beach',
      name: 'Butterfly Beach & Coast Village Road (Montecito)',
      category: 'lifestyle',
      distanceLabel: '4.6 mi',
      walkMinutes: null,
      driveMinutes: 12,
      note: 'Sunset oceanfront promenade, boutique cafés & coastal cycling path.',
    },
  ],
}
