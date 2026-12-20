import { getOptionalDemoMediaUrl } from './demoMediaUrls'
import type { CorePropertyLanguageCode, PropertyLanguageCode } from './types'
import { getLandingCurrencyConfig } from '@/lib/i18n/landingCurrency'

/** Slides whose 4K artwork displays currency figures ($29 / $149) and have per-language WebP variants */
export const CURRENCY_LOCALIZED_SLIDE_STEPS = [1, 5] as const

export interface WorkflowCurrencyMeta {
  code: string
  symbol: string
  badgeLabel: string
  blueprintPass: string
  automated4k: string
  estateBenchmark: string
}

export const WORKFLOW_CURRENCY_BY_LANG: Partial<Record<PropertyLanguageCode, WorkflowCurrencyMeta>> & {
  en: WorkflowCurrencyMeta
} = {
  en: {
    code: 'USD',
    symbol: '$',
    badgeLabel: 'USD ($)',
    blueprintPass: '$29',
    automated4k: '$149',
    estateBenchmark: '$8M',
  },
  es: {
    code: 'MXN',
    symbol: 'MX$',
    badgeLabel: 'MXN (MX$)',
    blueprintPass: 'MX$547',
    automated4k: 'MX$2,809',
    estateBenchmark: 'MX$150M',
  },
  ja: {
    code: 'JPY',
    symbol: '¥',
    badgeLabel: 'JPY (¥)',
    blueprintPass: '¥4,495',
    automated4k: '¥23,095',
    estateBenchmark: '¥12.4億',
  },
  th: {
    code: 'THB',
    symbol: '฿',
    badgeLabel: 'THB (฿)',
    blueprintPass: '฿986',
    automated4k: '฿5,066',
    estateBenchmark: '฿272M',
  },
}

export function getWorkflowCurrencyForLang(lang: PropertyLanguageCode): WorkflowCurrencyMeta {
  const cfg = getLandingCurrencyConfig(lang)
  const meta = WORKFLOW_CURRENCY_BY_LANG[lang] ?? WORKFLOW_CURRENCY_BY_LANG.en
  return {
    ...meta,
    code: cfg.code,
    symbol: cfg.symbol,
  }
}

export function getWorkflowSlideImageUrl(
  slide: Pick<WorkflowPresentationSlide, 'stepNumber' | 'image4kUrl'>,
  lang: PropertyLanguageCode
): string {
  if (
    lang !== 'en' &&
    (CURRENCY_LOCALIZED_SLIDE_STEPS as readonly number[]).includes(slide.stepNumber)
  ) {
    const padded = String(slide.stepNumber).padStart(2, '0')
    return `/images/property-tours/workflow/slide-${padded}-4k-${lang}.webp`
  }
  return slide.image4kUrl
}

export interface WorkflowPresentationSlideLocale {
  stageTag: string
  title: string
  subtitle: string
  bullets: readonly [string, string, string]
  script: string
}

export interface WorkflowPresentationSlide {
  id: string
  stepNumber: number
  image4kUrl: string
  /** Target reading / presenter duration in seconds (used for silent-captions auto-advance) */
  defaultDurationSec: number
  /** Accent hex color for stage pill and progress highlight */
  accentHex: string
  /** Optional quick link CTA relevant to this workflow stage */
  liveDemoHref?: string
  liveDemoLabelByLang?: Partial<Record<PropertyLanguageCode, string>>
  locales: Partial<Record<PropertyLanguageCode, WorkflowPresentationSlideLocale>> & {
    en: WorkflowPresentationSlideLocale
  }
}

export interface WorkflowDeckUiStrings {
  pageEyebrow: string
  pageTitle: string
  pageSubtitle: string
  zeroSpendBadge: string
  downloadPdf: string
  openLiveTour: string
  openCustomizer: string
  openStorefront: string
  play: string
  pause: string
  autoPlay: string
  prevSlide: string
  nextSlide: string
  inspect4k: string
  closeLightbox: string
  presenterLabel: string
  presenterTitle: string
  captionsModeBadge: string
  studioAudioBadge: string
  keyTakeaways: string
  proportionalBannerTitle: string
  proportionalBannerBody: string
  feedbackTitle: string
  feedbackSubtitle: string
  feedbackNameLabel: string
  feedbackEmailLabel: string
  feedbackRoleLabel: string
  feedbackNotesLabel: string
  feedbackNotesPlaceholder: string
  feedbackSubmitBtn: string
  feedbackSuccessTitle: string
  feedbackSuccessBody: string
}

export const WORKFLOW_DECK_UI_STRINGS: Partial<Record<PropertyLanguageCode, WorkflowDeckUiStrings>> & {
  en: WorkflowDeckUiStrings
} = {
  en: {
    pageEyebrow: '4K Real Estate Production Workflow Presentation · Zero Generation Spend',
    pageTitle: 'From $29 Blueprint Purchase to Custom White-Label Property Tour',
    pageSubtitle:
      'Step through the complete 8-stage SceneFlow Real Estate pipeline — showing how agents, sellers, and Video Service Providers turn ordinary listing photos into Motion Video Masters, Automated 4K Masters, and optional SceneFlow Immersive Tours™ for everything from a 2-bedroom condo (~10 min) to an $8M estate.',
    zeroSpendBadge: 'Control Group Walkthrough · 0 Live Credits',
    downloadPdf: 'Download Bilingual PDF Guide (EN / ไทย)',
    openLiveTour: 'Open Live Buyer Tour (/tour/demo)',
    openCustomizer: 'Open Tour Customizer (/property-tours)',
    openStorefront: 'Sample White-Label Storefront (/showcase)',
    play: 'Play Deck',
    pause: 'Pause',
    autoPlay: 'Auto-Advance',
    prevSlide: 'Previous',
    nextSlide: 'Next',
    inspect4k: 'Inspect 4K Slide',
    closeLightbox: 'Close 4K View',
    presenterLabel: 'Elena Vance · Real Estate Workflow Presenter',
    presenterTitle: 'SceneFlow Studio Walkthrough',
    captionsModeBadge: 'Captions Mode · Studio Audio Drop-In Ready',
    studioAudioBadge: 'Studio Presenter Audio Active',
    keyTakeaways: 'Stage Highlights',
    proportionalBannerTitle: 'Right-Sized for Every Listing — Not Exclusive to $8M Estates',
    proportionalBannerBody:
      'Production cost scales directly and proportionately with the number of spaces (e.g., 10–15 min for a 2-bedroom condo covering rooms, building amenities & neighborhood vs. 60 min for a 9-space estate).',
    feedbackTitle: 'Agent Control Group Feedback',
    feedbackSubtitle:
      'Share your candid reactions on buyer value, proportional condo-to-estate pricing, and the end-of-production Tour Customizer before our next production batch.',
    feedbackNameLabel: 'Your Name',
    feedbackEmailLabel: 'Email Address',
    feedbackRoleLabel: 'Market / Listing Focus',
    feedbackNotesLabel: 'Candid Feedback & Questions',
    feedbackNotesPlaceholder:
      'Which stage stands out most? Would you use this for 2-bedroom condos, single-family homes, or luxury listings?',
    feedbackSubmitBtn: 'Send Control Group Feedback',
    feedbackSuccessTitle: 'Thank You — Feedback Recorded!',
    feedbackSuccessBody:
      'Your insights have been routed directly to the SceneFlow Studio team to guide our Real Estate launch.',
  },
  es: {
    pageEyebrow: 'Presentación 4K del Flujo Inmobiliario · Sin Gasto de Créditos',
    pageTitle: 'Desde el Blueprint de MX$547 hasta Tu Tour Inmobiliario White-Label',
    pageSubtitle:
      'Recorra las 8 etapas completas del flujo inmobiliario de SceneFlow: cómo agentes, propietarios y estudios transforman fotos reales en Videos Motion Master, 4K Automatizados y SceneFlow Immersive Tours™ opcionales — desde un departamento de 2 recámaras (~10 min) hasta una residencia de lujo.',
    zeroSpendBadge: 'Recorrido Grupo Piloto · 0 Créditos en Vivo',
    downloadPdf: 'Descargar Guía PDF Bilingüe (EN / ไทย)',
    openLiveTour: 'Abrir Tour en Vivo (/tour/demo)',
    openCustomizer: 'Personalizador de Tour (/property-tours)',
    openStorefront: 'Tienda White-Label (/showcase)',
    play: 'Reproducir',
    pause: 'Pausar',
    autoPlay: 'Avance Automático',
    prevSlide: 'Anterior',
    nextSlide: 'Siguiente',
    inspect4k: 'Ver en 4K',
    closeLightbox: 'Cerrar vista 4K',
    presenterLabel: 'Elena Vance · Presentadora del Flujo Inmobiliario',
    presenterTitle: 'Recorrido SceneFlow Studio',
    captionsModeBadge: 'Modo Subtítulos · Audio de Estudio Listo para Subir',
    studioAudioBadge: 'Audio de Estudio Activo',
    keyTakeaways: 'Puntos Clave de esta Etapa',
    proportionalBannerTitle: 'Accesible para Todo Tipo de Propiedad — No Solo Mansiones de MX$150M',
    proportionalBannerBody:
      'El costo de producción escala de forma directamente proporcional al número de espacios (ej. 10–15 min para un departamento de 2 recámaras con amenidades y vecindario vs. 60 min para una mansión de 9 espacios).',
    feedbackTitle: 'Comentarios del Grupo Piloto de Agentes',
    feedbackSubtitle:
      'Comparta su opinión sincera sobre el valor para compradores, el costo proporcional para departamentos y casas, y el personalizador de tours.',
    feedbackNameLabel: 'Su Nombre',
    feedbackEmailLabel: 'Correo Electrónico',
    feedbackRoleLabel: 'Mercado / Tipo de Propiedades',
    feedbackNotesLabel: 'Comentarios y Sugerencias',
    feedbackNotesPlaceholder:
      '¿Qué etapa le aporta más valor? ¿Lo usaría en departamentos de 2 recámaras, casas familiares o propiedades de lujo?',
    feedbackSubmitBtn: 'Enviar Comentarios del Piloto',
    feedbackSuccessTitle: '¡Gracias — Comentarios Recibidos!',
    feedbackSuccessBody:
      'Sus observaciones han sido enviadas al equipo de SceneFlow Studio para perfeccionar el lanzamiento inmobiliario.',
  },
  ja: {
    pageEyebrow: '4K 不動産制作ワークフロー・プレゼンテーション · 生成クレジット消費ゼロ',
    pageTitle: '¥4,495ブループリント購入から、自社ブランド・物件ツアーのカスタマイズまで',
    pageSubtitle:
      'SceneFlowの不動産制作パイプライン全8ステップを4Kスライドで解説。2LDKマンション（約10〜15分）から高級邸宅（60分）まで、実際の物件写真からモーション動画マスター、自動4Kマスター、そしてオプションのSceneFlow Immersive Tour™を制作・公開する流れをご覧いただけます。',
    zeroSpendBadge: 'エージェント検証グループ向け · ライブクレジット消費 0',
    downloadPdf: 'ガイドPDFをダウンロード (EN / ไทย)',
    openLiveTour: 'ライブ体験ツアー (/tour/demo)',
    openCustomizer: 'ツアーカスタマイズ (/property-tours)',
    openStorefront: 'ホワイトラベル店舗例 (/showcase)',
    play: '再生',
    pause: '一時停止',
    autoPlay: '自動送り',
    prevSlide: '前へ',
    nextSlide: '次へ',
    inspect4k: '4K拡大表示',
    closeLightbox: '4K表示を閉じる',
    presenterLabel: 'エレナ・ヴァンス · 不動産ワークフロー案内',
    presenterTitle: 'SceneFlow Studio 解説プレゼン',
    captionsModeBadge: '字幕モード · スタジオ音声差し替え対応',
    studioAudioBadge: 'スタジオ音声再生中',
    keyTakeaways: 'このステップのポイント',
    proportionalBannerTitle: '約12.4億円の豪邸専用ではありません — 空間数に応じた比例コスト',
    proportionalBannerBody:
      '制作コストは空間数と収録分数に比例します（2LDKマンションの室内＋共用施設＋周辺環境で約10〜15分、大型邸宅で60分）。一般的な分譲マンションや戸建てでも導入可能です。',
    feedbackTitle: 'エージェント検証グループ・フィードバック',
    feedbackSubtitle:
      '購入者への訴求力、マンションから豪邸までの比例コスト、ツアーカスタマイズ機能について率直なご意見をお聞かせください。',
    feedbackNameLabel: 'お名前',
    feedbackEmailLabel: 'メールアドレス',
    feedbackRoleLabel: '主な取扱物件・エリア',
    feedbackNotesLabel: 'ご感想・ご要望',
    feedbackNotesPlaceholder:
      'どのステップが最も魅力的でしたか？2LDKマンションや一般戸建てでの活用イメージなどをお聞かせください。',
    feedbackSubmitBtn: 'フィードバックを送信',
    feedbackSuccessTitle: 'ご回答ありがとうございます！',
    feedbackSuccessBody:
      'いただいたご意見はSceneFlow Studioチームに共有され、製品改善に活かされます。',
  },
  th: {
    pageEyebrow: 'พรีเซนเทชันขั้นตอนการผลิตทัวร์อสังหาฯ ระดับ 4K · ไม่เสียเครดิตผลิตจริง',
    pageTitle: 'ตั้งแต่ซื้อ Blueprint ฿986 จนถึงเครื่องมือปรับแต่งทัวร์อสังหาฯ ใต้แบรนด์คุณ',
    pageSubtitle:
      'เจาะลึกทั้ง 8 ขั้นตอนการทำงานของ SceneFlow สำหรับอสังหาริมทรัพย์ — ตั้งแต่คอนโด 2 ห้องนอน (~10–15 นาที รวมส่วนกลางและทำเล) ไปจนถึงบ้านหรูระดับ 60 นาที เปลี่ยนภาพถ่ายจริงเป็นวิดีโอ Motion Master, วิดีโอ 4K อัตโนมัติ และ SceneFlow Immersive Tour™ ได้ในระบบเดียว',
    zeroSpendBadge: 'สำหรับกลุ่มตัวแทนทดลอง · ใช้ 0 เครดิต',
    downloadPdf: 'ดาวน์โหลดคู่มือ PDF (EN / ไทย)',
    openLiveTour: 'เปิดชมทัวร์จริง (/tour/demo)',
    openCustomizer: 'เครื่องมือปรับแต่งทัวร์ (/property-tours)',
    openStorefront: 'ตัวอย่างหน้าร้าน White-Label (/showcase)',
    play: 'เริ่มนำเสนอ',
    pause: 'หยุดชั่วคราว',
    autoPlay: 'เลื่อนอัตโนมัติ',
    prevSlide: 'ก่อนหน้า',
    nextSlide: 'ถัดไป',
    inspect4k: 'ขยายดูภาพ 4K',
    closeLightbox: 'ปิดหน้าต่าง 4K',
    presenterLabel: 'เอเลน่า แวนซ์ · ผู้บรรยายขั้นตอนการทำงานอสังหาฯ',
    presenterTitle: 'พรีเซนเทชัน SceneFlow Studio',
    captionsModeBadge: 'โหมดคำบรรยาย · พร้อมรองรับไฟล์เสียงสตูดิโอ',
    studioAudioBadge: 'กำลังเล่นเสียงบรรยายสตูดิโอ',
    keyTakeaways: 'จุดสำคัญในขั้นตอนนี้',
    proportionalBannerTitle: 'คุ้มค่าสำหรับอสังหาฯ ทุกระดับ — ไม่ใช่แค่บ้านหรู 272 ล้านบาท',
    proportionalBannerBody:
      'ต้นทุนการผลิตแปรผันตรงตามจำนวนพื้นที่และเวลา (เช่น คอนโด 2 ห้องนอน 3–4 พื้นที่รวมฟิตเนส/สระว่ายน้ำและทำเล ใช้เวลา 10–15 นาที เทียบกับคฤหาสน์ 60 นาที จึงมีต้นทุนที่จับต้องได้สำหรับทรัพย์ทั่วไป)',
    feedbackTitle: 'ส่งความคิดเห็นจากกลุ่มตัวแทนทดลอง',
    feedbackSubtitle:
      'แบ่งปันมุมมองของคุณต่อคุณค่าฝั่งผู้ซื้อ ต้นทุนตามสัดส่วนพื้นที่ (คอนโด–บ้านเดี่ยว–บ้านหรู) และเครื่องมือปรับแต่งทัวร์ก่อนเผยแพร่จริง',
    feedbackNameLabel: 'ชื่อของคุณ',
    feedbackEmailLabel: 'อีเมล',
    feedbackRoleLabel: 'ประเภททรัพย์ / ทำเลที่ดูแล',
    feedbackNotesLabel: 'ความคิดเห็นและข้อเสนอแนะ',
    feedbackNotesPlaceholder:
      'ขั้นตอนใดที่ช่วยปิดการขายได้มากที่สุด? คุณสนใจใช้กับคอนโด 2 ห้องนอน บ้านเดี่ยว หรือโครงการระดับไหนบ้าง?',
    feedbackSubmitBtn: 'ส่งความคิดเห็นกลุ่มทดลอง',
    feedbackSuccessTitle: 'ขอบคุณสำหรับความคิดเห็น!',
    feedbackSuccessBody:
      'ข้อมูลของคุณถูกส่งถึงทีม SceneFlow Studio เรียบร้อยแล้ว เพื่อนำไปพัฒนาให้ตอบโจทย์งานขายจริงยิ่งขึ้น',
  },
}

export const WORKFLOW_PRESENTATION_SLIDES: readonly WorkflowPresentationSlide[] = [
  {
    id: 'slide-01-storefront-entry',
    stepNumber: 1,
    image4kUrl: '/images/property-tours/workflow/slide-01-4k.webp',
    defaultDurationSec: 24,
    accentHex: '#DFB473',
    liveDemoHref: '/showcase',
    liveDemoLabelByLang: {
      en: 'Preview White-Label Storefront (/showcase)',
      es: 'Ver Tienda White-Label (/showcase)',
      ja: 'ホワイトラベル店舗を見る (/showcase)',
      th: 'ดูตัวอย่างหน้าร้าน White-Label (/showcase)',
    },
    locales: {
      en: {
        stageTag: 'Stage 01 · $29 Blueprint Pass',
        title: 'Low-Friction $29 Blueprint Entry Under Your Brand',
        subtitle:
          'Sellers and listing agents start in 3 minutes on your white-label storefront — with 100% of the $29 pass credited toward their final video or tour.',
        bullets: [
          'Showcases flagship Motion Video Masters up front while selling the $29 Blueprint Pass & $149 Automated 4K Master directly.',
          'Accessible for every listing tier — from a 2-bedroom condo (~10–15 min) to a luxury beachfront estate (60 min).',
          'Instant checkout triggers a private, branded intake link with zero manual sales calls required.',
        ],
        script:
          'Welcome to the SceneFlow Real Estate Production Workflow. Everything begins on a 100% white-label storefront branded to your agency or video studio. Instead of quoting thousands up front, sellers or listing agents start with a simple twenty-nine-dollar Blueprint Pass — fully credited toward their final production. Even though our showcase highlights an eight-million-dollar Malibu home, production cost scales proportionately with spaces, making this accessible for everyday two-bedroom condos and family homes alike.',
      },
      es: {
        stageTag: 'Etapa 01 · Pase Blueprint de MX$547',
        title: 'Entrada sin Fricción de MX$547 Bajo Tu Propia Marca',
        subtitle:
          'Propietarios y agentes comienzan en 3 minutos desde tu tienda white-label, con el 100% de los MX$547 acreditados a la producción final.',
        bullets: [
          'Muestra Videos Motion Master como objetivo principal mientras vende el Pase de MX$547 y el Máster 4K Automatizado (MX$2,809).',
          'Accesible para cualquier propiedad: desde un departamento de 2 recámaras (~10–15 min) hasta una residencia de lujo.',
          'El pago envía automáticamente un enlace privado de ingreso sin llamadas previas.',
        ],
        script:
          'Bienvenidos al flujo de producción inmobiliaria de SceneFlow. Todo comienza en una tienda cien por ciento white-label bajo la marca de su agencia o estudio. En lugar de cotizaciones complejas, el vendedor o agente inicia con un Pase Blueprint de quinientos cuarenta y siete pesos, totalmente acreditable a la producción final. Aunque nuestra muestra presenta una residencia frente al mar, el costo escala de forma proporcional al número de espacios, haciéndolo viable incluso para departamentos de dos recámaras.',
      },
      ja: {
        stageTag: 'ステップ 01 · ¥4,495 ブループリントパス',
        title: '自社ブランド店舗から¥4,495で始める低ハードル導入',
        subtitle:
          '売主様や担当エージェントはわずか3分で開始可能。¥4,495は最終制作費に100%充当されます。',
        bullets: [
          'フラッグシップのモーション動画を提示しつつ、¥4,495ブループリントと¥23,095自動4Kマスターをセルフ販売。',
          '2LDKマンション（約10〜15分）から高級邸宅（60分）まで、空間数に応じた比例コストで対応。',
          '決済直後に自社ブランド専用のヒアリングリンクを自動発行します。',
        ],
        script:
          'SceneFlowの不動産制作ワークフローへようこそ。すべては貴社ブランドのホワイトラベル店舗から始まります。高額な初期見積もりではなく、わずか四千四百九十五円のブループリントパスから開始でき、全額が最終制作費に充当されます。デモでは約十二億円の高級海辺邸宅を紹介していますが、コストは空間数に比例するため、一般的な二LDKマンションや戸建て物件にも無理なくご活用いただけます。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 1 · แพ็กเกจเริ่มต้น Blueprint ฿986',
        title: 'เริ่มต้นง่ายๆ เพียง ฿986 ผ่านหน้าร้านภายใต้แบรนด์ของคุณ',
        subtitle:
          'เจ้าของทรัพย์หรือตัวแทนเริ่มสั่งงานได้ภายใน 3 นาที โดยนำค่า Blueprint ฿986 ไปหักเป็นส่วนลดงานผลิตจริงได้เต็มจำนวน 100%',
        bullets: [
          'โชว์วิดีโอ Motion Master เป็นผลงานเป้าหมาย พร้อมเปิดขายแพ็กเกจ Blueprint ฿986 และ 4K อัตโนมัติ ฿5,066 ได้ทันที',
          'รองรับทรัพย์ทุกระดับ — ตั้งแต่คอนโด 2 ห้องนอน (~10–15 นาที) จนถึงคฤหาสน์หรู 60 นาที',
          'ระบบส่งลิงก์กรอกข้อมูลภายใต้แบรนด์คุณโดยอัตโนมัติหลังชำระเงิน ไม่ต้องรอทีมงานติดต่อกลับ',
        ],
        script:
          'ยินดีต้อนรับสู่ขั้นตอนการผลิตทัวร์และวิดีโออสังหาริมทรัพย์ของ SceneFlow ค่ะ ทุกอย่างเริ่มต้นบนหน้าร้าน White-Label ภายใต้แบรนด์ของคุณเอง แทนที่จะต้องเสนอราคาหลักแสนตั้งแต่แรก เจ้าของทรัพย์หรือตัวแทนสามารถเริ่มต้นด้วย Blueprint Pass เพียงเก้าร้อยแปดสิบหกบาท ซึ่งหักเป็นส่วนลดเต็มจำนวนได้ทันที และแม้ตัวอย่างของเราจะเป็นบ้านริมทะเลมูลค่าสองร้อยเจ็ดสิบสองล้านบาท แต่ต้นทุนผลิตแปรผันตามจำนวนพื้นที่ จึงใช้ได้คุ้มค่าตั้งแต่คอนโดสองห้องนอนไปจนถึงบ้านเดี่ยวและโครงการหรูเลยค่ะ',
      },
    },
  },
  {
    id: 'slide-02-guided-intake',
    stepNumber: 2,
    image4kUrl: '/images/property-tours/workflow/slide-02-4k.webp',
    defaultDurationSec: 24,
    accentHex: '#06b6d4',
    locales: {
      en: {
        stageTag: 'Stage 02 · Guided Real Estate Intake (~5 Min)',
        title: 'Paste Your Listing Outline — Including Amenities & Neighborhood',
        subtitle:
          'One-click Real Estate template captures rooms, condo building amenities (pool, gym, concierge), neighborhood perks, and buyer hooks in five minutes.',
        bullets: [
          'Copy-paste existing MLS/portal descriptions — no scriptwriting experience required.',
          'Captures extended selling features that close everyday condos: rooftop lounges, transit, cafes, and schools.',
          'AI asks targeted follow-up questions so high-value upgrades and lifestyle angles are never missed.',
        ],
        script:
          'In Stage Two, the agent or seller opens their guided intake link and pastes their existing listing description using our one-click Real Estate template. For a two-bedroom condo, they list the living room, kitchen, primary suite, plus extended selling features like the rooftop pool, fitness center, concierge, and walkable neighborhood cafes. Our AI asks smart follow-up questions in under five minutes so no selling point is overlooked.',
      },
      es: {
        stageTag: 'Etapa 02 · Ingreso Guiado Inmobiliario (~5 Min)',
        title: 'Pega el Esquema de la Propiedad — Incluye Amenidades y Vecindario',
        subtitle:
          'Plantilla inmobiliaria en 1 clic para capturar habitaciones, amenidades del edificio, entorno y puntos clave de venta en cinco minutos.',
        bullets: [
          'Copia y pega la descripción actual del listado sin necesidad de redactar guiones.',
          'Destaca atributos decisivos en departamentos: alberca, gimnasio, vigilancia, transporte y cafés cercanos.',
          'La IA hace preguntas breves de seguimiento para no omitir ninguna mejora ni argumento de venta.',
        ],
        script:
          'En la Etapa Dos, el agente o propietario abre su enlace guiado y pega la descripción existente con nuestra plantilla inmobiliaria de un clic. En un departamento de dos recámaras, incluye sala, cocina, recámara principal y atractivos clave como alberca en azotea, gimnasio, conserjería y cafés caminables. En cinco minutos, la inteligencia artificial formula preguntas precisas para capturar cada ventaja competitiva.',
      },
      ja: {
        stageTag: 'ステップ 02 · 不動産専用ガイド入力（約5分）',
        title: '物件概要を貼り付けるだけ — 共用施設や周辺環境まで網羅',
        subtitle:
          'ワンクリック不動産テンプレートで、室内だけでなく共用設備・アクセス・周辺の魅力まで5分で整理。',
        bullets: [
          '既存の物件紹介文をコピー＆ペーストするだけでOK。台本作成の手間は不要です。',
          'マンション成約の決め手となる共用ラウンジ、ジム、コンシェルジュ、駅距離や周辺店舗も収録。',
          'AIが的確な追加質問を行い、見落としがちな訴求ポイントを自動で引き出します。',
        ],
        script:
          'ステップ二では、ワンクリック不動産テンプレートを使って既存の物件紹介文を貼り付けます。二LDKマンションであれば、リビング、キッチン、主寝室に加え、屋上プールやジム、コンシェルジュ、徒歩圏内のカフェや駅アクセスといった周辺価値も登録できます。AIが五分以内で的確な追加質問を行うため、物件の強みを漏れなく整理できます。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 2 · กรอกรายละเอียดทรัพย์ (~5 นาที)',
        title: 'วางรายละเอียดห้อง จุดเด่นส่วนกลาง และทำเลใกล้เคียง',
        subtitle:
          'ใช้แม่แบบอสังหาฯ ใน 1 คลิก ครอบคลุมทั้งห้องหลัก สิ่งอำนวยความสะดวกของคอนโด (สระว่ายน้ำ ฟิตเนส) และจุดขายของย่าน',
        bullets: [
          'คัดลอกคำอธิบายประกาศขายที่มีอยู่มาวางได้ทันที ไม่ต้องเขียนสคริปต์เอง',
          'ดึงจุดขายที่ช่วยให้คอนโด 2 ห้องนอนปิดการขายไวขึ้น เช่น สระว่ายน้ำ ฟิตเนส รถไฟฟ้า คาเฟ่ และโรงเรียน',
          'AI ช่วยถามคำถามเพิ่มเติมอย่างตรงจุด เพื่อให้ครอบคลุมทุกไฮไลต์สำคัญของทรัพย์',
        ],
        script:
          'ในขั้นตอนที่สอง ตัวแทนหรือเจ้าของทรัพย์เพียงคัดลอกรายละเอียดประกาศขายที่มีอยู่ลงในแบบฟอร์มอัจฉริยะภายในห้านาทีค่ะ สำหรับคอนโดสองห้องนอน สามารถใส่ทั้งห้องนั่งเล่น ครัว ห้องนอนหลัก รวมไปถึงจุดขายเสริมอย่างสระว่ายน้ำบนดาดฟ้า ฟิตเนส ล็อบบี้ และร้านอาหารหรือรถไฟฟ้าใกล้เคียง โดย AI จะช่วยถามเจาะลึกเพิ่มเติมเพื่อให้ไม่พลาดจุดขายสำคัญเลยค่ะ',
      },
    },
  },
  {
    id: 'slide-03-blueprint-ar',
    stepNumber: 3,
    image4kUrl: '/images/property-tours/workflow/slide-03-4k.webp',
    defaultDurationSec: 25,
    accentHex: '#10b981',
    locales: {
      en: {
        stageTag: 'Stage 03 · Real Estate Blueprint & AR™ Score',
        title: 'Buyer-Optimized Script, Staging Map & Real Estate AR™ Score',
        subtitle:
          'SceneFlow upgrades every room’s sales narrative, maps N/E/S/W continuity slots, and scores buyer resonance before any rendering begins.',
        bullets: [
          'Dedicated Real Estate Walkthrough engine — never treats a property listing like a fictional screenplay.',
          'Recommends exact visual filters per room (Original As-Is, Virtual Remodel, Live Events, Additions).',
          'Scores Curb Appeal, Spatial Flow, Selling Proof, Lifestyle Resonance & CTA with unlimited pre-approval edits.',
        ],
        script:
          'Next, SceneFlow synthesizes a dedicated Real Estate Blueprint. Unlike generic AI tools, our Real Estate Audience Resonance engine understands property walkthroughs — scoring curb appeal, spatial flow, selling feature proof, and lifestyle resonance. It upgrades every room’s narrative, recommends where Before-and-After staging or lighting filters add maximum value, and lets the seller iterate freely until the Blueprint is approved.',
      },
      es: {
        stageTag: 'Etapa 03 · Blueprint Inmobiliario y Puntaje AR™',
        title: 'Guion Optimizado para Compradores y Puntaje Real Estate AR™',
        subtitle:
          'SceneFlow mejora el argumento de venta de cada espacio, asigna fotos N/E/S/O y evalúa el atractivo comprador antes de renderizar.',
        bullets: [
          'Motor exclusivo para recorridos inmobiliarios — nunca confunde una propiedad con ficción.',
          'Recomienda filtros visuales por espacio (Original, Remodelación Virtual, Eventos, Adiciones).',
          'Evalúa Atractivo Exterior, Flujo Espacial, Pruebas de Valor y Llamado a la Acción antes de aprobar.',
        ],
        script:
          'A continuación, SceneFlow genera un Blueprint Inmobiliario dedicado. Nuestro motor de Resonancia de Audiencia evalúa el atractivo exterior, el flujo entre espacios, las pruebas de valor y el estilo de vida. Perfecciona la narrativa de cada habitación, sugiere dónde las comparativas de remodelación aportan mayor impacto y permite iterar hasta que el propietario apruebe el plan.',
      },
      ja: {
        stageTag: 'ステップ 03 · 不動産ブループリント＆AR™スコア',
        title: '購入者視点の台本最適化とリアルタイムAR™評価',
        subtitle:
          'レンダリング前に各空間の訴求文を磨き上げ、東西南北の撮影スロットとバーチャル演出を設計します。',
        bullets: [
          '不動産ウォークスルー専用エンジンを搭載。フィクション脚本ではなく物件の魅力を的確に構成。',
          '空間ごとに最適な演出（現況比較・リノベ提案・照明変化・増築イメージ）を自動提案。',
          '第一印象・動線・設備価値・ライフスタイル訴求をAR™スコアで数値化し、承認前に何度でも調整可能。',
        ],
        script:
          '次にSceneFlowが不動産専用のブループリントを自動生成します。不動産特化型のオーディエンス・レゾナンス評価により、第一印象、空間動線、設備価値、ライフスタイル訴求をスコア化。どの部屋にビフォーアフター改装や照明演出を入れるべきかを提案し、売主様が納得されるまでレンダリング前に何度でも調整できます。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 3 · Blueprint และคะแนน Real Estate AR™',
        title: 'ยกระดับคำบรรยายขาย พร้อมคะแนนประเมินความน่าสนใจผู้ซื้อ (AR™)',
        subtitle:
          'ระบบปรับสคริปต์ทุกห้องให้น่าซื้อ แนะนำฟิลเตอร์ภาพจำลอง และคำนวณคะแนน Real Estate AR™ ก่อนเริ่มใช้เครดิตสร้างภาพจริง',
        bullets: [
          'ระบบเข้าใจโครงสร้างทัวร์อสังหาฯ โดยเฉพาะ ไม่สับสนกับบทภาพยนตร์แต่งเรื่อง',
          'แนะนำฟิลเตอร์ที่เหมาะกับแต่ละห้อง ทั้งภาพสภาพจริง รีโนเวทเสมือนจริง แสงยามเย็น และส่วนต่อเติม',
          'ประเมินคะแนนจุดดึงดูดแรก การเชื่อมโยงพื้นที่ และแรงจูงใจนัดชมบ้าน พร้อมปรับแก้ได้ก่อนกดอนุมัติ',
        ],
        script:
          'ขั้นต่อมา SceneFlow จะสร้าง Blueprint สำหรับอสังหาริมทรัพย์โดยเฉพาะ ระบบ Real Estate Audience Resonance จะช่วยประเมินความน่าสนใจตั้งแต่ภาพแรก ความลื่นไหลของพื้นที่ หลักฐานจุดขาย และบรรยากาศการอยู่อาศัย พร้อมยกระดับคำบรรยายทุกห้อง แนะนำจุดที่ควรทำภาพเปรียบเทียบรีโนเวท และเปิดให้เจ้าของทรัพย์ปรับแก้จนพอใจก่อนกดอนุมัติค่ะ',
      },
    },
  },
  {
    id: 'slide-04-continuity-portal',
    stepNumber: 4,
    image4kUrl: '/images/property-tours/workflow/slide-04-4k.webp',
    defaultDurationSec: 24,
    accentHex: '#38bdf8',
    locales: {
      en: {
        stageTag: 'Stage 04 · Continuity Photo & Voice Portal',
        title: 'Upload Real N/E/S/W Photos & Pick Your Agent Voice',
        subtitle:
          'Grounded strictly in actual smartphone or photographer shots — plus 1-click AI Voice From Photo or a 20-second cloned real voice in 70+ languages.',
        bullets: [
          'Simple labeled upload slots for 4 room angles (N/E/S/W), exterior, condo amenities, and neighborhood spots.',
          'Zero fisheye distortion — preserves true architectural lines, window views, and real floor plans.',
          'No camera crew needed: pick Photo-Matched AI Voice (fastest) or record 20 seconds to clone your real voice.',
        ],
        script:
          'Once the Blueprint is approved, the seller or agent automatically receives a secure Continuity Portal link. They drop in standard smartphone or photographer shots for each room’s walls, exterior, building amenities, and neighborhood highlights — keeping every frame grounded in reality. For narration, busy agents simply upload a headshot for an instant photo-matched voice, or record twenty seconds to clone their own voice across seventy-plus languages.',
      },
      es: {
        stageTag: 'Etapa 04 · Portal de Fotos y Voz de Continuidad',
        title: 'Sube Fotos Reales N/E/S/O y Elige la Voz del Agente',
        subtitle:
          'Basado estrictamente en fotos reales de celular o fotógrafo, más Voz IA desde tu foto o clonación de voz en 20 segundos en 70+ idiomas.',
        bullets: [
          'Espacios etiquetados para 4 ángulos por habitación (N/E/S/O), exterior, amenidades y vecindario.',
          'Cero distorsión ojo de pez: respeta líneas arquitectónicas reales, vistas y dimensiones exactas.',
          'Sin equipo de filmación: elige Voz IA desde tu retrato o graba 20 segundos para clonar tu voz real.',
        ],
        script:
          'Al aprobar el Blueprint, el cliente recibe automáticamente un enlace seguro al Portal de Continuidad. Allí sube fotografías reales de celular o fotógrafo de cada muro, exterior, amenidades del edificio y entorno, manteniendo total fidelidad arquitectónica. Para la narración, basta una foto de perfil para generar una voz acorde o grabar veinte segundos para clonar su voz real en más de setenta idiomas.',
      },
      ja: {
        stageTag: 'ステップ 04 · 写真・音声コンティニュイティポータル',
        title: '実写4方向写真（N/E/S/W）とエージェント音声を登録',
        subtitle:
          'スマホやカメラマン撮影の実写写真をベースに正確な空間を保持。顔写真からのAI音声生成または20秒音声クローンに対応。',
        bullets: [
          '各部屋の4方向・外観・共用施設・周辺スポットを迷わずアップロードできる専用スロット。',
          '魚眼レンズの歪みゼロ。実際の間取り、窓からの眺望、建築ラインを忠実に再現します。',
          'カメラ撮影不要。プロフィール写真から音声を生成するか、20秒録音で70言語以上に展開可能。',
        ],
        script:
          'ブループリント承認後、専用のコンティニュイティ・ポータルリンクが自動送信されます。スマホやカメラマンが撮影した各部屋の四方向写真、外観、共用設備、周辺写真をアップロードするだけで、実際の建築ラインと眺望を忠実に維持します。ナレーションは顔写真からのワンクリック音声生成、または二十秒録音による本人音声クローンで七十言語以上に対応します。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 4 · อัปโหลดภาพจริงและเสียงตัวแทน',
        title: 'อัปโหลดภาพถ่ายจริง 4 ทิศ (N/E/S/W) และเลือกเสียงผู้บรรยาย',
        subtitle:
          'อ้างอิงจากภาพถ่ายจริงจากมือถือหรือช่างภาพ 100% พร้อมเลือกสร้างเสียง AI จากรูปโปรไฟล์ใน 1 คลิก หรือโคลนเสียงจริงใน 20 วินาที',
        bullets: [
          'มีช่องอัปโหลดแยกชัดเจนทั้ง 4 ด้านของห้อง ภายนอกบ้าน ส่วนกลางคอนโด และจุดเด่นทำเลรอบข้าง',
          'เส้นสายสถาปัตยกรรมตรงตามจริง ไม่มีภาพบิดเบี้ยวแบบเลนส์ตาปลาของกล้องสแกน 360°',
          'ไม่ต้องตั้งกล้องถ่ายตัวเอง: ใช้รูปโปรไฟล์สร้างเสียงอัตโนมัติ หรืออัดเสียง 20 วินาทีเพื่อโคลนเสียงได้กว่า 70 ภาษา',
        ],
        script:
          'เมื่ออนุมัติ Blueprint แล้ว ระบบจะส่งลิงก์ Continuity Portal ให้โดยอัตโนมัติ ตัวแทนหรือเจ้าของบ้านเพียงอัปโหลดภาพถ่ายจริงจากมือถือหรือช่างภาพทั้งสี่มุมของห้อง ภาพภายนอก ส่วนกลางคอนโด และทำเลรอบข้าง ทำให้ทุกฉากอ้างอิงสัดส่วนจริงไม่บิดเบี้ยว ส่วนเสียงบรรยายสามารถใช้รูปโปรไฟล์สร้างเสียงได้ทันที หรืออัดเสียงสั้นๆ ยี่สิบวินาทีเพื่อโคลนเสียงจริงได้กว่าเจ็ดสิบภาษาค่ะ',
      },
    },
  },
  {
    id: 'slide-05-4k-review-ar',
    stepNumber: 5,
    image4kUrl: '/images/property-tours/workflow/slide-05-4k.webp',
    defaultDurationSec: 27,
    accentHex: '#f59e0b',
    locales: {
      en: {
        stageTag: 'Stage 05 · 4K Visual Review + AR Link Iteration',
        title: 'Review in 4K First — Iterate via AR Link, or Deliver Automated 4K',
        subtitle:
          'The 4K cut is primarily the customer’s fast visual approval tool before Motion Video — and doubles as a lower-cost Automated 4K Master ($149) with zero PM work.',
        bullets: [
          'Auto-assembles a playable 4K visual walkthrough immediately after continuity photos are locked.',
          'Customer reviews the AR score & analysis and applies iterative Scene Director edits right through the AR link.',
          'Two paths from here: finalize as a low-cost Automated 4K Master today, or lock for flagship Motion Video.',
        ],
        script:
          'Stage Five is the secret to both high quality and low cost. As soon as photos are locked, SceneFlow automatically generates a playable 4K visual review walkthrough with an Audience Resonance link. Primarily, this 4K cut is the customer’s visual review tool — letting them inspect every frame, check the AR analysis, and apply iterative Scene Director refinements before spending on Motion Video. Or, for budget-conscious listings, they can finalize this automated 4K master directly for one hundred forty-nine dollars with virtually zero PM overhead.',
      },
      es: {
        stageTag: 'Etapa 05 · Revisión Visual 4K + Iteración por Enlace AR',
        title: 'Revisa Primero en 4K — Ajusta vía AR o Entrega el Máster 4K',
        subtitle:
          'El corte 4K es principalmente la herramienta rápida de aprobación visual antes del Video Motion — y también sirve como Máster 4K Automatizado (MX$2,809).',
        bullets: [
          'Ensambla automáticamente un recorrido visual 4K reproducible tras confirmar las fotos de continuidad.',
          'El cliente revisa el puntaje AR y aplica ajustes iterativos de Dirección de Escena desde el mismo enlace.',
          'Dos caminos: entregar hoy como Máster 4K Automatizado económico o pasar a Video Motion Master.',
        ],
        script:
          'La Etapa Cinco combina máxima calidad con costo accesible. Al confirmar las fotos, SceneFlow ensambla automáticamente un recorrido visual 4K con enlace de análisis AR. Su función principal es aprobar visualmente cada escena y aplicar ajustes iterativos antes de generar el Video Motion. Además, como alternativa económica, puede entregarse directamente como Máster 4K Automatizado por dos mil ochocientos nueve pesos con mínima intervención de PM.',
      },
      ja: {
        stageTag: 'ステップ 05 · 4Kビジュアルレビュー＆ARリンク修正',
        title: 'まず4Kで映像確認 — ARリンクで反復修正、または自動4K納品',
        subtitle:
          '4Kプレビューはモーション動画生成前の視覚的承認ツール。低コスト案件ではそのまま自動4Kマスター（¥23,095）として納品も可能です。',
        bullets: [
          '写真確定後、再生可能な4Kビジュアルレビュー版を自動生成しAR分析リンクを配信。',
          'お客様自身がARスコアを確認し、ARリンクから直接シーン演出の反復修正を反映可能。',
          'ここで2つの選択：そのまま低コスト自動4Kマスターで即日納品、またはPM監督のモーション動画へ。',
        ],
        script:
          'ステップ五が高品質と低コストを両立する鍵です。写真確定後、SceneFlowが再生可能な4Kビジュアルレビュー版を自動生成します。本来はモーション動画制作前の確認ツールとして、お客様がARスコアを確認しながらシーン演出を反復調整するための工程ですが、予算を抑えたい物件では、PM工数ほぼゼロのまま二万三千九十五円の自動4Kマスターとして即日納品することも可能です。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 5 · ตรวจพรีวิว 4K และปรับแก้ผ่านลิงก์ AR',
        title: 'ตรวจภาพ 4K ก่อนผลิต Motion — หรือใช้เป็นมาสเตอร์ 4K อัตโนมัติได้เลย',
        subtitle:
          'วิดีโอ 4K คือเครื่องมือตรวจภาพและคะแนน AR ก่อนสร้าง Motion Video และเป็นทางเลือกประหยัดที่ส่งมอบเป็นไฟล์จริงได้เลย (฿5,066) แทบไม่ต้องใช้ PM',
        bullets: [
          'ระบบประกอบวิดีโอ 4K Pre-Vis จากภาพถ่ายจริงให้อัตโนมัติทันทีที่ยืนยันไฟล์ภาพ',
          'ลูกค้าดูคะแนน AR พร้อมบทวิเคราะห์ และสั่งปรับแก้ฉากผ่าน Scene Director ได้เองทางลิงก์ AR',
          'เลือกต่อได้ 2 ทาง: ส่งมอบเป็น 4K อัตโนมัติในวันเดียวเพื่อลดต้นทุน หรือส่งต่อให้ PM ผลิต Motion Video เต็มรูปแบบ',
        ],
        script:
          'ขั้นตอนที่ห้าคือหัวใจสำคัญที่ทำให้ทั้งคุณภาพสูงและต้นทุนต่ำค่ะ ทันทีที่ยืนยันภาพถ่าย ระบบจะสร้างวิดีโอ 4K ให้ลูกค้าตรวจสอบภาพจริงพร้อมคะแนน AR โดยหลักแล้ว 4K คือเครื่องมือตรวจภาพให้ลูกค้าปรับแก้ฉากผ่านลิงก์ AR จนลงตัวก่อนผลิตวิดีโอ Motion แต่สำหรับทรัพย์ที่ต้องการประหยัดงบ ก็สามารถส่งมอบวิดีโอ 4K อัตโนมัตินี้เป็นผลงานจริงได้เลยในราคาห้าพันหกสิบหกบาท โดยแทบไม่ต้องใช้เวลา PM เลยค่ะ',
      },
    },
  },
  {
    id: 'slide-06-pm-motion-master',
    stepNumber: 6,
    image4kUrl: '/images/property-tours/workflow/slide-06-4k.webp',
    defaultDurationSec: 25,
    accentHex: '#10b981',
    locales: {
      en: {
        stageTag: 'Stage 06 · PM Direction & Flagship Motion Master',
        title: 'Studio PM Delivers Flagship Motion Video Master + Social Reels',
        subtitle:
          'Because continuity and 4K AR edits are already approved, the Production Manager engages with zero guesswork to produce cinema Motion Video.',
        bullets: [
          'PM directs smooth architectural Motion Video clips, room-to-room gimbal pans, and lifestyle scenes.',
          'Outputs the complete marketing video suite: 16:9 Master Walkthrough Video + 9:16 vertical social promo reels.',
          'Synchronized multilingual narration and subtle ambient score ready for YouTube, MLS, Instagram, WhatsApp & LINE.',
        ],
        script:
          'When the listing calls for our flagship target output — full Motion Video — Stage Six brings in the Production Manager only after continuity and 4K AR review are locked. With zero creative guesswork, the PM directs smooth architectural motion clips, lifestyle moments, and multilingual audio balance — delivering both the widescreen Master Walkthrough Video and vertical social promo reels ready for MLS, YouTube, Instagram, WhatsApp, and LINE.',
      },
      es: {
        stageTag: 'Etapa 06 · Dirección PM y Video Motion Master',
        title: 'El PM Entrega el Video Motion Master Insignia + Reels Sociales',
        subtitle:
          'Con la continuidad y revisión 4K AR ya aprobadas, el Director de Producción genera el Video Motion sin retrabajos.',
        bullets: [
          'El PM dirige tomas arquitectónicas en movimiento fluido, paneos de cámara y escenas de estilo de vida.',
          'Entrega la suite completa: Video Maestro 16:9 + Reels promocionales verticales 9:16 para redes.',
          'Narración multilingüe sincronizada y música ambiental listos para YouTube, MLS, Instagram y WhatsApp.',
        ],
        script:
          'Cuando la propiedad requiere nuestro resultado insignia en Video Motion completo, en la Etapa Seis interviene el Director de Producción con la continuidad y revisión 4K ya aprobadas. Sin retrabajos, dirige clips arquitectónicos en movimiento fluido, escenas de estilo de vida y mezcla multilingüe, entregando tanto el Video Maestro panorámico como los reels verticales promocionales.',
      },
      ja: {
        stageTag: 'ステップ 06 · PM監督＆モーション動画マスター制作',
        title: '専任PMがフラッグシップ・モーション動画とSNSリールを完成',
        subtitle:
          '写真と4K ARレビューが確定済みのため手戻りゼロ。PMが映画品質のモーション映像とプロモ動画を仕上げます。',
        bullets: [
          'PMが滑らかな建築カメラワーク、空間移動パン、ライフスタイル演出をディレクション。',
          '16:9マスターウォークスルー動画に加え、YouTube・Instagram・TikTok向け9:16縦型リールも同時納品。',
          '多言語ナレーションとBGMを精密に同期し、国内外の購入者へ即座に配信可能です。',
        ],
        script:
          'フラッグシップのモーション動画マスターを制作する場合、ステップ六で専任の制作マネージャーが合流します。写真と4K ARレビューがすでに承認済みのため手戻りはゼロ。滑らかな建築モーション映像、ライフスタイル演出、多言語音声バランスを整え、横型マスター動画とSNS用の縦型プロモーションリールを一括納品します。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 6 · PM กำกับผลิต Motion Video Master',
        title: 'PM ดูแลผลิตวิดีโอ Motion Master เต็มรูปแบบ พร้อมคลิปโปรโมตโซเชียล',
        subtitle:
          'เมื่อภาพและบทตรวจ 4K ผ่านการอนุมัติแล้ว PM จึงเข้าดูแลการผลิตวิดีโอเคลื่อนไหวคุณภาพระดับภาพยนตร์โดยไม่ต้องแก้ซ้ำ',
        bullets: [
          'PM กำกับคลิปเคลื่อนไหวสถาปัตยกรรม มุมแพนกล้องเชื่อมห้อง และบรรยากาศการใช้ชีวิตอย่างสมจริง',
          'ส่งมอบชุดวิดีโอการตลาดครบชุด ทั้งวิดีโอมาสเตอร์แนวนอน 16:9 และคลิปโปรโมตแนวตั้ง 9:16 สำหรับ TikTok/Reels',
          'ปรับสมดุลเสียงบรรยายหลายภาษาและดนตรีประกอบ พร้อมลง YouTube, LINE, WhatsApp และพอร์ทัลอสังหาฯ',
        ],
        script:
          'เมื่อทรัพย์ต้องการผลงานระดับเรือธงอย่าง Motion Video เต็มรูปแบบ ในขั้นตอนที่หก Production Manager จะเข้าดูแลต่อทันทีหลังจากภาพและพรีวิว 4K ผ่านการอนุมัติแล้ว ทำให้ไม่มีงานแก้ซ้ำซ้อน PM จะกำกับคลิปเคลื่อนไหวสถาปัตยกรรม บรรยากาศไลฟ์สไตล์ และเสียงบรรยายหลายภาษา ส่งมอบทั้งวิดีโอมาสเตอร์แนวนอนและคลิปสั้นแนวตั้งสำหรับโซเชียลครบชุดค่ะ',
      },
    },
  },
  {
    id: 'slide-07-tour-customizer',
    stepNumber: 7,
    image4kUrl: '/images/property-tours/workflow/slide-07-4k.webp',
    defaultDurationSec: 26,
    accentHex: '#22d3ee',
    liveDemoHref: '/property-tours',
    liveDemoLabelByLang: {
      en: 'Try Tour Customizer Live (/property-tours)',
      es: 'Probar Personalizador (/property-tours)',
      ja: 'ツアーカスタマイズを試す (/property-tours)',
      th: 'ลองเครื่องมือปรับแต่งทัวร์ (/property-tours)',
    },
    locales: {
      en: {
        stageTag: 'Stage 07 · End-of-Production Tour Customizer',
        title: 'Seller & Agent Customize the Optional SceneFlow Immersive Tour™',
        subtitle:
          'Our end-of-production workbench lets sellers, agents, or VSPs brand, configure, and publish an interactive 360° tour in addition to their promo & master videos.',
        bullets: [
          'Live White-Label Rebranding: agency logo, brand colors, agent photo, phone, WhatsApp & LINE ID.',
          'Switch cleanly between Stills + Audio Only (lowest cost) and Full Motion Video delivery modes.',
          'Configure rooms, Before/After staging, deep-dive highlights, and copy 1-click website iframe embed code.',
        ],
        script:
          'Stage Seven is our End-of-Production Tour Customization Workbench at sceneflowai.studio/property-tours. In addition to the promotional reels and Master Video, sellers and agents can add the optional SceneFlow Immersive Tour. Here they customize their brokerage logo, brand accent color, direct WhatsApp or LINE contact, toggle between Stills-plus-Audio or Full Motion mode, adjust room staging presets, and copy a responsive website embed snippet — ready to publish in seconds.',
      },
      es: {
        stageTag: 'Etapa 07 · Personalizador de Tour al Final de Producción',
        title: 'El Vendedor y Agente Personalizan su SceneFlow Immersive Tour™',
        subtitle:
          'Herramienta de cierre de producción para configurar marca, contacto, modos de entrega y código embebido además de los videos promocionales.',
        bullets: [
          'Marca Blanca en Vivo: logotipo de agencia, colores corporativos, foto del agente, WhatsApp y LINE.',
          'Alterna entre Stills + Audio (menor costo) y Video Full Motion en un solo clic.',
          'Configura espacios, comparativas Antes/Después y copia el código iframe listo para cualquier web.',
        ],
        script:
          'La Etapa Siete es nuestra herramienta de personalización al final de la producción. Además de los reels promocionales y el Video Maestro, vendedores y agentes pueden añadir el SceneFlow Immersive Tour opcional. Desde aquí personalizan el logotipo de su inmobiliaria, colores de marca, contacto directo por WhatsApp o LINE, el modo de entrega y copian el código iframe listo para publicar en segundos.',
      },
      ja: {
        stageTag: 'ステップ 07 · 制作仕上げ・ツアーカスタマイズツール',
        title: '売主・エージェントがオプションのImmersive Tour™を自在に調整',
        subtitle:
          'プロモ動画・マスター動画に加えて提供できる対話型360°ツアーを、公開直前に自社仕様へカスタマイズ。',
        bullets: [
          'ホワイトラベル即時反映：会社ロゴ、ブランドカラー、担当者写真、電話・LINE・WhatsAppを設定。',
          '低コストの「静止画＋音声モード」と「フルモーション動画モード」をワンクリックで切替可能。',
          '空間構成やビフォーアフター演出を確認し、自社サイト埋め込み用iframeコードを即コピーできます。',
        ],
        script:
          'ステップ七は、制作の最終仕上げとなるツアーカスタマイズツールです。プロモーション動画やマスター動画に加え、オプションのSceneFlow Immersive Tourを追加できます。ここでは仲介会社のロゴやブランドカラー、LINEやWhatsApp連絡先、静止画音声モードとフルモーション動画の切り替え、さらにウェブサイト埋め込み用のiframeコードまで数秒でカスタマイズして公開できます。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 7 · เครื่องมือปรับแต่งทัวร์ท้ายกระบวนการผลิต',
        title: 'เจ้าของทรัพย์และตัวแทนปรับแต่ง SceneFlow Immersive Tour™ ได้เอง',
        subtitle:
          'ส่วนเสริมพิเศษนอกเหนือจากวิดีโอโปรโมตและวิดีโอมาสเตอร์ — ปรับแบรนด์ สี ทีมขาย และโค้ดฝังเว็บได้ทันทีก่อนกดเผยแพร่',
        bullets: [
          'ปรับ White-Label แบบเรียลไทม์: โลโก้โบรกเกอร์ สีประจำแบรนด์ รูปตัวแทน เบอร์โทร LINE และ WhatsApp',
          'สลับเลือกโหมด ภาพนิ่ง+เสียง (ประหยัดและไวสุด) หรือ วิดีโอ Full Motion 4K ได้ทันที',
          'จัดลำดับห้อง ตรวจสอบฟิลเตอร์รีโนเวท และคัดลอกโค้ด iframe ไปฝังบนเว็บไซต์อสังหาฯ ได้ใน 1 คลิก',
        ],
        script:
          'ขั้นตอนที่เจ็ดคือเครื่องมือปรับแต่งทัวร์ในขั้นตอนสุดท้ายของการผลิตค่ะ นอกเหนือจากคลิปโปรโมตและวิดีโอมาสเตอร์แล้ว ตัวแทนและเจ้าของทรัพย์สามารถเพิ่ม SceneFlow Immersive Tour เป็นจุดขายเสริม โดยปรับแต่งโลโก้บริษัท สีแบรนด์ ช่องทางติดต่อ LINE และ WhatsApp สลับโหมดภาพนิ่งพร้อมเสียงหรือวิดีโอเต็มรูปแบบ และคัดลอกโค้ด iframe ไปฝังบนเว็บไซต์ได้ทันทีในไม่กี่วินาทีค่ะ',
      },
    },
  },
  {
    id: 'slide-08-live-tour-scale',
    stepNumber: 8,
    image4kUrl: '/images/property-tours/workflow/slide-08-4k.webp',
    defaultDurationSec: 26,
    accentHex: '#34d399',
    liveDemoHref: '/tour/demo',
    liveDemoLabelByLang: {
      en: 'Explore Live Buyer Tour (/tour/demo)',
      es: 'Explorar Tour en Vivo (/tour/demo)',
      ja: '購入者向けライブツアーを見る (/tour/demo)',
      th: 'ทดลองชมทัวร์ฝั่งผู้ซื้อ (/tour/demo)',
    },
    locales: {
      en: {
        stageTag: 'Stage 08 · Live Buyer Tour & Proportional Scaling',
        title: 'Publish Everywhere (0 cr Playback) — Right-Sized From Condos to Estates',
        subtitle:
          'Buyers tour 24/7 in EN/ES/JA/TH with 1-tap Share, Before/After Compare, and Showing Requests — with costs proportional to spaces (10 min condo vs. 60 min estate).',
        bullets: [
          '2-Bedroom Condo (3–4 spaces · ~10–15 min incl. condo amenities & neighborhood) = ~20–25% of full estate cost.',
          'Rich WhatsApp/LINE preview cards, ?lang= & ?room= deep-links, and 1-tap Original (As-Is) transparency.',
          'Zero marginal AI credit cost on buyer views — whether 50 or 50,000 buyers explore your listing.',
        ],
        script:
          'Finally, in Stage Eight, the live white-label tour goes out everywhere — MLS portals, brokerage websites, QR yard signs, WhatsApp, and LINE with rich preview cards and zero playback credit cost. Buyers explore three-sixty spaces, Before-and-After remodels, and multilingual guidance on any phone or laptop, and book showings in one tap. Most importantly, because cost scales directly with the number of spaces — ten minutes for a two-bedroom condo versus sixty minutes for an estate — agents can help sellers close faster across their entire portfolio.',
      },
      es: {
        stageTag: 'Etapa 08 · Tour en Vivo y Costo Proporcional',
        title: 'Publica en Todo Lugar (0 cr por Vista) — Desde Departamentos hasta Mansiones',
        subtitle:
          'Compradores recorren 24/7 en EN/ES/JA/TH con comparativa Antes/Después y citas directas — costo proporcional a los espacios (10 min vs. 60 min).',
        bullets: [
          'Departamento de 2 recámaras (3–4 espacios · ~10–15 min con amenidades y vecindario) = ~20–25% del costo de una mansión.',
          'Tarjetas enriquecidas para WhatsApp/LINE, enlaces por idioma/habitación y botón Original (Tal Cual).',
          'Cero costo marginal por reproducciones: que entren 50 o 50,000 compradores no consume créditos.',
        ],
        script:
          'Finalmente, en la Etapa Ocho, el tour white-label se publica en portales, sitios web, códigos QR, WhatsApp y LINE sin costo de créditos por reproducción. Los compradores exploran cada espacio, comparan remodelaciones y solicitan visitas con un toque. Y como el costo es proporcional al número de espacios — diez minutos para un departamento de dos recámaras frente a sesenta minutos para una residencia de lujo — esta herramienta funciona para casi cualquier propiedad.',
      },
      ja: {
        stageTag: 'ステップ 08 · 公開＆空間数に応じた比例コスト',
        title: 'あらゆるチャネルへ公開（視聴消費 0 cr）— マンションから豪邸まで',
        subtitle:
          '購入者は24時間EN/ES/JA/THで360°体験＆内覧予約。2LDK（約10分）から豪邸（60分）まで空間数に比例した導入コスト。',
        bullets: [
          '2LDKマンション（3〜4空間・約10〜15分、共用設備＆周辺環境込み）は豪邸版の約20〜25%のコスト。',
          'LINE・WhatsApp対応のリッチ共有カード、言語別ディープリンク、ワンタップ現況切替を搭載。',
          '購入者が50人見ても5万人見ても、再生によるAIクレジット消費は一切ゼロです。',
        ],
        script:
          '最後のステップ八では、完成したホワイトラベルツアーをポータルサイト、自社サイト、QR看板、LINEやWhatsAppへ一斉公開します。視聴によるクレジット消費はゼロ。購入者はスマホやPCから多言語で空間や改装イメージを体験し、ワンタップで内覧予約できます。二LDKマンションの十分間構成から大型邸宅の六十分構成まで空間数に応じた比例コストのため、幅広い物件の早期成約に貢献します。',
      },
      th: {
        stageTag: 'ขั้นตอนที่ 8 · เผยแพร่จริง (0 เครดิตรับชม) และต้นทุนตามสัดส่วน',
        title: 'แชร์ได้ทุกช่องทาง — คุ้มค่าตั้งแต่คอนโด 2 ห้องนอนถึงบ้านหรู',
        subtitle:
          'ผู้ซื้อชมได้ 24 ชม. ทั้ง EN/ES/JA/TH พร้อมการ์ดแชร์ LINE/WhatsApp และนัดชมบ้านใน 1 คลิก — ต้นทุนแปรผันตรงตามจำนวนพื้นที่',
        bullets: [
          'คอนโด 2 ห้องนอน (3–4 พื้นที่ ~10–15 นาที รวมส่วนกลางและทำเล) ต้นทุนเพียง ~20–25% ของบ้านหรู 60 นาที',
          'แชร์ลง LINE และ WhatsApp พร้อมภาพพรีวิวสวยคม ลิงก์ระบุภาษา/ห้องได้ และสลับดูภาพสภาพจริง (Original) ได้ทุกเมื่อ',
          'ผู้ซื้อเข้าชมกี่หมื่นครั้งก็เสีย 0 เครดิต ช่วยให้ตัวแทนและเจ้าของทรัพย์ปิดการขายได้เร็วขึ้นทุกกลุ่มราคา',
        ],
        script:
          'และในขั้นตอนที่แปด ทัวร์ White-Label พร้อมแชร์ได้ทุกช่องทาง ทั้งเว็บไซต์ พอร์ทัล ป้าย QR หน้าโครงการ LINE และ WhatsApp โดยไม่เสียเครดิตเพิ่มเมื่อผู้ซื้อเข้าชม ผู้ซื้อสามารถชมห้องแบบสามร้อยหกสิบองศา เทียบภาพรีโนเวท และกดนัดดูบ้านได้ทันที ที่สำคัญที่สุด เพราะต้นทุนผลิตแปรผันตรงตามจำนวนพื้นที่ เช่น สิบนาทีสำหรับคอนโดสองห้องนอนเทียบกับหกสิบนาทีสำหรับคฤหาสน์ เครื่องมือนี้จึงช่วยให้ตัวแทนและเจ้าของทรัพย์ปิดการขายได้เร็วขึ้นสำหรับอสังหาริมทรัพย์เกือบทุกรายการเลยค่ะ',
      },
    },
  },
] as const

export function getWorkflowSlideAudioFilename(
  stepNumber: number,
  lang: PropertyLanguageCode
): string {
  const padded = String(stepNumber).padStart(2, '0')
  return `workflow-slide-${padded}-${lang}.mp3`
}

export function getOptionalWorkflowSlideAudioUrl(
  stepNumber: number,
  lang: PropertyLanguageCode
): string | null {
  return getOptionalDemoMediaUrl(getWorkflowSlideAudioFilename(stepNumber, lang))
}
