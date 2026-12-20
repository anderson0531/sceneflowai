import type { PropertyLanguageCode } from './types'

export const ALL_PROPERTY_LANGUAGE_CODES: readonly PropertyLanguageCode[] = [
  'en',
  'es',
  'ja',
  'th',
  'zh',
  'ar',
  'fr',
  'de',
  'ko',
  'pt',
  'ru',
] as const

export function normalizePropertyLanguageCode(raw?: string | null): PropertyLanguageCode | undefined {
  if (!raw) return undefined
  const lower = raw.trim().toLowerCase()
  if ((ALL_PROPERTY_LANGUAGE_CODES as readonly string[]).includes(lower)) {
    return lower as PropertyLanguageCode
  }
  if (lower.startsWith('zh')) return 'zh'
  if (lower.startsWith('pt')) return 'pt'
  if (lower.startsWith('ar')) return 'ar'
  return undefined
}

export function isRtlPropertyLanguage(lang: PropertyLanguageCode): boolean {
  return lang === 'ar'
}

export interface GlobalFeatureStrings {
  floorPlanBtn: string
  floorPlanTitle: string
  floorPlanIllustrative: string
  floorPlanClickHint: string
  neighborhoodBtn: string
  neighborhoodTitle: string
  walkMinSuffix: string
  driveMinSuffix: string
  conciergeBtn: string
  conciergeTitle: string
  conciergeSubtitle: string
  conciergePlaceholder: string
  conciergeSend: string
  conciergeDisclaimer: string
  conciergeBookShowingCta: string
  conciergeStarterQuestions: [string, string, string]
  designMyRoomBtn: string
  designMyRoomTitle: string
  designMyRoomSubtitle: string
  designMyRoomPromptPlaceholder: string
  designMyRoomSubmit: string
  designMyRoomGenerating: string
  designMyRoomBudgetLabel: string
  designMyRoomLeadHint: string
  mlsUnbrandedPill: string
}

export const GLOBAL_FEATURE_STRINGS: Record<PropertyLanguageCode, GlobalFeatureStrings> = {
  en: {
    floorPlanBtn: 'Floor Plan',
    floorPlanTitle: 'Interactive 2D Floor Plan',
    floorPlanIllustrative: 'Illustrative Architectural Schematic · Click any room to jump in 360°',
    floorPlanClickHint: 'Select a room on the plan to jump directly into its 360° view',
    neighborhoodBtn: 'Neighborhood',
    neighborhoodTitle: 'Neighborhood & Commute Intelligence',
    walkMinSuffix: 'min walk',
    driveMinSuffix: 'min drive',
    conciergeBtn: 'AI Concierge',
    conciergeTitle: '24/7 AI Property Concierge',
    conciergeSubtitle: 'Grounded strictly in verified listing specs, rooms & community data',
    conciergePlaceholder: 'Ask about HOA fees, schools, rooms, transit, or parking...',
    conciergeSend: 'Ask',
    conciergeDisclaimer: 'Answers are strictly grounded in verified listing facts.',
    conciergeBookShowingCta: 'Request Private Showing with Agent',
    conciergeStarterQuestions: [
      'What are the key specs, HOA/tenure & parking details?',
      'Tell me about nearby schools, parks & commute times.',
      'Which rooms have Virtual Declutter or Living Motion clips?',
    ],
    designMyRoomBtn: 'Design My Room',
    designMyRoomTitle: 'Imagine Your Own Style in This Room',
    designMyRoomSubtitle: 'Describe your personal furniture or decor vision — anchored pixel-for-pixel to this real room.',
    designMyRoomPromptPlaceholder: 'e.g., Warm Scandinavian home library with oak shelves, cream linen sofa & soft plants...',
    designMyRoomSubmit: 'Visualize My Style',
    designMyRoomGenerating: 'Rendering your room vision...',
    designMyRoomBudgetLabel: 'Estimated Decor / Remodel Budget',
    designMyRoomLeadHint: 'Enter your email or WhatsApp to unlock your custom AI visualization & receive a saved copy.',
    mlsUnbrandedPill: 'Unbranded MLS View',
  },
  es: {
    floorPlanBtn: 'Plano 2D',
    floorPlanTitle: 'Plano Interactivo 2D',
    floorPlanIllustrative: 'Esquema arquitectónico ilustrativo · Haz clic en cualquier sala para entrar en 360°',
    floorPlanClickHint: 'Selecciona una habitación para saltar directamente a su vista 360°',
    neighborhoodBtn: 'Vecindario',
    neighborhoodTitle: 'Inteligencia de Vecindario y Traslados',
    walkMinSuffix: 'min a pie',
    driveMinSuffix: 'min en auto',
    conciergeBtn: 'Conserje IA',
    conciergeTitle: 'Conserje Inmobiliario IA 24/7',
    conciergeSubtitle: 'Basado estrictamente en datos verificados de la propiedad y comunidad',
    conciergePlaceholder: 'Pregunta sobre cuotas, escuelas, habitaciones, transporte...',
    conciergeSend: 'Preguntar',
    conciergeDisclaimer: 'Respuestas basadas únicamente en datos verificados del anuncio.',
    conciergeBookShowingCta: 'Solicitar Visita Privada con Agente',
    conciergeStarterQuestions: [
      '¿Cuáles son los detalles de precio, estacionamiento y tenencia?',
      '¿Qué escuelas, parques y comercios hay cerca?',
      '¿Qué espacios tienen Despeje Virtual o Vida en Movimiento?',
    ],
    designMyRoomBtn: 'Diseñar Mi Sala',
    designMyRoomTitle: 'Imagina Tu Propio Estilo Aquí',
    designMyRoomSubtitle: 'Describe tu estilo personal — anclado exactamente a las paredes y ventanas reales.',
    designMyRoomPromptPlaceholder: 'Ej.: Estilo mediterráneo cálido con sofá de lino, madera natural y plantas...',
    designMyRoomSubmit: 'Visualizar Mi Estilo',
    designMyRoomGenerating: 'Generando tu visualización...',
    designMyRoomBudgetLabel: 'Presupuesto Estimado de Decoración / Reforma',
    designMyRoomLeadHint: 'Ingresa tu correo para desbloquear tu diseño personalizado y recibir copia.',
    mlsUnbrandedPill: 'Vista MLS Sin Marca',
  },
  ja: {
    floorPlanBtn: '間取り図',
    floorPlanTitle: 'インタラクティブ 2D 間取り図',
    floorPlanIllustrative: '参考間取り図・各部屋をクリックすると360°ビューへ移動します',
    floorPlanClickHint: '間取り図の部屋をクリックして360°ツアーへ移動',
    neighborhoodBtn: '周辺環境',
    neighborhoodTitle: '周辺環境・アクセス情報',
    walkMinSuffix: '分（徒歩）',
    driveMinSuffix: '分（車）',
    conciergeBtn: 'AIコンシェルジュ',
    conciergeTitle: '24時間 AI物件コンシェルジュ',
    conciergeSubtitle: '検証済み物件データ・周辺環境情報に基づき正確に回答します',
    conciergePlaceholder: '管理費、学区、アクセス、駐車場などをご質問ください...',
    conciergeSend: '送信',
    conciergeDisclaimer: '回答は登録された物件情報に基づいています。',
    conciergeBookShowingCta: '担当者へプライベート内覧を予約',
    conciergeStarterQuestions: [
      '物件スペック・所有権・駐車スペースの詳細を教えてください',
      '周辺の学校・公園・アクセス環境はどうですか？',
      'バーチャル空室や暮らし動画がある部屋はどれですか？',
    ],
    designMyRoomBtn: 'この部屋をデザイン',
    designMyRoomTitle: 'お好みのインテリアスタイルを再現',
    designMyRoomSubtitle: '実在の壁・窓を固定したまま、理想の家具スタイルをAIで可視化します。',
    designMyRoomPromptPlaceholder: '例：無垢オーク材とリネンソファの温かみある北欧モダン書斎...',
    designMyRoomSubmit: 'スタイルを生成',
    designMyRoomGenerating: 'AIデザインを生成中...',
    designMyRoomBudgetLabel: '想定インテリア・改装予算目安',
    designMyRoomLeadHint: 'メールアドレスをご入力いただくとカスタムAIイメージを表示します。',
    mlsUnbrandedPill: 'MLS 無記名ビュー',
  },
  th: {
    floorPlanBtn: 'ผังห้อง 2D',
    floorPlanTitle: 'ผังพื้น 2D แบบโต้ตอบ',
    floorPlanIllustrative: 'ผังพื้นประกอบการชม · คลิกห้องใดก็ได้เพื่อเข้าชมมุมมอง 360°',
    floorPlanClickHint: 'เลือกห้องบนผังพื้นเพื่อไปยังมุมมอง 360° ทันที',
    neighborhoodBtn: 'ทำเลใกล้เคียง',
    neighborhoodTitle: 'ข้อมูลทำเลและการเดินทาง',
    walkMinSuffix: 'นาที (เดิน)',
    driveMinSuffix: 'นาที (ขับรถ)',
    conciergeBtn: 'ผู้ช่วย AI',
    conciergeTitle: 'ผู้ช่วยอสังหาฯ AI ตลอด 24 ชม.',
    conciergeSubtitle: 'ตอบคำถามจากข้อมูลจริงของทรัพย์สินและทำเลที่ตรวจสอบแล้วเท่านั้น',
    conciergePlaceholder: 'ถามเรื่องค่าส่วนกลาง โรงเรียน การเดินทาง หรือที่จอดรถ...',
    conciergeSend: 'ถาม',
    conciergeDisclaimer: 'คำตอบอ้างอิงจากข้อมูลจริงของประกาศนี้เท่านั้น',
    conciergeBookShowingCta: 'นัดชมทรัพย์สินแบบส่วนตัวกับตัวแทน',
    conciergeStarterQuestions: [
      'รายละเอียดขนาดพื้นที่ กรรมสิทธิ์ และที่จอดรถเป็นอย่างไร?',
      'ใกล้โรงเรียน สวนสาธารณะ และการเดินทางอะไรบ้าง?',
      'ห้องไหนมีภาพห้องเปล่าเสมือนจริงหรือวิดีโอการใช้ชีวิตบ้าง?',
    ],
    designMyRoomBtn: 'ออกแบบห้องนี้',
    designMyRoomTitle: 'จำลองสไตล์การแต่งห้องในแบบของคุณ',
    designMyRoomSubtitle: 'ระบุสไตล์ที่ชอบ — ระบบจะคงโครงสร้างผนังและหน้าต่างจริงไว้ครบถ้วน',
    designMyRoomPromptPlaceholder: 'เช่น สไตล์มินิมอลอบอุ่น โซฟาผ้าลินินสีครีม โต๊ะไม้โอ๊ค และต้นไม้ในร่ม...',
    designMyRoomSubmit: 'สร้างภาพดีไซน์ของฉัน',
    designMyRoomGenerating: 'กำลังสร้างภาพดีไซน์ AI...',
    designMyRoomBudgetLabel: 'งบประมาณตกแต่ง / รีโนเวทโดยประมาณ',
    designMyRoomLeadHint: 'กรอกอีเมลเพื่อปลดล็อกภาพดีไซน์เฉพาะของคุณ',
    mlsUnbrandedPill: 'มุมมอง MLS ไม่แสดงแบรนด์',
  },
  zh: {
    floorPlanBtn: '平面户型图',
    floorPlanTitle: '交互式 2D 平面户型图',
    floorPlanIllustrative: '建筑示意平面图 · 点击任意房间即可进入 360° 实景',
    floorPlanClickHint: '点击户型图中的房间直接切换至 360° 全景',
    neighborhoodBtn: '周边配套',
    neighborhoodTitle: '社区生活与通勤洞察',
    walkMinSuffix: '分钟步行',
    driveMinSuffix: '分钟车程',
    conciergeBtn: 'AI 顾问',
    conciergeTitle: '24/7 AI 房产顾问',
    conciergeSubtitle: '严格基于已核验的房源参数、空间与社区数据为您解答',
    conciergePlaceholder: '询问物业费、学区、交通、停车位或房间详情...',
    conciergeSend: '发送',
    conciergeDisclaimer: '所有回答均严格基于已核验房源信息。',
    conciergeBookShowingCta: '预约经纪人私人看房',
    conciergeStarterQuestions: [
      '这套房源的面积、产权和停车配置如何？',
      '周边有哪些优质学校、公园和餐饮配套？',
      '哪些空间支持虚拟清空或生活场景动态演示？',
    ],
    designMyRoomBtn: '定制房间风格',
    designMyRoomTitle: '在这个真实空间中预览您的专属风格',
    designMyRoomSubtitle: '描述您理想的家具与软装风格 — 严格锁定真实墙体与窗景。',
    designMyRoomPromptPlaceholder: '例如：温暖的侘寂极简客厅，配原木茶几、米色亚麻沙发与绿植...',
    designMyRoomSubmit: '生成我的定制风格',
    designMyRoomGenerating: '正在渲染您的定制设计...',
    designMyRoomBudgetLabel: '预估软装 / 改造预算区间',
    designMyRoomLeadHint: '输入邮箱或联系方式即可解锁您的专属 AI 设计效果图。',
    mlsUnbrandedPill: 'MLS 无品牌合规视图',
  },
  ar: {
    floorPlanBtn: 'مخطط الطابق',
    floorPlanTitle: 'مخطط طابق تفاعلي ثنائي الأبعاد',
    floorPlanIllustrative: 'مخطط معماري توضيحي · انقر على أي غرفة للانتقال إلى العرض 360°',
    floorPlanClickHint: 'اختر غرفة من المخطط للانتقال مباشرة إلى جولة 360°',
    neighborhoodBtn: 'الحي والموقع',
    neighborhoodTitle: 'معلومات الحي والتنقل',
    walkMinSuffix: 'دقيقة مشياً',
    driveMinSuffix: 'دقيقة بالسيارة',
    conciergeBtn: 'مساعد الذكاء الاصطناعي',
    conciergeTitle: 'مستشار العقارات الذكي 24/7',
    conciergeSubtitle: 'مستند بدقة إلى مواصفات العقار والغرف والحي الموثقة',
    conciergePlaceholder: 'اسأل عن رسوم الخدمات، المدارس، المواقف، أو الغرف...',
    conciergeSend: 'إرسال',
    conciergeDisclaimer: 'الإجابات مستندة حصراً إلى البيانات الموثقة للعقار.',
    conciergeBookShowingCta: 'حجز معاينة خاصة مع الوكيل',
    conciergeStarterQuestions: [
      'ما هي تفاصيل المساحة والملكية ومواقف السيارات؟',
      'أخبرني عن المدارس والحدائق والمطاعم القريبة.',
      'ما هي الغرف التي تحتوي على مقاطع تجربة المعيشة؟',
    ],
    designMyRoomBtn: 'صمّم غرفتي',
    designMyRoomTitle: 'تخيّل أسلوبك الخاص داخل هذه الغرفة',
    designMyRoomSubtitle: 'صِف الأثاث والتصميم المفضل لديك مع الحفاظ التام على الجدران والنوافذ الحقيقية.',
    designMyRoomPromptPlaceholder: 'مثال: مجلس عصري دافئ بأرائك كتان كريمية وإضاءة ذهبية...',
    designMyRoomSubmit: 'عرض تصميمي',
    designMyRoomGenerating: 'جارٍ إنشاء التصميم...',
    designMyRoomBudgetLabel: 'الميزانية التقديرية للتأثيث / التجديد',
    designMyRoomLeadHint: 'أدخل بريدك الإلكتروني أو رقم واتساب لفتح التصميم المخصص.',
    mlsUnbrandedPill: 'عرض MLS بدون علامة تجارية',
  },
  fr: {
    floorPlanBtn: 'Plan 2D',
    floorPlanTitle: 'Plan Interactif 2D',
    floorPlanIllustrative: 'Schéma architectural illustratif · Cliquez sur une pièce pour visiter en 360°',
    floorPlanClickHint: 'Sélectionnez une pièce sur le plan pour y accéder en 360°',
    neighborhoodBtn: 'Quartier',
    neighborhoodTitle: 'Quartier & Temps de Trajet',
    walkMinSuffix: 'min à pied',
    driveMinSuffix: 'min en voiture',
    conciergeBtn: 'Concierge IA',
    conciergeTitle: 'Concierge Immobilier IA 24/7',
    conciergeSubtitle: 'Basé strictement sur les données vérifiées du bien et du quartier',
    conciergePlaceholder: 'Posez une question sur les charges, écoles, transports...',
    conciergeSend: 'Demander',
    conciergeDisclaimer: 'Réponses fondées uniquement sur les données vérifiées.',
    conciergeBookShowingCta: 'Demander une Visite Privée',
    conciergeStarterQuestions: [
      'Quelles sont les caractéristiques clés, surfaces et stationnement ?',
      'Quels parcs, écoles et commerces se trouvent à proximité ?',
      'Quelles pièces disposent du désencombrement virtuel ou vidéos de vie ?',
    ],
    designMyRoomBtn: 'Décorer Cette Pièce',
    designMyRoomTitle: 'Imaginez Votre Propre Style Ici',
    designMyRoomSubtitle: 'Décrivez votre ambiance idéale — fidèle aux murs et fenêtres réels.',
    designMyRoomPromptPlaceholder: 'Ex. : Salon parisien contemporain, canapé bouclé crème et chêne clair...',
    designMyRoomSubmit: 'Visualiser Mon Style',
    designMyRoomGenerating: 'Génération de votre vision...',
    designMyRoomBudgetLabel: 'Budget Estimatif Déco / Rénovation',
    designMyRoomLeadHint: 'Entrez votre e-mail pour débloquer votre visualisation personnalisée.',
    mlsUnbrandedPill: 'Vue MLS Sans Marque',
  },
  de: {
    floorPlanBtn: 'Grundriss',
    floorPlanTitle: 'Interaktiver 2D-Grundriss',
    floorPlanIllustrative: 'Illustrativer Grundriss · Raum anklicken für 360°-Ansicht',
    floorPlanClickHint: 'Wählen Sie einen Raum auf dem Grundriss für den 360°-Sprung',
    neighborhoodBtn: 'Umgebung',
    neighborhoodTitle: 'Lage- & Pendel-Analyse',
    walkMinSuffix: 'Min. zu Fuß',
    driveMinSuffix: 'Min. Fahrt',
    conciergeBtn: 'KI-Concierge',
    conciergeTitle: '24/7 KI-Immobilien-Concierge',
    conciergeSubtitle: 'Streng basiert auf verifizierten Objektdaten & Nachbarschafts-Infos',
    conciergePlaceholder: 'Fragen Sie nach Nebenkosten, Schulen, Parkplätzen, Räumen...',
    conciergeSend: 'Fragen',
    conciergeDisclaimer: 'Antworten basieren ausschließlich auf geprüften Objektdaten.',
    conciergeBookShowingCta: 'Private Besichtigung anfragen',
    conciergeStarterQuestions: [
      'Was sind die wichtigsten Eckdaten, Eigentumsform & Stellplätze?',
      'Welche Schulen, Parks und Restaurants liegen in der Nähe?',
      'Welche Räume bieten virtuelles Entrümpeln oder Living-Videos?',
    ],
    designMyRoomBtn: 'Raum Gestalten',
    designMyRoomTitle: 'Eigenen Einrichtungsstil Visualisieren',
    designMyRoomSubtitle: 'Beschreiben Sie Ihren Stil — exakt angepasst an echte Wände & Fenster.',
    designMyRoomPromptPlaceholder: 'z.B. Minimalistisches Wohnzimmer mit Eichenholz, Naturstein & warmem Licht...',
    designMyRoomSubmit: 'Meinen Stil Visualisieren',
    designMyRoomGenerating: 'Ihr Raumdesign wird erstellt...',
    designMyRoomBudgetLabel: 'Geschätztes Einrichtungs- / Umbau-Budget',
    designMyRoomLeadHint: 'E-Mail eingeben, um Ihre individuelle KI-Visualisierung freizuschalten.',
    mlsUnbrandedPill: 'Neutralisierte MLS-Ansicht',
  },
  ko: {
    floorPlanBtn: '평면도',
    floorPlanTitle: '인터랙티브 2D 평면도',
    floorPlanIllustrative: '건축 참고 평면도 · 방을 클릭하면 360° 뷰로 이동합니다',
    floorPlanClickHint: '평면도에서 공간을 선택해 360° 투어로 바로 이동하세요',
    neighborhoodBtn: '주변 환경',
    neighborhoodTitle: '주변 인프라 및 교통 정보',
    walkMinSuffix: '분 도보',
    driveMinSuffix: '분 차량',
    conciergeBtn: 'AI 컨시어지',
    conciergeTitle: '24시간 AI 부동산 컨시어지',
    conciergeSubtitle: '검증된 매물 정보와 주변 환경 데이터에만 기반해 답변합니다',
    conciergePlaceholder: '관리비, 학군, 주차, 교통편 등을 물어보세요...',
    conciergeSend: '질문하기',
    conciergeDisclaimer: '답변은 검증된 매물 정보에 엄격히 기반합니다.',
    conciergeBookShowingCta: '담당 중개사 프라이빗 투어 신청',
    conciergeStarterQuestions: [
      '면적, 소유권 형태 및 주차 조건은 어떻게 되나요?',
      '인근 학교, 공원 및 편의시설 정보를 알려주세요.',
      '가상 비우기나 라이프스타일 모션 영상이 있는 방은 어디인가요?',
    ],
    designMyRoomBtn: '내 스타일로 꾸미기',
    designMyRoomTitle: '이 공간에 나만의 인테리어 적용하기',
    designMyRoomSubtitle: '실제 벽면과 창문 구조를 그대로 유지하며 원하는 스타일을 시각화합니다.',
    designMyRoomPromptPlaceholder: '예: 따뜻한 우드 톤과 크림 소파가 어우러진 모던 미니멀 거실...',
    designMyRoomSubmit: '내 스타일 시각화',
    designMyRoomGenerating: '맞춤형 인테리어 렌더링 중...',
    designMyRoomBudgetLabel: '예상 인테리어 / 리모델링 예산',
    designMyRoomLeadHint: '이메일을 입력하면 맞춤 AI 인테리어 이미지를 확인할 수 있습니다.',
    mlsUnbrandedPill: 'MLS 무브랜드 보기',
  },
  pt: {
    floorPlanBtn: 'Planta 2D',
    floorPlanTitle: 'Planta Baixa Interativa 2D',
    floorPlanIllustrative: 'Planta ilustrativa · Clique em qualquer ambiente para visitar em 360°',
    floorPlanClickHint: 'Selecione um cômodo na planta para ir direto à visão 360°',
    neighborhoodBtn: 'Bairro',
    neighborhoodTitle: 'Inteligência de Bairro e Mobilidade',
    walkMinSuffix: 'min a pé',
    driveMinSuffix: 'min de carro',
    conciergeBtn: 'Concierge IA',
    conciergeTitle: 'Concierge Imobiliário IA 24/7',
    conciergeSubtitle: 'Baseado estritamente nos dados verificados do imóvel e região',
    conciergePlaceholder: 'Pergunte sobre condomínio, escolas, vagas ou ambientes...',
    conciergeSend: 'Enviar',
    conciergeDisclaimer: 'Respostas baseadas apenas nos dados verificados do anúncio.',
    conciergeBookShowingCta: 'Agendar Visita Privada',
    conciergeStarterQuestions: [
      'Quais são os detalhes de metragem, propriedade e estacionamento?',
      'Como são as escolas, parques e comércio próximos?',
      'Quais ambientes têm Desocupação Virtual ou vídeos de vivência?',
    ],
    designMyRoomBtn: 'Decorar Esta Sala',
    designMyRoomTitle: 'Imagine Seu Próprio Estilo Aqui',
    designMyRoomSubtitle: 'Descreva sua visão — mantendo paredes, piso e janelas reais intactos.',
    designMyRoomPromptPlaceholder: 'Ex.: Sala contemporânea com madeira clara, sofá de linho e plantas...',
    designMyRoomSubmit: 'Visualizar Meu Estilo',
    designMyRoomGenerating: 'Renderizando seu projeto...',
    designMyRoomBudgetLabel: 'Orçamento Estimado de Decoração / Reforma',
    designMyRoomLeadHint: 'Informe seu e-mail para liberar sua visualização personalizada.',
    mlsUnbrandedPill: 'Modo MLS Sem Marca',
  },
  ru: {
    floorPlanBtn: 'План 2D',
    floorPlanTitle: 'Интерактивный 2D-план',
    floorPlanIllustrative: 'Архитектурная схема · Нажмите на комнату для перехода в 360°',
    floorPlanClickHint: 'Выберите комнату на плане для мгновенного перехода в 360°',
    neighborhoodBtn: 'Район',
    neighborhoodTitle: 'Инфраструктура и Транспорт',
    walkMinSuffix: 'мин пешком',
    driveMinSuffix: 'мин на авто',
    conciergeBtn: 'ИИ-Консьерж',
    conciergeTitle: 'Круглосуточный ИИ-консьерж объекта',
    conciergeSubtitle: 'Ответы строго по проверенным данным объекта и района',
    conciergePlaceholder: 'Спросите о расходах, школах, парковке или комнатах...',
    conciergeSend: 'Спросить',
    conciergeDisclaimer: 'Ответы основаны исключительно на проверенных данных объявления.',
    conciergeBookShowingCta: 'Запросить частный просмотр',
    conciergeStarterQuestions: [
      'Каковы основные характеристики, площадь и парковка?',
      'Какие школы, парки и кафе находятся поблизости?',
      'В каких комнатах есть виртуальная расчистка и видео жизни?',
    ],
    designMyRoomBtn: 'Мой Дизайн',
    designMyRoomTitle: 'Визуализируйте Свой Стиль в Этой Комнате',
    designMyRoomSubtitle: 'Опишите желаемый интерьер — с точным сохранением реальных стен и окон.',
    designMyRoomPromptPlaceholder: 'Например: современный скандинавский стиль со светлым дубом и диваном...',
    designMyRoomSubmit: 'Показать Мой Стиль',
    designMyRoomGenerating: 'Создаём визуализацию...',
    designMyRoomBudgetLabel: 'Ориентировочный бюджет декора / ремонта',
    designMyRoomLeadHint: 'Введите email, чтобы открыть персональную AI-визуализацию.',
    mlsUnbrandedPill: 'Режим MLS без бренда',
  },
}

/**
 * Concise localized overrides for the 7 expanded global buyer languages (`zh`, `ar`, `fr`, `de`, `ko`, `pt`, `ru`).
 * Merged cleanly onto the English `PlayerLocalizedStrings` base so every UI label across all 11 languages renders natively.
 */
export interface ExpandedLangPatch {
  compassFull: { N: string; E: string; S: string; W: string }
  header: {
    inquireShort: string
    specs: string
    beds: string
    baths: string
    refPrefix: string
    approxLocalized: string
    previewBadge: string
  }
  stage: {
    aiEnhancedShort: string
    originalShort: string
    verifiedOriginalFull: string
    verified360AsIs: string
    sourcePhotosShort: string
    sourcePhotosFull: string
    mode360Live: string
    mode360View: string
    decor360Prefix: string
    realRoomAsIs: string
    virtuallyStagedShort: string
    virtuallyStagedDecorDisclosure: string
    virtualDeclutterDisclosure: string
    compare360BeforeAfter: string
    exitCompare360Wipe: string
    loading360Panorama: string
    switching360Decor: string
    sourceCapturesHeading: string
    sourceCapturesBadge: string
    livingMotionPrefix: string
    returnTo360Orbit: string
    livingMotionDisclosure: string
    compare: string
    exitCompare: string
  }
  guideBar: {
    voiceGuide: string
    agentSync: string
    play: string
    pause: string
    listen: string
    replay: string
  }
  dock: {
    tourMenu: string
    spacesLabel: string
    deepDiveLabel: string
    languageLabel: string
    autoLabel: string
    shareLabel: string
    copyLink: string
    linkCopied: string
  }
  styles: {
    as_is: string
    vacant_declutter: string
    modern_coastal: string
    japandi_zen: string
    warm_transitional: string
    scandinavian_minimal: string
    luxury_contemporary: string
    mediterranean_villa: string
    chefs_remodel: string
    old_money_estate: string
  }
}

export const EXPANDED_LANG_PATCHES: Record<
  Exclude<PropertyLanguageCode, 'en' | 'es' | 'ja' | 'th'>,
  ExpandedLangPatch
> = {
  zh: {
    compassFull: { N: '北', E: '东', S: '南', W: '西' },
    header: {
      inquireShort: '咨询预约',
      specs: '参数',
      beds: '卧室',
      baths: '卫浴',
      refPrefix: '编号 ',
      approxLocalized: '（本地化估算）',
      previewBadge: '预览',
    },
    stage: {
      aiEnhancedShort: 'AI 视觉',
      originalShort: '实景原图',
      verifiedOriginalFull: '已核验实拍原图',
      verified360AsIs: '实拍认证 · 360° 现状',
      sourcePhotosShort: '{count}张原图',
      sourcePhotosFull: '{count} 张原始实拍图',
      mode360Live: '360° 实时全景',
      mode360View: '360° 全景',
      decor360Prefix: '360° 软装方案:',
      realRoomAsIs: '实景房间（现状）',
      virtuallyStagedShort: '虚拟软装',
      virtuallyStagedDecorDisclosure: '虚拟软装 · 仅更换家具装饰',
      virtualDeclutterDisclosure: '虚拟清空 · 空房比例参考',
      compare360BeforeAfter: '360° 前后对比',
      exitCompare360Wipe: '退出对比',
      loading360Panorama: '正在加载 360° 全景...',
      switching360Decor: '正在切换 360° 软装...',
      sourceCapturesHeading: '已核验原始实拍照片',
      sourceCapturesBadge: '原始记录',
      livingMotionPrefix: '生活动态:',
      returnTo360Orbit: '返回 360° 全景',
      livingMotionDisclosure: '生活场景体验 · 示意动态演示',
      compare: '对比',
      exitCompare: '退出对比',
    },
    guideBar: {
      voiceGuide: '语音导览',
      agentSync: '经纪人讲解',
      play: '播放',
      pause: '暂停',
      listen: '收听导览',
      replay: '重播',
    },
    dock: {
      tourMenu: '导览菜单',
      spacesLabel: '空间',
      deepDiveLabel: '特色亮点',
      languageLabel: '语言',
      autoLabel: '自动导览',
      shareLabel: '分享',
      copyLink: '复制链接',
      linkCopied: '已复制',
    },
    styles: {
      as_is: '实景房间（现状）',
      vacant_declutter: '虚拟清空（空房）',
      modern_coastal: '现代海滨风',
      japandi_zen: '原木侘寂风',
      warm_transitional: '温暖轻奢风',
      scandinavian_minimal: '北欧极简风',
      luxury_contemporary: '现代奢华风',
      mediterranean_villa: '地中海庄园风',
      chefs_remodel: '主厨厨房改造',
      old_money_estate: '经典庄园风',
    },
  },
  ar: {
    compassFull: { N: 'شمال', E: 'شرق', S: 'جنوب', W: 'غرب' },
    header: {
      inquireShort: 'استفسار',
      specs: 'المواصفات',
      beds: 'غرف',
      baths: 'حمامات',
      refPrefix: 'مرجع ',
      approxLocalized: '(تقريبي محلي)',
      previewBadge: 'معاينة',
    },
    stage: {
      aiEnhancedShort: 'تصور ذكي',
      originalShort: 'أصلي',
      verifiedOriginalFull: 'صورة أصلية موثقة',
      verified360AsIs: 'التقاط حقيقي موثق · 360° كما هو',
      sourcePhotosShort: '{count} صور',
      sourcePhotosFull: '{count} صور أصلية',
      mode360Live: '360° مباشر',
      mode360View: 'عرض 360°',
      decor360Prefix: 'ديكور 360°:',
      realRoomAsIs: 'الغرفة الحقيقية (كما هي)',
      virtuallyStagedShort: 'تأثيث افتراضي',
      virtuallyStagedDecorDisclosure: 'تأثيث افتراضي · ديكور فقط',
      virtualDeclutterDisclosure: 'إفراغ افتراضي · غرفة فارغة',
      compare360BeforeAfter: 'مقارنة 360° قبل/بعد',
      exitCompare360Wipe: 'إنهاء المقارنة',
      loading360Panorama: 'جارٍ تحميل بانوراما 360°...',
      switching360Decor: 'جارٍ تبديل ديكور 360°...',
      sourceCapturesHeading: 'الصور الأصلية الموثقة',
      sourceCapturesBadge: 'صور غير معدلة',
      livingMotionPrefix: 'مشاهد المعيشة:',
      returnTo360Orbit: 'العودة إلى 360°',
      livingMotionDisclosure: 'تجربة معيشة · عرض حركي توضيحي',
      compare: 'مقارنة',
      exitCompare: 'إغلاق المقارنة',
    },
    guideBar: {
      voiceGuide: 'الدليل الصوتي',
      agentSync: 'عرض الوكيل',
      play: 'تشغيل',
      pause: 'إيقاف مؤقت',
      listen: 'استمع',
      replay: 'إعادة',
    },
    dock: {
      tourMenu: 'قائمة الجولة',
      spacesLabel: 'المساحات',
      deepDiveLabel: 'المزايا',
      languageLabel: 'اللغة',
      autoLabel: 'تلقائي',
      shareLabel: 'مشاركة',
      copyLink: 'نسخ الرابط',
      linkCopied: 'تم النسخ',
    },
    styles: {
      as_is: 'الغرفة الحقيقية (كما هي)',
      vacant_declutter: 'إفراغ افتراضي (فارغ)',
      modern_coastal: 'ساحلي عصري',
      japandi_zen: 'جابندي عضوي',
      warm_transitional: 'كلاسيكي دافئ',
      scandinavian_minimal: 'إسكندنافي بسيط',
      luxury_contemporary: 'فخامة عصرية',
      mediterranean_villa: 'فيلا متوسطية',
      chefs_remodel: 'تجديد المطبخ',
      old_money_estate: 'قصر كلاسيكي',
    },
  },
  fr: {
    compassFull: { N: 'Nord', E: 'Est', S: 'Sud', W: 'Ouest' },
    header: {
      inquireShort: 'Visiter',
      specs: 'Détails',
      beds: 'Ch.',
      baths: 'Sdb',
      refPrefix: 'Réf. ',
      approxLocalized: '(Approx. localisé)',
      previewBadge: 'Aperçu',
    },
    stage: {
      aiEnhancedShort: 'Vision IA',
      originalShort: 'Original',
      verifiedOriginalFull: 'Photo Originale Vérifiée',
      verified360AsIs: 'Capture Réelle Vérifiée · 360° Tel Quel',
      sourcePhotosShort: '{count} Photos',
      sourcePhotosFull: '{count} Photos Originales',
      mode360Live: '360° en Direct',
      mode360View: 'Vue 360°',
      decor360Prefix: 'DÉCO 360° :',
      realRoomAsIs: 'Pièce Réelle (Telle Quelle)',
      virtuallyStagedShort: 'Home Staging IA',
      virtuallyStagedDecorDisclosure: 'Home Staging Virtuel · Décor Uniquement',
      virtualDeclutterDisclosure: 'Désencombrement Virtuel · Pièce Vide',
      compare360BeforeAfter: 'Comparer 360° Avant/Après',
      exitCompare360Wipe: 'Quitter la Comparaison',
      loading360Panorama: 'Chargement du panorama 360°...',
      switching360Decor: 'Changement du décor 360°...',
      sourceCapturesHeading: 'Photos Originales Non Modifiées',
      sourceCapturesBadge: 'Captures Source',
      livingMotionPrefix: 'SCÈNES DE VIE :',
      returnTo360Orbit: 'Retour à la Vue 360°',
      livingMotionDisclosure: 'Expérience de Vie · Animation Illustrative',
      compare: 'Comparer',
      exitCompare: 'Fermer',
    },
    guideBar: {
      voiceGuide: 'Guide Audio',
      agentSync: 'Présentation Agent',
      play: 'Lire',
      pause: 'Pause',
      listen: 'Écouter',
      replay: 'Rejouer',
    },
    dock: {
      tourMenu: 'Menu Visite',
      spacesLabel: 'Pièces',
      deepDiveLabel: 'Points Forts',
      languageLabel: 'Langue',
      autoLabel: 'Auto',
      shareLabel: 'Partager',
      copyLink: 'Copier le Lien',
      linkCopied: 'Copié',
    },
    styles: {
      as_is: 'Pièce Réelle (Telle Quelle)',
      vacant_declutter: 'Désencombrement (Vide)',
      modern_coastal: 'Côtier Moderne',
      japandi_zen: 'Japandi Organique',
      warm_transitional: 'Chaleureux Contemporain',
      scandinavian_minimal: 'Scandinave Épuré',
      luxury_contemporary: 'Luxe Contemporain',
      mediterranean_villa: 'Villa Méditerranéenne',
      chefs_remodel: 'Cuisine de Chef',
      old_money_estate: 'Domaine Classique',
    },
  },
  de: {
    compassFull: { N: 'Nord', E: 'Ost', S: 'Süd', W: 'West' },
    header: {
      inquireShort: 'Anfragen',
      specs: 'Daten',
      beds: 'Zi.',
      baths: 'Bad',
      refPrefix: 'Ref. ',
      approxLocalized: '(Ca. umgerechnet)',
      previewBadge: 'Vorschau',
    },
    stage: {
      aiEnhancedShort: 'KI-Vision',
      originalShort: 'Original',
      verifiedOriginalFull: 'Verifiziertes Originalfoto',
      verified360AsIs: 'Echte Aufnahme · 360° Ist-Zustand',
      sourcePhotosShort: '{count} Fotos',
      sourcePhotosFull: '{count} Originalfotos',
      mode360Live: '360° Live',
      mode360View: '360°-Ansicht',
      decor360Prefix: '360°-STIL:',
      realRoomAsIs: 'Echter Raum (Ist-Zustand)',
      virtuallyStagedShort: 'Virtuelles Staging',
      virtuallyStagedDecorDisclosure: 'Virtuell Möbliert · Nur Dekor',
      virtualDeclutterDisclosure: 'Virtuell Entrümpelt · Leerer Raum',
      compare360BeforeAfter: '360° Vorher/Nachher',
      exitCompare360Wipe: 'Vergleich beenden',
      loading360Panorama: '360°-Panorama wird geladen...',
      switching360Decor: '360°-Stil wird gewechselt...',
      sourceCapturesHeading: 'Unbearbeitete Originalaufnahmen',
      sourceCapturesBadge: 'Originalfotos',
      livingMotionPrefix: 'WOHNLEBEN:',
      returnTo360Orbit: 'Zurück zur 360°-Ansicht',
      livingMotionDisclosure: 'Wohnerlebnis · Illustratives Lifestyle-Video',
      compare: 'Vergleichen',
      exitCompare: 'Beenden',
    },
    guideBar: {
      voiceGuide: 'Audio-Guide',
      agentSync: 'Makler-Präsentation',
      play: 'Abspielen',
      pause: 'Pause',
      listen: 'Anhören',
      replay: 'Wiederholen',
    },
    dock: {
      tourMenu: 'Tour-Menü',
      spacesLabel: 'Räume',
      deepDiveLabel: 'Highlights',
      languageLabel: 'Sprache',
      autoLabel: 'Auto',
      shareLabel: 'Teilen',
      copyLink: 'Link kopieren',
      linkCopied: 'Kopiert',
    },
    styles: {
      as_is: 'Echter Raum (Ist-Zustand)',
      vacant_declutter: 'Virtuell Leer',
      modern_coastal: 'Modern Coastal',
      japandi_zen: 'Organic Japandi',
      warm_transitional: 'Warm Modern',
      scandinavian_minimal: 'Skandinavisch',
      luxury_contemporary: 'Luxus Modern',
      mediterranean_villa: 'Mediterran',
      chefs_remodel: 'Küchen-Umbau',
      old_money_estate: 'Klassisches Anwesen',
    },
  },
  ko: {
    compassFull: { N: '북', E: '동', S: '남', W: '서' },
    header: {
      inquireShort: '문의',
      specs: '상세',
      beds: '침실',
      baths: '욕실',
      refPrefix: '매물번호 ',
      approxLocalized: '(현지 환산)',
      previewBadge: '미리보기',
    },
    stage: {
      aiEnhancedShort: 'AI 비전',
      originalShort: '원본',
      verifiedOriginalFull: '검증된 실사 원본 사진',
      verified360AsIs: '실사 인증 · 360° 현재 상태',
      sourcePhotosShort: '원본 {count}장',
      sourcePhotosFull: '원본 실사 사진 {count}장',
      mode360Live: '360° 라이브',
      mode360View: '360° 보기',
      decor360Prefix: '360° 인테리어:',
      realRoomAsIs: '실제 공간 (현재)',
      virtuallyStagedShort: '가상 홈스테이징',
      virtuallyStagedDecorDisclosure: '가상 스테이징 · 가구/데코 전용',
      virtualDeclutterDisclosure: '가상 비우기 · 빈 공간 기준',
      compare360BeforeAfter: '360° 전/후 비교',
      exitCompare360Wipe: '비교 종료',
      loading360Panorama: '360° 파노라마 불러오는 중...',
      switching360Decor: '360° 인테리어 전환 중...',
      sourceCapturesHeading: '원본 실사 촬영 사진',
      sourceCapturesBadge: '무보정 원본',
      livingMotionPrefix: '라이프 모션:',
      returnTo360Orbit: '360° 뷰로 돌아가기',
      livingMotionDisclosure: '라이프스타일 체험 · 연출 모션 영상',
      compare: '비교',
      exitCompare: '닫기',
    },
    guideBar: {
      voiceGuide: '음성 가이드',
      agentSync: '중개사 설명',
      play: '재생',
      pause: '일시정지',
      listen: '음성 듣기',
      replay: '다시 듣기',
    },
    dock: {
      tourMenu: '투어 메뉴',
      spacesLabel: '공간',
      deepDiveLabel: '주요 특징',
      languageLabel: '언어',
      autoLabel: '자동',
      shareLabel: '공유',
      copyLink: '링크 복사',
      linkCopied: '복사됨',
    },
    styles: {
      as_is: '실제 공간 (현재)',
      vacant_declutter: '가상 비우기 (공실)',
      modern_coastal: '모던 코스탈',
      japandi_zen: '오가닉 재팬디',
      warm_transitional: '웜 트랜지셔널',
      scandinavian_minimal: '스칸디나비안 미니멀',
      luxury_contemporary: '럭셔리 컨템포러리',
      mediterranean_villa: '지중해 빌라',
      chefs_remodel: '셰프 주방 리모델링',
      old_money_estate: '클래식 에스테이트',
    },
  },
  pt: {
    compassFull: { N: 'Norte', E: 'Leste', S: 'Sul', W: 'Oeste' },
    header: {
      inquireShort: 'Contato',
      specs: 'Detalhes',
      beds: 'Quartos',
      baths: 'Banh.',
      refPrefix: 'Ref. ',
      approxLocalized: '(Aprox. convertido)',
      previewBadge: 'Prévia',
    },
    stage: {
      aiEnhancedShort: 'Visão IA',
      originalShort: 'Original',
      verifiedOriginalFull: 'Foto Original Verificada',
      verified360AsIs: 'Captura Real Verificada · 360° Atual',
      sourcePhotosShort: '{count} Fotos',
      sourcePhotosFull: '{count} Fotos Originais',
      mode360Live: '360° ao Vivo',
      mode360View: 'Ver 360°',
      decor360Prefix: 'DECORAÇÃO 360°:',
      realRoomAsIs: 'Ambiente Real (Atual)',
      virtuallyStagedShort: 'Decorado Virtualmente',
      virtuallyStagedDecorDisclosure: 'Decoração Virtual · Apenas Mobiliário',
      virtualDeclutterDisclosure: 'Desocupação Virtual · Ambiente Vazio',
      compare360BeforeAfter: 'Comparar 360° Antes/Depois',
      exitCompare360Wipe: 'Sair da Comparação',
      loading360Panorama: 'Carregando panorama 360°...',
      switching360Decor: 'Alterando decoração 360°...',
      sourceCapturesHeading: 'Fotos Originais Não Editadas',
      sourceCapturesBadge: 'Capturas Originais',
      livingMotionPrefix: 'VIDA EM MOVIMENTO:',
      returnTo360Orbit: 'Voltar para 360°',
      livingMotionDisclosure: 'Experiência de Morar · Vídeo Ilustrativo',
      compare: 'Comparar',
      exitCompare: 'Fechar',
    },
    guideBar: {
      voiceGuide: 'Guia de Áudio',
      agentSync: 'Apresentação Corretor',
      play: 'Reproduzir',
      pause: 'Pausar',
      listen: 'Ouvir',
      replay: 'Repetir',
    },
    dock: {
      tourMenu: 'Menu do Tour',
      spacesLabel: 'Ambientes',
      deepDiveLabel: 'Destaques',
      languageLabel: 'Idioma',
      autoLabel: 'Auto',
      shareLabel: 'Compartilhar',
      copyLink: 'Copiar Link',
      linkCopied: 'Copiado',
    },
    styles: {
      as_is: 'Ambiente Real (Atual)',
      vacant_declutter: 'Desocupação Virtual (Vazio)',
      modern_coastal: 'Costeiro Moderno',
      japandi_zen: 'Japandi Orgânico',
      warm_transitional: 'Contemporâneo Aconchegante',
      scandinavian_minimal: 'Escandinavo Minimal',
      luxury_contemporary: 'Luxo Contemporâneo',
      mediterranean_villa: 'Villa Mediterrânea',
      chefs_remodel: 'Cozinha Gourmet',
      old_money_estate: 'Residência Clássica',
    },
  },
  ru: {
    compassFull: { N: 'Север', E: 'Восток', S: 'Юг', W: 'Запад' },
    header: {
      inquireShort: 'Связаться',
      specs: 'Детали',
      beds: 'Спальни',
      baths: 'Ванные',
      refPrefix: 'Лот ',
      approxLocalized: '(Ориентир.)',
      previewBadge: 'Предпросмотр',
    },
    stage: {
      aiEnhancedShort: 'AI-Дизайн',
      originalShort: 'Оригинал',
      verifiedOriginalFull: 'Проверенное оригинальное фото',
      verified360AsIs: 'Реальная съёмка · 360° Как есть',
      sourcePhotosShort: '{count} фото',
      sourcePhotosFull: '{count} исходных фото',
      mode360Live: '360° Живой',
      mode360View: 'Обзор 360°',
      decor360Prefix: 'ДЕКОР 360°:',
      realRoomAsIs: 'Реальная комната',
      virtuallyStagedShort: 'Виртуальный декор',
      virtuallyStagedDecorDisclosure: 'Виртуальный декор · Только мебель',
      virtualDeclutterDisclosure: 'Виртуальная расчистка · Пустая комната',
      compare360BeforeAfter: 'Сравнить 360° До/После',
      exitCompare360Wipe: 'Выйти из сравнения',
      loading360Panorama: 'Загрузка 360° панорамы...',
      switching360Decor: 'Смена декора 360°...',
      sourceCapturesHeading: 'Оригинальные исходные фотографии',
      sourceCapturesBadge: 'Без обработки',
      livingMotionPrefix: 'ЖИЗНЬ В КАДРЕ:',
      returnTo360Orbit: 'Вернуться в 360°',
      livingMotionDisclosure: 'Сценарий жизни · Иллюстративное видео',
      compare: 'Сравнить',
      exitCompare: 'Закрыть',
    },
    guideBar: {
      voiceGuide: 'Аудиогид',
      agentSync: 'Видео агента',
      play: 'Старт',
      pause: 'Пауза',
      listen: 'Слушать',
      replay: 'Повтор',
    },
    dock: {
      tourMenu: 'Меню тура',
      spacesLabel: 'Комнаты',
      deepDiveLabel: 'Особенности',
      languageLabel: 'Язык',
      autoLabel: 'Авто',
      shareLabel: 'Поделиться',
      copyLink: 'Копировать',
      linkCopied: 'Скопировано',
    },
    styles: {
      as_is: 'Реальная комната',
      vacant_declutter: 'Виртуальная расчистка',
      modern_coastal: 'Современный прибрежный',
      japandi_zen: 'Органический джапанди',
      warm_transitional: 'Тёплый современный',
      scandinavian_minimal: 'Скандинавский минимализм',
      luxury_contemporary: 'Современный люкс',
      mediterranean_villa: 'Средиземноморская вилла',
      chefs_remodel: 'Дизайн кухни',
      old_money_estate: 'Классическая резиденция',
    },
  },
}
