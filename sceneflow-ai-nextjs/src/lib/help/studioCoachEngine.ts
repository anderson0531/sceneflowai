/**
 * Grounded SceneFlow Studio AI Coach — Retrieval, Platform Knowledge & Deterministic Engine.
 *
 * Strictly indexes live SceneFlow truth (`helpAcademyConfig.ts`, `TIER_CATALOG`,
 * `ADDON_PACK_CATALOG`, `SERVICE_IN_A_BOX_PLAYBOOKS`, `UNIFIED_PIPELINE_SPECS`,
 * `TOUR_PRICING_PRESETS`, and `creditLots.ts`) so both intelligent AI chat and
 * free instant docs lookup stay 100% accurate with zero hallucinated routes or prices.
 */

import {
  CREATOR_PLAYBOOKS,
  HELP_KNOWLEDGE_ARTICLES,
  INTERACTIVE_TUTORIALS,
  JIT_CONTEXT_GUIDES,
  getFallbackHrefForContext,
  type JitContextId,
} from '@/config/help/helpAcademyConfig'
import {
  ADDON_PACK_CATALOG,
  ANNUAL_BILLING_MONTHS_CHARGED,
  CHARTER_OFFER_CATALOG,
  STORAGE_OVERAGE_USD_PER_100GB,
  TIER_CATALOG,
  VAULT_HOSTING_PAUSE_USD_MONTHLY,
} from '@/lib/billing/tierCatalog'
import {
  ADDON_CREDIT_SHELF_LIFE_DAYS,
  EXPLORER_CREDIT_SHELF_LIFE_DAYS,
} from '@/lib/credits/creditLots'
import { AUDIO_CREDITS, IMAGE_CREDITS, TEXT_CREDITS } from '@/lib/credits/creditCosts'
import { SHOT_PACING_PRESETS, UNIFIED_PIPELINE_SPECS } from '@/lib/credits/unifiedBudgetEngine'
import { SERVICE_IN_A_BOX_PLAYBOOKS } from '@/config/producer/serviceInABoxPlaybooks'
import { TOUR_PRICING_PRESETS } from '@/lib/propertyTours/tourPricingCalculator'

export interface StudioCoachAction {
  label: string
  href?: string
  contextId?: JitContextId
  hotspotNumber?: number
  actionEvent?: string
}

export interface StudioCoachSource {
  title: string
  contextId: JitContextId
  kind: 'guide' | 'faq' | 'hotspot' | 'tutorial' | 'pricing'
}

export interface StudioCoachReply {
  answer: string
  sources: StudioCoachSource[]
  actions: StudioCoachAction[]
  mode: 'grounded-ai' | 'grounded-instant'
  creditsCharged?: number
  fallbackNotice?: string
}

interface IndexedDoc {
  id: string
  title: string
  body: string
  keywords: string[]
  contextId: JitContextId
  kind: StudioCoachSource['kind']
  action?: StudioCoachAction
}

const MULTILINGUAL_SYNONYMS: Record<string, string[]> = {
  price: [
    'precio', 'preço', 'plan', 'plans', 'tier', 'cost', 'pricing', 'tarifa',
    '套餐', '价格', 'ราคา', 'แพ็กเกจ', 'السعر', 'الخطط', 'प्लान',
    '料金', '価格', 'プラン', 'サブスク',
    '가격', '요금', '플랜', '구독',
    'preis', 'preise', 'tarif', 'tarife', 'kosten', 'abo',
    'prix', 'tarifs', 'forfait', 'abonnement', 'coût',
    'prezzo', 'prezzi', 'piano', 'piani', 'tariffa', 'abbonamento', 'costo',
    'prijs', 'prijzen', 'pakket',
    'цена', 'цены', 'тариф', 'стоимость', 'подписк', 'план',
  ],
  credit: [
    'credits', 'créditos', 'crédito', 'expiry', 'expire', 'addon', 'add-on', 'topup', 'top-up', 'calculator', 'budget', 'wholesale',
    '点数', '积分', 'เครดิต', 'الرصيد', 'क्रेडिट',
    'クレジット', '有効期限', '追加パック', 'チャージ',
    '크레딧', '만료', '유효기간', '충전',
    'guthaben', 'ablauf', 'verfall', 'aufladen', 'zusatzpaket',
    'crédit', 'crédits', 'expiration', 'recharge', 'pack',
    'credito', 'crediti', 'scadenza', 'ricarica', 'pacchetto',
    'tegoed', 'verloop', 'vervaldatum', 'opwaarderen',
    'кредит', 'баланс', 'срок действия', 'пополнен',
  ],
  byok: [
    'vertex', 'gcp', 'key', 'keys', 'clave', 'chave', '密钥', 'คีย์', 'مفتاح', 'api',
    'キー', 'apiキー', '独自キー', '認証',
    'api 키', 'api키', '인증키', '자체 키', '버텍스',
    'schlüssel', 'api-schlüssel', 'eigener schlüssel',
    'clé', 'clés', 'clé api',
    'chiave', 'chiavi', 'chiave api',
    'sleutel', 'sleutels', 'api-sleutel',
    'ключ', 'ключи', 'свой ключ',
  ],
  agency: [
    'vsp', 'crm', 'clients', 'client', 'kanban', 'sla', 'pm', 'manager', 'team', 'seat', 'seats', 'qa', 'reviewer', 'workspace', 'switcher', 'purge', 'draft', 'margin', 'funnel', 'queue',
    'agencia', 'agência', '机构', 'เอเจนซี่', 'وكالة',
    'エージェンシー', '代理店', 'クライアント', 'チーム', 'メンバー', '下書き削除', 'レビュー',
    '에이전시', '대행사', '클라이언트', '팀원', '워크스페이스', '초안 정리', '검수',
    'agentur', 'kunden', 'projektmanager', 'arbeitsbereich', 'entwürfe löschen', 'marge',
    'agence', 'équipe', 'chef de projet', 'espace de travail', 'brouillons',
    'agenzia', 'clienti', 'squadra', 'spazio di lavoro', 'bozze', 'margine',
    'bureau', 'klanten', 'werkruimte', 'concepten opschonen',
    'агентств', 'клиент', 'команд', 'менеджер', 'рабочее пространство', 'черновик', 'марж',
  ],
  whitelabel: [
    'white-label', 'white', 'label', 'producer', 'domain', 'brand', 'intake', 'exif', 'consent', 'quarantine', 'memoir', 'service-in-a-box', 'launchpad', 'vsp',
    'marca', 'blanca', '白标', 'แบรนด์', 'علامة',
    'ホワイトラベル', '独自ドメイン', 'カスタムドメイン', 'ブランド', 'ロゴ',
    '화이트라벨', '커스텀 도메인', '자체 도메인', '브랜딩',
    'weißlabel', 'eigene domain', 'marke', 'branding', 'aufnahmeformular',
    'marque blanche', 'domaine personnalisé', 'personnalisation', 'formulaire',
    'marchio bianco', 'dominio personalizzato', 'brandizzazione',
    'eigen merk', 'eigen domein', 'huisstijl',
    'вайтлейбл', 'белый лейбл', 'свой домен', 'кастомный домен', 'брендинг',
  ],
  property: [
    'tour', 'tours', '360', 'real estate', 'mls', 'broker', 'staging', 'declutter', 'listing', 'hospitality', 'embed', 'iframe', 'pip',
    'inmobiliaria', 'imóveis', '房产', 'อสังหา', '物件', '부동산', 'immobilien', 'immobilier', 'immobiliare', 'makelaar', 'недвижимост',
  ],
  express: [
    'smart 4k', 'hybrid', 'omni', 'nano banana', 'upscale', 'documentary', 'animatic', 'ken burns', 'calculator', 'budget',
  ],
  vault: [
    'continuity', 'character', 'face', 'wardrobe', 'cast', 'location', 'reference', 'storage', 'gb',
    'bóveda', 'cofre', '资产库', 'คลัง',
    '保管庫', 'ボールト', 'キャラクター', '顔固定', '一貫性', '衣装', 'ストレージ', 'リファレンス',
    '보관함', '볼트', '캐릭터', '얼굴 고정', '일관성', '의상', '저장공간', '레퍼런스',
    'tresor', 'kontinuität', 'charakter', 'gesicht', 'garderobe', 'speicher', 'referenz',
    'coffre', 'continuité', 'personnage', 'visage', 'garde-robe', 'stockage', 'référence',
    'cassaforte', 'continuità', 'personaggio', 'volto', 'guardaroba', 'archiviazione', 'riferimento',
    'kluis', 'continuïteit', 'personage', 'gezicht', 'opslag', 'referentie',
    'хранилищ', 'персонаж', 'лицо', 'консистентност', 'гардероб', 'референс', 'памят',
  ],
  error: [
    'fail', 'failed', 'blocked', 'policy', 'investigate', 'kling', 'veo', 'creative', 'bug', 'flowdirector',
    'falló', 'falhou', '失败', 'ล้มเหลว', 'خطأ',
    'エラー', '失敗', 'ブロック', '不具合', 'バグ', '生成できない',
    '오류', '에러', '실패', '차단', '버그', '문제',
    'fehler', 'fehlgeschlagen', 'blockiert', 'störung', 'richtlinie',
    'erreur', 'échec', 'échoué', 'bloqué', 'problème', 'politique',
    'errore', 'fallito', 'bloccato', 'problema', 'segnala',
    'fout', 'mislukt', 'geblokkeerd', 'probleem', 'storing',
    'ошибк', 'сбой', 'заблокирован', 'не удалось', 'баг', 'проблем',
  ],
  mobile: [
    'pwa', 'phone', 'iphone', 'android', 'companion', 'push', 'install', 'voice', 'dictate',
    'móvil', 'celular', '手机', 'มือถือ',
    'モバイル', 'スマホ', 'スマートフォン', 'インストール', 'アプリ', '音声入力',
    '모바일', '스마트폰', '휴대폰', '설치', '음성 입력',
    'mobil', 'handy', 'smartphone', 'installieren', 'diktieren',
    'téléphone', 'installer', 'application', 'dicter',
    'cellulare', 'telefono', 'installare', 'dettare',
    'mobiel', 'telefoon', 'installeren', 'dicteren',
    'мобильн', 'телефон', 'смартфон', 'установит', 'приложени', 'диктовк',
  ],
  dub: [
    'dubbing', 'language', 'languages', 'spanish', 'portuguese', 'chinese', 'hindi', 'arabic', 'thai',
    'japanese', 'korean', 'german', 'french', 'italian', 'dutch', 'russian',
    'doblaje', 'dublagem', '配音', 'พากย์', 'دبلجة',
    '吹き替え', '吹替', '多言語', '言語', '日本語', '音声トラック',
    '더빙', '다국어', '언어', '한국어', '음성 트랙',
    'synchronisation', 'synchronisieren', 'sprache', 'sprachen', 'deutsch', 'mehrsprachig',
    'doublage', 'doubler', 'langue', 'langues', 'français', 'multilingue',
    'doppiaggio', 'doppiare', 'lingua', 'lingue', 'italiano', 'multilingua',
    'nasynchronisatie', 'taal', 'talen', 'nederlands', 'meertalig',
    'дубляж', 'озвучк', 'язык', 'русский', 'многоязычн',
  ],
  series: [
    'episode', 'episodes', 'season', 'bible', 'delegation', 'delegate',
    'serie', 'série', '剧集', 'ซีรีส์', 'مسلسل',
    'シリーズ', 'エピソード', '話数', 'シーズン', 'バイブル', '委任',
    '시리즈', '에피소드', '시즌', '바이블', '위임',
    'staffel', 'folge', 'folgen', 'serienbibel', 'delegieren',
    'épisode', 'épisodes', 'saison', 'déléguer',
    'episodio', 'episodi', 'stagione', 'bibbia', 'delegare',
    'aflevering', 'afleveringen', 'seizoen', 'bijbel', 'delegeren',
    'сериал', 'эпизод', 'сезон', 'библия', 'делегирован',
  ],
  screening: [
    'share', 'link', 'review', 'animatic', 'stream', 'streams', 'export', 'mp4',
    'proyección', 'exibição', '放映', 'ห้องฉาย',
    '試写室', '共有', 'リンク', '書き出し', 'エクスポート', 'アニマティック', 'ストリーム',
    '상영실', '공유', '링크', '내보내기', '애니매틱', '스트림',
    'vorführraum', 'teilen', 'exportieren', 'freigabe', 'vorschau',
    'projection', 'partager', 'lien', 'exporter', 'aperçu', 'validation',
    'proiezione', 'condividi', 'condividere', 'esporta', 'esportare', 'anteprima',
    'vertoning', 'delen', 'exporteren', 'voorvertoning', 'goedkeuring',
    'просмотр', 'показ', 'поделиться', 'ссылк', 'экспорт', 'аниматик', 'стрим',
  ],
  blueprint: [
    'resonance', 'treatment', 'beat', 'script', 'pass',
    'guion', 'roteiro', '蓝图', 'บลูพรินต์',
    'ブループリント', '脚本', 'シナリオ', '共鳴', 'レゾナンス', 'ビート', 'トリートメント',
    '블루프린트', '대본', '시나리오', '공감도', '레조넌스', '트리트먼트',
    'drehbuch', 'skript', 'resonanz', 'exposé', 'blaupause',
    'scénario', 'résonance', 'traitement', 'séquencier',
    'sceneggiatura', 'copione', 'risonanza', 'trattamento',
    'draaiboek', 'resonantie', 'blauwdruk',
    'сценари', 'резонанс', 'тритмент', 'чертеж', 'пропуск',
  ],
}

function expandQueryTokens(raw: string): string[] {
  const baseTokens = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}_-]+/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2)

  const expanded = new Set<string>(baseTokens)
  const lower = raw.toLowerCase()
  for (const [canonical, synonyms] of Object.entries(MULTILINGUAL_SYNONYMS)) {
    if (
      baseTokens.includes(canonical) ||
      synonyms.some((syn) => lower.includes(syn))
    ) {
      expanded.add(canonical)
      if (canonical === 'price') expanded.add('tier')
      if (canonical === 'whitelabel') expanded.add('producer')
      if (canonical === 'agency') expanded.add('clients')
      if (canonical === 'error') expanded.add('troubleshooting')
      if (canonical === 'property') expanded.add('property-tours')
      if (canonical === 'express') expanded.add('credit')
    }
  }
  return [...expanded]
}

function buildKnowledgeIndex(): IndexedDoc[] {
  const docs: IndexedDoc[] = []

  const addonSummary = Object.values(ADDON_PACK_CATALOG)
    .map((p) => `$${p.priceUsd} (${p.credits.toLocaleString()} cr)`)
    .join(', ')
  const charter = CHARTER_OFFER_CATALOG.founding_operator

  // 1. Live TIER_CATALOG pricing truth doc
  docs.push({
    id: 'live-pricing-matrix',
    title: 'Live SceneFlow Plans, Wholesale Compute, Add-On Packs & Expiry Rules',
    body: [
      `Explorer ($${TIER_CATALOG.explorer.priceUsd} one-time): ${TIER_CATALOG.explorer.credits.toLocaleString()} cr (${TIER_CATALOG.explorer.computeMarkup.toFixed(1)}× retail, valid ${EXPLORER_CREDIT_SHELF_LIFE_DAYS} days), ${TIER_CATALOG.explorer.storageGb} GB trial storage (30 days), Smart 4K Express preview & 1080p.`,
      `Creator Starter PAYG ($${TIER_CATALOG.hobbyist.priceUsd} PAYG one-time): ${TIER_CATALOG.hobbyist.credits.toLocaleString()} cr (${TIER_CATALOG.hobbyist.computeMarkup.toFixed(1)}× retail, 12-month shelf life), ${TIER_CATALOG.hobbyist.storageGb} GB Vault, ${TIER_CATALOG.hobbyist.voiceCloneSlots} voice clone, zero monthly commitment.`,
      `Creator Express ($${TIER_CATALOG.express.priceUsd}/mo · $${TIER_CATALOG.express.priceUsd * ANNUAL_BILLING_MONTHS_CHARGED}/yr): ${TIER_CATALOG.express.credits.toLocaleString()} starter cr/mo, ${TIER_CATALOG.express.computeMarkup.toFixed(2)}× wholesale compute (~$21/15-min Smart 4K ep), ${TIER_CATALOG.express.storageGb} GB Vault, ${TIER_CATALOG.express.voiceCloneSlots} voice clones.`,
      `Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo · $${TIER_CATALOG.starter.priceUsd * ANNUAL_BILLING_MONTHS_CHARGED}/yr): ${TIER_CATALOG.starter.credits.toLocaleString()} starter cr/mo, ${TIER_CATALOG.starter.computeMarkup.toFixed(2)}× wholesale compute (~$65/50-min Smart 4K film), ${TIER_CATALOG.starter.storageGb} GB Vault, ${TIER_CATALOG.starter.collaborationSeats} seats, ${TIER_CATALOG.starter.voiceCloneSlots} voice clones, all 4K Express & Full-Motion models.`,
      `Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo · $${TIER_CATALOG.pro.priceUsd * ANNUAL_BILLING_MONTHS_CHARGED}/yr): ${TIER_CATALOG.pro.credits.toLocaleString()} starter cr/mo, ${TIER_CATALOG.pro.computeMarkup.toFixed(2)}× wholesale compute, ${TIER_CATALOG.pro.storageGb} GB Vault (25 client portals), ${TIER_CATALOG.pro.collaborationSeats} seats, 100% White-Label Client Portals, Mobile PWA, Vertex AI BYOK (${Math.round(TIER_CATALOG.pro.byokFeePercent * 100)}% fee), $250 Bulk Pack ($0.01/cr).`,
      `Agency Scale Studio ($${TIER_CATALOG.studio.priceUsd}/mo · $${TIER_CATALOG.studio.priceUsd * ANNUAL_BILLING_MONTHS_CHARGED}/yr): ${TIER_CATALOG.studio.credits.toLocaleString()} starter cr/mo, ${TIER_CATALOG.studio.computeMarkup.toFixed(2)}× agency wholesale, ${TIER_CATALOG.studio.storageGb} GB Vault (unlimited client portals), ${TIER_CATALOG.studio.collaborationSeats} team seats, Custom Domain portals, Multi-PM RBAC, Kanban SLA, 1-Click Draft Purge, Vertex AI BYOK (${Math.round(TIER_CATALOG.studio.byokFeePercent * 100)}% fee).`,
      `Wholesale Add-On Packs (valid 12 months / ${ADDON_CREDIT_SHELF_LIFE_DAYS} days, $0.01/cr): ${addonSummary}. Credits expiring soonest are always spent first (FEFO). Pause-to-Vault is $${VAULT_HOSTING_PAUSE_USD_MONTHLY}/mo; extra Vault storage is +$${STORAGE_OVERAGE_USD_PER_100GB}/mo per 100 GB. Founding Operator 90-Day Launchpad: $${charter.priceUsd} (${charter.credits.toLocaleString()} 12-month cr, 90d Pro, locks $${charter.renewalMonthlyUsd}/mo renewal).`,
      `Studio Help AI Chat costs ${TEXT_CREDITS.STUDIO_COACH_CHAT} credits per AI-synthesized question (free instant docs search is always 0 credits).`,
    ].join('\n'),
    keywords: [
      'price', 'tier', 'credit', 'explorer', 'hobbyist', 'express', 'starter', 'pro', 'studio',
      'billing', 'expiry', 'vault', 'seats', 'whop', 'pause', 'wholesale', 'annual', 'charter', 'founding',
    ],
    contextId: 'billing',
    kind: 'pricing',
    action: { label: 'Open Plans & Billing', href: '/dashboard/settings/billing' },
  })

  // 2. Unified Production Budget Engine & Pipeline Economics
  docs.push({
    id: 'live-unified-budget-pipelines',
    title: 'Unified Credit Calculator, Smart 4K Express & AI Engine Unit Economics',
    body: [
      `Supported Production Pipelines: ${Object.values(UNIFIED_PIPELINE_SPECS).map((p) => `${p.label} [${p.slaLabel}]`).join(' | ')}.`,
      `Shot Pacing Presets: ${Object.values(SHOT_PACING_PRESETS).map((s) => `${s.label} — ${s.description}`).join(' | ')}.`,
      `Key Unit Baselines (1 credit = $0.01; wholesale subscribers pay 1.30×–1.40× COGS vs 2.0× retail): Nano Banana 3 stills (${IMAGE_CREDITS.FRAME_GENERATION} cr 1K Draft / ${IMAGE_CREDITS.FINAL_FRAME_GENERATION} cr 2K Final / ${IMAGE_CREDITS.PRO_IMAGE_4K} cr Native 4K retail floors), Gemini Omni 1.2 Flash video (up to 15s shots; Draft 360p/720p then 1-click upscale to 1080p/4K), Gemini TTS (${AUDIO_CREDITS.GEMINI_TTS_PER_1K_CHARS} cr/1k chars ≈ 1 min) vs ElevenLabs (${AUDIO_CREDITS.ELEVENLABS_PER_1K_CHARS} cr/1k chars), Lyria background music, Cloud Run 4K/1080p FFmpeg render.`,
      'Use the Studio Academy Credit Calculator (/dashboard/help?tab=calculator), the in-room Blueprint Cost Estimator, or Production Budget Manager inside Production Stage to forecast credits, live actuals, schedules, and VSP client margins.',
    ].join('\n'),
    keywords: [
      'calculator', 'credit', 'budget', 'smart 4k', 'express', 'hybrid', 'omni', 'nano banana',
      'upscale', 'pacing', 'tts', 'gemini tts', 'elevenlabs', 'lyria', 'wholesale', 'margin',
    ],
    contextId: 'billing',
    kind: 'pricing',
    action: { label: 'Open Credit Calculator', href: '/dashboard/help?tab=calculator' },
  })

  // 3. VSP Service-in-a-Box Playbooks & Rate Cards
  docs.push({
    id: 'live-vsp-service-in-a-box',
    title: 'VSP Service-in-a-Box Playbooks, Client Rate Cards & Partner Referrals',
    body: Object.values(SERVICE_IN_A_BOX_PLAYBOOKS)
      .map(
        (pb) =>
          `${pb.title} (${pb.roleTag}): Partner targets: ${pb.partnerTargetAudience}. Packages: ${pb.rateCardTiers
            .map((t) => `${t.name} @ $${t.suggestedPriceUsd} (~${t.estCredits.toLocaleString()} cr)`)
            .join('; ')}.`
      )
      .join('\n'),
    keywords: [
      'vsp', 'agency', 'whitelabel', 'producer', 'memoir', 'real estate', 'training', 'sop',
      'brand story', 'rate card', 'pricing', 'client', 'margin', 'referral', 'service in a box', 'launchpad',
    ],
    contextId: 'producer',
    kind: 'guide',
    action: { label: 'Open Producer Launchpad', href: '/dashboard/producer' },
  })

  // 4. True-Space 360° Property Tours
  docs.push({
    id: 'live-property-tours-360',
    title: 'True-Space 360° Property Tours: Presets, Virtual Staging, Agent PiP & Embeds',
    body: [
      'True-Space 360° Property Tours (/dashboard/property-tours) turns MLS listing stills into compass-linked N/E/S/W 360° rooms with Virtual Declutter, up to 3 toggleable Designer Interior Styles, Studio Voiceover / Cloned Agent Voice / Cloned Agent Video PiP, multilingual narration, responsive <iframe> website embeds, and buyer lead capture.',
      `Tour Pricing Presets: ${TOUR_PRICING_PRESETS.map((p) => `${p.shortLabel} (${p.config.roomCount} rooms, ${p.config.decorLayersPerRoom} staging layers)`).join(' | ')}.`,
      'Test with the 1-click Malibu Oceanfront Demo Residence on /dashboard/property-tours or model exact listing credits & VSP profit margin in the 360° Property Tours tab inside Studio Academy Credit Calculator.',
    ].join('\n'),
    keywords: [
      'property', 'property-tours', '360', 'real estate', 'mls', 'broker', 'staging', 'declutter',
      'virtual staging', 'iframe', 'embed', 'agent pip', 'leads', 'tour', 'hospitality',
    ],
    contextId: 'property-tours',
    kind: 'guide',
    action: { label: 'Open 360° Property Tours', href: '/dashboard/property-tours' },
  })

  for (const guide of Object.values(JIT_CONTEXT_GUIDES)) {
    for (const h of guide.hotspots) {
      docs.push({
        id: `hotspot-${h.id}`,
        title: `${guide.shortTitle} · ${h.label}`,
        body: [h.summary, h.proTip ? `Tip: ${h.proTip}` : '', h.creditNote ? `Cost: ${h.creditNote}` : '']
          .filter(Boolean)
          .join(' '),
        keywords: [guide.id, guide.shortTitle.toLowerCase(), h.label.toLowerCase(), h.locationTag.toLowerCase()],
        contextId: guide.id,
        kind: 'hotspot',
        action: h.actionHref
          ? { label: h.actionLabel || `Open ${guide.shortTitle}`, href: h.actionHref }
          : {
              label: `Inspect #${h.number} in ${guide.shortTitle}`,
              contextId: guide.id,
              hotspotNumber: h.number,
              actionEvent: h.actionEvent,
            },
      })
    }

    for (const faq of guide.troubleshooting) {
      docs.push({
        id: `faq-${guide.id}-${faq.question.slice(0, 24)}`,
        title: faq.question,
        body: faq.answer,
        keywords: [guide.id, 'troubleshooting', 'faq', guide.shortTitle.toLowerCase()],
        contextId: guide.id,
        kind: 'faq',
        action: faq.fixActionHref
          ? { label: faq.fixActionLabel || `Open ${guide.shortTitle}`, href: faq.fixActionHref }
          : faq.fixActionEvent
            ? { label: faq.fixActionLabel || 'Run Action', contextId: guide.id, actionEvent: faq.fixActionEvent }
            : { label: `View ${guide.shortTitle} Screen Map`, contextId: guide.id },
      })
    }
  }

  for (const article of HELP_KNOWLEDGE_ARTICLES) {
    docs.push({
      id: article.id,
      title: article.title,
      body: `${article.summary}\n${article.bullets.map((b) => `• ${b}`).join('\n')}\nPro Tip: ${article.proTip}`,
      keywords: [...article.tags, article.category],
      contextId: article.category,
      kind: 'guide',
      action: {
        label: `Open ${JIT_CONTEXT_GUIDES[article.category]?.shortTitle || 'Academy'}`,
        href: getFallbackHrefForContext(article.category),
      },
    })
  }

  for (const course of INTERACTIVE_TUTORIALS) {
    docs.push({
      id: `course-${course.id}`,
      title: `Tutorial: ${course.title}`,
      body: `${course.subtitle} Outcome: ${course.outcome} Steps: ${course.steps.map((s) => `${s.stepNumber}. ${s.title}`).join(' ')}`,
      keywords: ['tutorial', course.level.toLowerCase(), ...course.steps.map((s) => s.contextId)],
      contextId: course.steps[0]?.contextId || 'dashboard',
      kind: 'tutorial',
      action: {
        label: `Start "${course.title}"`,
        href: `/dashboard/help?tab=tutorials&course=${course.id}`,
      },
    })
  }

  for (const pb of CREATOR_PLAYBOOKS) {
    docs.push({
      id: `playbook-${pb.id}`,
      title: `Playbook: ${pb.persona} (${pb.recommendedPlan})`,
      body: `${pb.tagline} ${pb.workflowSummary} ${pb.milestones.map((m) => `${m.phase}: ${m.action}`).join(' ')}`,
      keywords: ['playbook', pb.id, pb.track, pb.recommendedPlan.toLowerCase()],
      contextId:
        pb.id === 'hybrid-agency-studio'
          ? 'agency-ops'
          : pb.id === 'vsp-real-estate-tours'
            ? 'property-tours'
            : pb.track === 'vsp'
              ? 'producer'
              : 'dashboard',
      kind: 'guide',
      action: { label: pb.launchLabel, href: pb.launchHref },
    })
  }

  return docs
}

const KNOWLEDGE_INDEX = buildKnowledgeIndex()

export function retrieveStudioCoachContext(
  question: string,
  currentContextId: JitContextId = 'dashboard',
  limit = 6
): IndexedDoc[] {
  const tokens = expandQueryTokens(question)
  if (tokens.length === 0) {
    return KNOWLEDGE_INDEX.filter((d) => d.contextId === currentContextId).slice(0, limit)
  }

  const scored = KNOWLEDGE_INDEX.map((doc) => {
    const haystack = `${doc.title} ${doc.body} ${doc.keywords.join(' ')}`.toLowerCase()
    const titleLower = doc.title.toLowerCase()
    let score = 0
    for (const token of tokens) {
      if (doc.keywords.some((k) => k.includes(token))) score += 5
      if (titleLower.includes(token)) score += 4
      if (haystack.includes(token)) score += 2
    }
    if (score > 0 && doc.contextId === currentContextId) {
      score += 1.5
    }
    if (tokens.includes('price') && doc.kind === 'pricing') score += 8
    if (tokens.includes('byok') && doc.id.includes('byok')) score += 6
    if (tokens.includes('agency') && (doc.contextId === 'agency-ops' || doc.id === 'live-vsp-service-in-a-box')) score += 5
    if (tokens.includes('whitelabel') && (doc.contextId === 'producer' || doc.id === 'live-vsp-service-in-a-box')) score += 5
    if (tokens.includes('property') && doc.contextId === 'property-tours') score += 8
    if (tokens.includes('express') && (doc.id === 'live-unified-budget-pipelines' || doc.id === 'kb-smart-4k-budget-engine')) score += 6
    if (tokens.includes('error') && doc.id === 'kb-flowdirector-qa') score += 6
    if (tokens.includes('mobile') && doc.id === 'kb-mobile-companion-pwa') score += 8
    return { doc, score }
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)

  if (scored.length === 0) {
    return KNOWLEDGE_INDEX.filter((d) => d.contextId === currentContextId).slice(0, Math.min(3, limit))
  }

  return scored.slice(0, limit).map((s) => s.doc)
}

export function buildGroundedCoachPromptContext(docs: IndexedDoc[]): string {
  return docs
    .map((d, i) => `[${i + 1}] (${d.kind.toUpperCase()} — ${d.title})\n${d.body}`)
    .join('\n\n')
}

/**
 * Compact factual summary of SceneFlow Studio's live architecture, routes, plans,
 * pipelines, and VSP tools included in every AI Coach system prompt.
 */
export function buildPlatformSystemOverview(): string {
  return [
    'SCENEFLOW STUDIO PLATFORM OVERVIEW (LIVE TRUTH):',
    '• Core Studio Rooms: Command Center (/dashboard), Projects & 6-Column Kanban (/dashboard/projects), Series Room (/dashboard/series), Blueprint Room & Audience Resonance™ + Blueprint Cost Estimator (/dashboard/studio/new-project), Production Stage & Continuity Vault + Production Budget Manager + Walk-Away Production Agent + FlowDirector QA (/dashboard/workflow/vision/[projectId]), Final Cut & Screening Room + 70+ language stem-separated dubbing + zero-login /s/ review links.',
    '• White-Label VSP & Agency Tools: Producer & Team Hub (/dashboard/producer — 4-Step Launchpad, 4 Service-in-a-Box Playbooks & 20% partner pitch scripts, branded Client Intake & iframe embeds, Continuity Quarantine with automatic EXIF GPS stripping & consent ledger, Storyboard MP4 delivery policy, reusable Workflow Templates, Multi-PM RBAC, 14-locale PM auto-routing), Clients & Agency Ops (/dashboard/clients — Client CRM Directory, Blueprint Funnel nudges & +3 iteration grants, Live Production Queue, PM Workload & Margin Scorecard, Storage Hygiene & 1-Click Draft Purge), True-Space 360° Property Tours (/dashboard/property-tours — N/E/S/W rooms, Virtual Declutter, Designer Staging, Cloned Agent Voice/Video PiP, Tour Pricing Calculator, responsive iframe embeds, buyer leads).',
    `• Live Plans (1 cr = $0.01): Explorer ($${TIER_CATALOG.explorer.priceUsd} one-time, ${TIER_CATALOG.explorer.credits} cr, 2.0×), Creator Starter PAYG ($${TIER_CATALOG.hobbyist.priceUsd}, ${TIER_CATALOG.hobbyist.credits.toLocaleString()} cr, 1.8×), Creator Express ($${TIER_CATALOG.express.priceUsd}/mo, ${TIER_CATALOG.express.credits.toLocaleString()} cr/mo, 1.40× wholesale), Creator Studio ($${TIER_CATALOG.starter.priceUsd}/mo, ${TIER_CATALOG.starter.credits.toLocaleString()} cr/mo, 1.35× wholesale), Operator Pro ($${TIER_CATALOG.pro.priceUsd}/mo, ${TIER_CATALOG.pro.credits.toLocaleString()} cr/mo, 1.35× wholesale, 3 seats, 150 GB, White-Label, 20% BYOK), Agency Scale ($${TIER_CATALOG.studio.priceUsd}/mo, ${TIER_CATALOG.studio.credits.toLocaleString()} cr/mo, 1.30× wholesale, 10 seats, 750 GB, Custom Domain, 15% BYOK). Pause-to-Vault: $${VAULT_HOSTING_PAUSE_USD_MONTHLY}/mo. Add-On Packs: $25 (2,500 cr), $100 (10,000 cr), $250 (25,000 cr) valid 12 months. FEFO spending.`,
    '• Production Pipelines & AI Models: Smart 4K Express (80% Nano Banana 3 2K + 20% Native 4K stills, 1K draft retakes, Cloud Run 4K Ken Burns, ~$1/min wholesale), Documentary Hybrid (15%–20% Gemini Omni 1.2 Flash motion + 80%–85% Smart 4K stills + live-action A-roll), Full-Motion Omni 1.2 Flash (up to 15s shots; Draft 360p/720p → 1-click Upscale to 1080p/4K), Veo 3.1, Kling 3.0 Omni (Creative fallback & lipsync), Gemini TTS (~10 cr/1k chars), ElevenLabs, Custom Voice Clones, Lyria music.',
    '• Studio Academy (/dashboard/help): Ask AI & Guides, Interactive Tutorials, Visual Screen Maps, Creator & VSP Playbooks, and Unified Credit Calculator (including VSP Client Margins & 360° Property Tour Calculator). Keyboard shortcuts: ? or Cmd/Ctrl+/ opens in-room help anywhere.',
  ].join('\n')
}

export function buildDeterministicCoachReply(
  question: string,
  currentContextId: JitContextId = 'dashboard'
): StudioCoachReply {
  const docs = retrieveStudioCoachContext(question, currentContextId, 4)

  if (docs.length === 0) {
    return {
      answer:
        'I could not find an exact guide for that question. Try asking the AI Studio Assistant or submit a Support Ticket so our team can help directly.',
      sources: [],
      actions: [
        { label: 'Open Studio Academy', href: '/dashboard/help' },
        { label: 'Open Credit Calculator', href: '/dashboard/help?tab=calculator' },
        { label: 'View Plans & Billing', href: '/dashboard/settings/billing' },
      ],
      mode: 'grounded-instant',
      creditsCharged: 0,
    }
  }

  const primary = docs[0]
  const secondary = docs.slice(1, 3)
  const answerLines: string[] = [
    `**${primary.title}**`,
    primary.body,
  ]

  if (secondary.length > 0) {
    answerLines.push('', '**Related Studio Guidance:**')
    for (const s of secondary) {
      const firstSentence = s.body.split('\n')[0]?.slice(0, 220) || s.body.slice(0, 220)
      answerLines.push(`• **${s.title}**: ${firstSentence}`)
    }
  }

  const seenLabels = new Set<string>()
  const actions: StudioCoachAction[] = []
  for (const d of docs) {
    if (d.action && !seenLabels.has(d.action.label)) {
      seenLabels.add(d.action.label)
      actions.push(d.action)
    }
  }

  return {
    answer: answerLines.join('\n'),
    sources: docs.map((d) => ({
      title: d.title,
      contextId: d.contextId,
      kind: d.kind,
    })),
    actions: actions.slice(0, 3),
    mode: 'grounded-instant',
    creditsCharged: 0,
  }
}
