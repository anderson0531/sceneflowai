import type { StudioLandingCopy } from './types'
import { MOBILE_COMPANION_COPY_ES } from '../mobileCompanionCopy'

export const STUDIO_LANDING_COPY_ES = {
  heroDock: {
    tagline:
      'Crea cautivadoras historias de vida de más de 1 hora, recreaciones históricas y series multiepisodio — o construye un estudio de video de alto margen. Diseñado para una continuidad de formato largo que las herramientas de IA de formato corto no pueden sostener.',
    primaryCta: 'Iniciar Studio ($9)',
    businessCta: 'Negocio de Servicios de Video',
    howItWorksCta: 'Cómo Funciona',
  },
  audienceGateway: {
    eyebrow: 'Un Estudio · Tres Caminos para Triunfar',
    title: 'Crea Mundos Originales.',
    titleAccent: 'O Construye un Negocio Rentable de Video.',
    subtitle:
      'SceneFlow combina un equipo experto de producción con IA y dirección conversacional — impulsando a narradores independientes, creadores de series y negocios de producción para clientes.',
    cards: [
      {
        id: 'services',
        badge: 'Oportunidad de Ingresos · 65–85% de Margen Típico',
        title: 'Negocios de Servicios de Video',
        description:
          'Entrega Memorias de Vida, Recorridos Inmobiliarios, Capacitación Corporativa y Videos de Marca para clientes en horas en lugar de semanas — con propiedad comercial total.',
        highlights: [
          'Portales marca blanca sin login para Entrevista, Blueprint, Continuidad y Proyección',
          'Corte Cine 4K Pre-vis narrado y límites de rondas evitan costosas retomas',
          'Fotos reales del cliente + escenas IA de cine protegen márgenes del 65–85%',
        ],
        ctaLabel: 'Ver Modelos de Negocio y Márgenes',
        targetAnchor: 'video-services',
      },
      {
        id: 'aspiring',
        badge: 'Sin Escuela de Cine ni Prompts Complejos',
        title: 'Narradores y Autores Emergentes',
        description:
          '¿Tienes una memoria, novela o idea de canal en mente? Describe tu historia con tus propias palabras por voz o texto y deja que SceneFlow genere una base experta lista para dirigir.',
        highlights: [
          'Base experta instantánea para Serie, Blueprint y Guion de Producción',
          'Habla o escribe cambios en lenguaje cotidiano — cero sintaxis técnica',
          'Mira tu Corte Cine 4K con voces antes de gastar créditos en video',
        ],
        ctaLabel: 'Hacer el Recorrido de 4 Pasos',
        targetAnchor: 'studio-tour',
      },
      {
        id: 'experienced',
        badge: 'Canales de Series · Podcasts · Pre-vis para Inversores',
        title: 'Creadores y Cineastas con Experiencia',
        description:
          'Olvida las regeneraciones al azar. Bloquea rostros recurrentes, vestuario por plano, voces y escenarios en tu Bóveda de Continuidad — y escala tu producción 10x con agentes autónomos.',
        highlights: [
          'Bóveda de Continuidad multiepisodio y vestuario seleccionable por plano',
          'Evaluación ejecutiva con Audience Resonance y FlowDirector',
          'Agentes autónomos producen 27+ escenas y doblajes en 70+ idiomas',
        ],
        ctaLabel: 'Ver los 5 Superpoderes del Estudio',
        targetAnchor: 'five-superpowers',
      },
    ],
  },
  superpowers: {
    eyebrow: 'La Filosofía de Diseño de SceneFlow',
    title: 'Cinco Superpoderes de Estudio.',
    titleAccent: 'Cero Manuales Técnicos.',
    subtitle:
      'El video con IA tradicional te obliga a unir herramientas sueltas y escribir cientos de prompts frágiles. SceneFlow te entrega una base experta, dirección natural por voz o texto, revisión ejecutiva y agentes autónomos.',
    watchClipLabel: 'Ver Resumen de 30s',
    pillars: [
      {
        id: 'baseline',
        number: '01',
        badge: 'Nunca Enfrentes una Página en Blanco',
        title: 'Generación Automática de Base Experta',
        description:
          'Comienza con una idea sencilla o entrevista guiada. SceneFlow redacta automáticamente una Biblia de Serie, un Blueprint Cinematográfico y un Guion de Producción con arcos individuales, épocas y escenarios.',
        outcomeTag: 'Serie · Blueprint · Guion de Producción',
        videoClipKey: 'comparison',
      },
      {
        id: 'dialog',
        number: '02',
        badge: 'Dirección por Voz o Texto',
        title: 'Control Total de Director mediante Diálogo Inteligente',
        description:
          'Dirige como cineasta, no como ingeniero de prompts. Habla o escribe para ajustar momentos clave, separar personajes por etapas de vida (17, 32, 62 años), elegir vestuario exacto por plano o refinar encuadres.',
        outcomeTag: 'Cero Ingeniería de Prompts',
        videoClipKey: 'direction',
      },
      {
        id: 'review',
        number: '03',
        badge: 'Control Experto Pre y Post Render',
        title: 'Revisión de Video con Audience Resonance y FlowDirector',
        description:
          'Audience Resonance califica tu Serie, Blueprint y Guion antes de producir, y FlowDirector revisa los videos de escena desde la perspectiva de Audiencia y Director, aplicando arreglos en 1 clic vía Shot Director para recrear clips en 20+ proyectos.',
        outcomeTag: 'QA de Video Audiencia + Director · Arreglo en 1 Clic',
      },
      {
        id: 'agents',
        number: '04',
        badge: 'Escala Sin Fricción',
        title: 'Agentes Autónomos de Producción Rápida',
        description:
          'Cuando tu guion y Corte Cine 4K Pre-vis estén listos, lanza Audio Agent, Stills Agent, Clips Agent o los Production Agents completos para producir decenas de escenas y corregir tomas automáticamente.',
        outcomeTag: 'Reemplaza 300+ Prompts Manuales',
        videoClipKey: 'agent',
      },
      {
        id: 'collaboration',
        number: '05',
        badge: 'Aprobación de Clientes y Alcance Global',
        title: 'Enlaces Compartidos, Screening Room y 70+ Idiomas',
        description:
          'Comparte enlaces limpios de navegador para aprobar Blueprint, Guion y cortes con precisión de cuadro en Screening Room — y entrega versiones localizadas en más de 70 idiomas mientras diriges en 14 idiomas nativos de interfaz de Studio.',
        outcomeTag: 'Enlaces · Screening Room · 70+ Doblajes',
        videoClipKey: 'publish',
      },
    ],
    microVisuals: {
      baseline: {
        intakePrompt: 'Entrevista Inicial: «Cuéntame tu historia...»',
        autoBadge: 'Generado en Segundos',
        steps: [
          { step: '1 · Biblia de Serie', detail: 'Arco de 6 Ep. + Bóveda Compartida' },
          { step: '2 · Blueprint del Filme', detail: 'Momentos Clave + Elenco por Edades' },
          { step: '3 · Guion de Producción', detail: 'Diálogos, Vestuario y Cámara' },
        ],
      },
      dialog: {
        quote:
          '«Divide a John en 17, 32 y 62 años — y ponle a Elara su abrigo de seda de gala en el Plano 2.»',
        chipCast: '✓ 3 Fichas de Edad Bloqueadas',
        chipWardrobe: '✓ Plano 2 Vestuario: Abrigo de Gala',
      },
      review: {
        arLabel: 'Audience Resonance + FlowDirector',
        arStatus: 'Etapas Pre-Render + QA de Video',
        gateSeries: 'Serie 90',
        gateBlueprint: 'Blueprint 92',
        gateScript: 'Escena AR 86→89',
        flowDirectorNote:
          'FlowDirector QA de Video: Audiencia AR 86 + Director 81 → reparación en 1 clic recrea el clip (+3 AR)',
      },
      agents: {
        rows: [
          { label: 'Audio Agent · Voces, SFX y Música', status: '27 / 27 Listos' },
          { label: 'Stills Agent · Fotogramas con Continuidad', status: '100% Fijado' },
          { label: 'Clips Agent · Movimiento Autocorregido', status: 'Verificado' },
        ],
      },
      collaboration: {
        approvedBadge: 'Aprobado ✓',
        dubsChip: '+70 Idiomas',
      },
    },
  },
  videoServices: {
    eyebrow: 'Servicios de Entrega de Video · Operadores Independientes y Agencias',
    title: 'Entrega Valor de Producción de $1,500+ con un',
    titleAccent: '50%–80% Menos Costo de Entrega',
    subtitle:
      'Los equipos tradicionales y 30 horas de edición dejan fuera al 90% de las familias, inmobiliarias y comercios. Empieza con Video Memorias insignia mediante socios locales — y suma contratos mensuales recurrentes reduciendo tu costo total (cómputo + tiempo PM) entre un 50% y un 80%.',
    commercialRightsBadge: '100% Propiedad Comercial · Portales de Marca Blanca (Pro+)',
    costSavingsPillLabel: 'Video Memorias Insignia + Contratos B2B Recurrentes',
    verticalsHeading: '1. Lidera con Nuestro Servicio Insignia — y Escala con Retainers Mensuales',
    globalDemandLabel: 'Oportunidad de Mercado Global',
    whoBuysLabel: 'Quiénes Compran Recurrentemente',
    partnerChannelsLabel: 'Aliados de Referidos sin Gasto en Anuncios',
    marginAdvantageLabel: 'Ventaja de Margen y Alcance en SceneFlow',
    calculatorBadge: 'Calculadora por Alcance de Costo y Ganancia',
    calculatorTitle: '2. Pon a Prueba Costo de Entrega y Ganancia Mensual',
    priceTierLabel: 'Paquete para el cliente:',
    priceTierNames: ["Cine Express 4K", "Cine Movimiento Total", "Signature 4K"],
    tierScopePrefix: 'Alcance del paquete:',
    volumeLabel: 'Entregas a clientes / mes:',
    projectsPerMonthSuffix: 'proyectos/mes',
    projectsUnitLabel: 'proyectos',
    stressTestToggleLabel: 'Prueba conservadora: Mes 1 de aprendizaje + Plan Pro ($149/mes)',
    stressTestOnBadge: 'ACTIVO',
    stressTestOffBadge: 'INACTIVO',
    stressTestActiveNote:
      'Modo conservador activo: +60% de tiempo PM inicial, +30% de margen extra en retomas y membresía Operator Pro de $149/mes (incluye 3,500 créditos base/mes + 150 GB Vault).',
    proPlanLineLabel: 'Plan Pro ($149/mes) + cómputo extra',
    proPlanCreditsIncludedNote: ' (3,500 cr incl.)',
    perProjectProfitLabel: 'Ganancia del servicio / proyecto',
    traditionalMarketLabel: 'Tarifa tradicional del mercado',
    typicalFeeLabel: 'Tu precio al cliente',
    fullyLoadedCostLabel: 'Costo de entrega / proyecto',
    costBreakdownSubLabel: 'Créditos + tiempo PM',
    estComputeLabel: 'Cómputo (incl. 20% margen retomas)',
    activeHandsOnLabel: 'Tiempo operador / PM ($35–$50/h)',
    monthlyGrossLabel: 'Facturación Mensual Estimada',
    monthlyNetLabel: 'Ganancia Mensual Est. del Servicio (tras cómputo y tiempo PM)',
    perMonthSuffix: '/ mes',
    marginBadgeSuffix: 'margen de servicio',
    disclaimer:
      'El costo por alcance incluye cómputo en SceneFlow ($0.01/crédito con 20% de margen de retomas) más tiempo PM valorado a $35–$50/h. Activa la Prueba Conservadora para incluir curva de aprendizaje y Plan Pro ($149/mes); excluye captación comercial.',
    launchBusinessCta: 'Crea tu Primer Filme de Muestra ($9)',
    launchBusinessSubnote:
      'Usa el plan Explorer de $9 para producir un portafolio sin marca de agua para aliados locales — y sube a Pro ($149/mes) para activar Portales 100% de Marca Blanca.',
    foundingCharterCta:
      '¿Lanzas un estudio para clientes hoy? Mira la Carta de 25 Plazas para Operadores Fundadores',
    foundingCharterTitle: 'Carta Pro de 90 Días para Operadores Fundadores de Video',
    trustShieldHeading: 'Escudo Empresarial de Margen, Privacidad e IP Comercial',
    trustShieldPillars: [
      {
        title: 'Portales de Marca Blanca sin Login (Pro+)',
        detail:
          'Tus clientes revisan bajo tu nombre, logo y colores sin crear cuenta en SceneFlow ni ver costos de créditos.',
      },
      {
        title: "Cine Express 4K y Cortafuegos de Movimiento",
        detail:
          "Entrega fotogramas 4K fotorrealistas con paneo, voces clonadas, SFX y música como master terminado el mismo día ($149–$249)—o usa ese mismo corte narrado como filtro sin desperdicio antes del video en movimiento completo.",
      },
      {
        title: "Las Fotos e Historias del Cliente Son 100% Privadas",
        detail:
          "Los archivos familiares y corporativos permanecen privados—nunca se usan para entrenar modelos públicos de IA—con eliminación automática de GPS EXIF y consentimiento registrado.",
      },
    ],
    playbooksBadge: 'Kits Operativos «Servicio en Caja» Incluidos',
    playbooksHeading: 'Playbooks por Vertical, Tarifarios y Guiones para Aliados',
    playbooksSubtitle:
      'Evita empezar desde cero con procedimientos comerciales probados integrados directamente en SceneFlow Studio:',
    playbooksItems: [
      "Biógrafo IA en 70+ Idiomas de Película y Guías de Entrevista (14 Idiomas Nativos de Interfaz del Portal)",
      'Tarifarios de 3 Niveles y Calculadora de Margen Mínimo',
      'Plantilla de Comisión 20% para Residencias, Funerarias e Inmobiliarias',
      'Registro Integrado de Consentimiento de Medios, Edades y Voz',
    ],
    blueprintFlywheel: {
      badge: 'Descubrimiento Automático con 0 Min de PM · 83% Margen Neto',
      title: 'Genera Ingresos Automáticos Antes de que un PM Toque el Proyecto',
      subtitle:
        'A la mayoría de los clientes les cuesta redactar un guion desde cero, pero revisan con facilidad un borrador ilustrado y narrado. SceneFlow convierte la captación en un Blueprint Pass autofinanciado y colaborativo que genera margen incluso en proyectos en pausa.',
      cards: [
        {
          tag: 'Pase $29 + Paquetes $19 · 0 Min PM',
          title: 'Blueprint Pass Autofinanciado e Iteraciones Extra',
          detail:
            'El cliente paga $29 al inicio y recibe storyboards ilustrados, narración multilingüe y Audience Resonance en ~3 min (~83% margen incluso si pausa)—más paquetes autogestionados de $19 (+3 revisiones / +2 AR).',
        },
        {
          tag: 'Borrador 1 Rápido y Auténtico',
          title: 'Fichas de Memoria, Revisión Rápida y Cero Ficción',
          detail:
            'Fichas de hitos por vertical (bodas, ascensos, deportes, pruebas, espacios) y una revisión rápida de 15 s por voz o texto capturan personas y logros clave sin inventar hechos biográficos.',
        },
        {
          tag: 'Enlace Dual y Filtro del Cliente',
          title: 'Enlace de Solo Comentarios para Familia/Equipo y Control Total',
          detail:
            'Tu cliente recibe un Portal Director privado y comparte un enlace de solo comentarios con familia o equipo. Los invitados escuchan en 70+ idiomas de filme (con interfaz nativa del portal en 14 idiomas) y comentan sin gastar rondas ni aprobar; el cliente filtra notas + mejoras de AR en 1 actualización que refresca audio y storyboards.',
        },
        {
          tag: 'Asignación Diferida de PM',
          title: 'PM Asignado Solo al Aprobar + Embudo de Conversión',
          detail:
            'Cero horas de PM hasta que el cliente pulsa Aprobar Blueprint. Monitorea Blueprints inactivos (>48 h / >7 d) o sin rondas en el Embudo Blueprint con recordatorios en 1 clic, recargas +3 e ingresos automáticos.',
        },
      ],
    },
    agencyScaleOps: {
      badge: 'Escala Multi-PM · Cientos de Proyectos de Clientes',
      title: 'Centro de Operaciones de Agencia Integrado en el Estudio',
      subtitle:
        'Escala de operador individual a agencia global multi-PM sin hojas de cálculo, ventas no pagadas, fuga de márgenes ni exceso de almacenamiento.',
      pillars: [
        {
          title: 'Embudo Blueprint, Kanban y Avisos SLA',
          detail:
            'Separa Blueprint Passes autogestionados de la producción activa—detecta Blueprints sin aprobar (>48 h/7 d) y rondas agotadas con recordatorios de marca blanca en 1 clic y bonos de +3 iteraciones.',
        },
        {
          title: 'CRM de Clientes, Ingresos Automáticos y Scorecard PM',
          detail:
            'Suma automáticamente Blueprint Passes de $29, paquetes de $19 y pedidos completos mientras monitoreas consumo de créditos, tiempos de entrega y margen bruto real por PM.',
        },
        {
          title: 'Asignación Diferida de PM y Aislamiento de Equipo',
          detail:
            'Mantén los Blueprint Passes sin carga humana, enruta PMs por idioma solo al aprobar, delega Biblias de Serie y aísla equipos con Revisores QA de 0 créditos.',
        },
        {
          title: 'Escala Ilimitada y Purga en 1 Clic',
          detail:
            'Búsqueda en servidor y acciones masivas sobre cientos de proyectos más Archivar y Purgar Borradores preservando másteres y Biblias.',
        },
      ],
    },
    workflowHeading: 'Cómo Fluye un Proyecto de Marca Blanca en 4 Pasos Simples',
    stepPrefix: 'Paso',
    workflowSteps: [
      {
        step: '01',
        title: 'Entrevista Guiada Autofinanciada ($29)',
        detail:
          'El cliente adquiere el Blueprint Pass ($29), marca fichas de hitos clave, cuenta su historia por voz o texto con consentimiento y confirma una revisión rápida de 15 s con rigor documental.',
      },
      {
        step: '02',
        title: 'Blueprint Vivo, Filtro Familiar y Auto-Revisiones',
        detail:
          'En ~3 min recibe storyboards ilustrados, audio multilingüe y AR, comparte enlace de solo comentarios con familia/equipo, filtra notas en revisiones IA (o suma paquetes de $19) y aprueba para asignar un PM.',
      },
      {
        step: '03',
        title: "Carga Móvil de Fotos, Pronunciación y Bloqueo de Continuidad",
        detail:
          "Los clientes suben fotos reales desde su teléfono (sin GPS EXIF), añaden una guía fonética de 10 segundos para nombres o ciudades y aprueban Elenco, Vestuario y Sets con rondas limitadas.",
      },
      {
        step: '04',
        title: "Entrega Express 4K el Mismo Día o Screening Room Completo",
        detail:
          "Activa liberación supervisada de 1 toque por el PM (o piloto automático) hacia la Screening Room sin inicio de sesión. La aprobación dispara el render 4K y envía el enlace de descarga—actualizable a Movimiento Total sin retrabajo.",
      },
    ],
    verticals: [
      {
        id: 'memoir',
        tabLabel: 'Video Memorias',
        roleTag: '★ Servicio Insignia de Alto Margen',
        badge: "$149–$1,250 / filme · Tarifa tradicional: $1,200–$4,500+",
        title: 'Historias de Vida, Recreaciones de 1+ Hora y Biografías Familiares Multiepisodio',
        description:
          'Comienza con un Largometraje o Serie por Episodios Express 4K el Mismo Día desde $149 (hasta 60 min / 360 fotogramas dirigidos + tráiler de 1–3 min) recreando capítulos no filmados con personas, lugares, cultura e historia fieles a cada época — o actualiza sin retrabajo a recreaciones Full-Motion multiedad (17 → 32 → 62 años).',
        globalMarketNeed:
          'Cientos de millones de padres mayores, bodas de oro y homenajes de vida ocurren cada año en el mundo, pero más del 90% nunca se filma porque un equipo de $2,000+ es inaccesible.',
        clientBuyer:
          'Familias celebrando cumpleaños clave, bodas de oro, jubilaciones y homenajes familiares',
        partnerChannels:
          'Planificadores patrimoniales, residencias sénior, directores funerarios y organizadores de eventos (comisión del 15–20%)',
        traditionalMarketRangeLabel: '$1,200–$4,500+',
        typicalRetailUsd: 349,
        priceTiersUsd: [149, 349, 699],
        tierScopeLabels: [
          'Largometraje o Serie Express 4K (hasta 60 min / 360 fotogramas · Mismo día) + Tráiler 1–3 min · Recreaciones con Edad Fija, Voces y Música',
          'Documental de Vida Híbrido Full-Motion 30–60 min o Serie de 4 Episodios · Recreaciones de Época Multiedad · 2 Idiomas',
          'Largometraje Signature 60–150 min o Serie Legado de 6–8 Episodios · Épocas Full-Motion 4K, Contexto Cultural y Reliquias Fijas · 4 Idiomas',
        ],
        computeTiersUsd: [17, 42, 98],
        operatorTiersUsd: [35, 70, 105],
        activeTimeTiersLabels: ["~15 min", '~1.75 h', '~3.0 h'],
        retailRangeLabel: "$149–$1,250",
        estComputeUsd: 42,
        estOperatorUsd: 70,
        activeMinutesLabel: '~1.75 h',
        keyAdvantage:
          'Nuestro nicho más rentable con expansión familiar: continuidad multiedad (~$122 costo total) entregada directamente a las listas de YouTube de la familia con Códigos de Serie y alertas multilingües que impulsan el capítulo del siguiente familiar.',
      },
      {
        id: 'realestate',
        tabLabel: 'Visión Inmobiliaria',
        roleTag: '↻ Retainer $500–$1,800+ para Brókers y Desarrolladores',
        badge: '$149–$1,650 / propiedad · Tarifa CGI y Staging: $3,500–$18,000+',
        title: 'Visualización de Renovación, Estilo de Vida y Preconstrucción',
        description:
          'Deja de competir con tours baratos en dron de 60 segundos. Resuelve la falta de imaginación del comprador con filmes "Antes y Después" de 10–15 min en 4 capítulos sobre remodelación y reuniones familiares — además de recorridos de Preconstrucción y Terrenos sin desarrollar con horizonte fijado en más de 70 idiomas.',
        globalMarketNeed:
          'Las casas de lujo anticuadas quedan sin vender porque los compradores no pueden imaginar la remodelación — y los desarrolladores luchan por vender terrenos vírgenes sin renders CGI 3D de $10,000+ que tardan semanas.',
        clientBuyer:
          'Agencias inmobiliarias de lujo, constructores de casas a medida, desarrolladores de terrenos, inversionistas fix-and-flip y hospitalidad boutique',
        partnerChannels:
          'Agencias de lujo, equipos de foto/dron inmobiliario, estudios de staging arquitectónico y constructores de casas a medida',
        traditionalMarketRangeLabel: '$3,500–$18,000+',
        typicalRetailUsd: 699,
        priceTiersUsd: [149, 699, 1650],
        tierScopeLabels: [
          'Visión Inmobiliaria Express 4K y Staging Virtual (Mismo día) · Mobiliario Virtual + Historia del Vecindario · 1 idioma',
          'Filme de Remodelación "Antes y Después" de 10–15 min en 4 Capítulos (Estructura → Remodelación → Jardín → Reuniones Familiares) · 2 idiomas',
          'Filme de Propiedad en Preconstrucción y Terreno Virgen con Horizonte Fijado + Escuelas y Ediciones para Compradores Internacionales (4+ idiomas) + Hoja QR',
        ],
        computeTiersUsd: [5, 36, 76],
        operatorTiersUsd: [12, 100, 195],
        activeTimeTiersLabels: ['~15 min', '~2.0 h', '~3.9 h'],
        retailRangeLabel: '$149–$1,650',
        estComputeUsd: 36,
        estOperatorUsd: 100,
        activeMinutesLabel: '~2.0 h',
        keyAdvantage:
          'Escapa del tope de $150 de los tours en dron: abre puertas con Staging Virtual Express de $149, luego cierra filmes de remodelación "Antes y Después" de $699 (~81% margen) y retainers de Preconstrucción con horizonte fijado de $1,650.',
      },
      {
        id: 'training',
        tabLabel: 'Capacitación y SOPs',
        roleTag: '↻ Retainer Corporativo B2B',
        badge: "$249–$1,800 / módulo · Tarifa tradicional: $1,500–$5,000+",
        title: 'Inducción Corporativa, Seguridad y Cursos Multilingües',
        description:
          'Bloquea un instructor consistente, uniformes y entornos de trabajo en tu Bóveda de Continuidad — y entrega módulos claros localizados al idioma nativo de cada empleado.',
        globalMarketNeed:
          'Cada planta industrial, red de clínicas, restaurante y franquicia en el mundo enfrenta rotación de personal, normas de seguridad y equipos multilingües que requieren video SOP.',
        clientBuyer:
          'Equipos de RR. HH. y formación, plantas industriales, clínicas médicas, restaurantes y franquicias',
        partnerChannels:
          'Consultores externos de RR. HH., auditores de seguridad laboral, integradores LMS y asociaciones de franquicias',
        traditionalMarketRangeLabel: '$1,500–$5,000+',
        typicalRetailUsd: 950,
        priceTiersUsd: [249, 950, 1800],
        tierScopeLabels: [
          "SOP Narrado Express 4K (5 min · Mismo día) · Instructor fijo + Voz clonada y SFX · 1 idioma",
          'Curso Seguridad / Inducción 10 min · 3 Idiomas',
          'Currículo Multi-Capítulo 20 min · 6+ Idiomas',
        ],
        computeTiersUsd: [9, 40, 78],
        operatorTiersUsd: [18, 125, 210],
        activeTimeTiersLabels: ["~20 min", '~2.5 h', '~4.2 h'],
        retailRangeLabel: "$249–$1,800",
        estComputeUsd: 40,
        estOperatorUsd: 125,
        activeMinutesLabel: '~2.5 h',
        keyAdvantage:
          'Contratos B2B duraderos: 70%+ menos costo (~$165 vs $3,000+ en vivo) y cobras actualizaciones rápidas cada vez que cambia una norma.',
      },
      {
        id: 'brand',
        tabLabel: 'Historias de Marca',
        roleTag: '↻ Paquete Recurrente PyME y Agencia',
        badge: "$199–$1,200 / paquete · Tarifa tradicional: $3,000–$8,000+",
        title: 'Historias de Fundadores, Videos para Clínicas y Anuncios',
        description:
          'Produce historias de marca de alta conversión para sitios web junto con tráilers verticales 9:16 automáticos para Instagram, TikTok y YouTube Shorts — revisados con el cliente en Screening Room.',
        globalMarketNeed:
          'Más de 30 millones de clínicas, despachos legales, restaurantes y comercios locales en el mundo necesitan videos web de confianza y anuncios 9:16, pero no pueden pagar $5,000+.',
        clientBuyer:
          'Consultorios médicos y dentales, despachos legales, PyMEs locales, agencias web y comercio electrónico',
        partnerChannels:
          'Estudios de diseño web, agencias SEO/Ads, cámaras empresariales y consultores médicos/legales',
        traditionalMarketRangeLabel: '$3,000–$8,000+',
        typicalRetailUsd: 650,
        priceTiersUsd: [199, 650, 1200],
        tierScopeLabels: [
          "Filme de Marca Express 4K (90s · Mismo día) · Fotogramas 4K con paneo + Narración y Música · Master 4K auto",
          'Historia de Fundador 2 min + 2 Cortes Sociales 9:16',
          'Filme de Marca + 4 Variaciones Multilingües de Anuncios',
        ],
        computeTiersUsd: [7, 28, 56],
        operatorTiersUsd: [15, 88, 150],
        activeTimeTiersLabels: ["~18 min", '~1.75 h', '~3.0 h'],
        retailRangeLabel: "$199–$1,200",
        estComputeUsd: 28,
        estOperatorUsd: 70,
        activeMinutesLabel: '~1.75 h',
        keyAdvantage:
          'Producción marca blanca para agencias web y clínicas locales (~$116 de costo total) con cortes verticales 9:16 automáticos.',
      },
    ],
  },
  guidedTour: {
    eyebrow: 'Recorrido Visual del Estudio · Sin Jerga',
    title: 'Cuatro Salas Conectadas.',
    titleAccent: 'Un Flujo Sin Esfuerzo.',
    subtitle:
      'Conoce las 4 puertas del Estudio en 60 segundos —Series Room, Blueprint Room, Production Stage y Screening Room— antes de probar esos mismos enlaces interactivos en los 6 Ejemplos de Producción completos que siguen.',
    stepPrefix: 'Paso',
    lensLabel: 'Enfoque de vista previa:',
    lensCreator: 'Serie Original («The Glass Ledger»)',
    lensService: 'Servicio a Clientes («Video Memoria de Vida»)',
    watchRoomVideoLabel: 'Ver Tour de 30s',
    inspectFullScreenLabel: 'Ver Pantalla Completa del Estudio',
    openLiveScreeningLabel: 'Abrir Screening Room en Vivo',
    screeningModalTitle: 'The Glass Ledger — Screening Room de Demostración',
    examplesBridgeText:
      'Ahora que conoces las 4 salas del Estudio, pruébalas en vivo en 6 géneros completos:',
    examplesBridgeCta: 'Probar las 4 Salas en los Ejemplos de Producción',
    rooms: [
      {
        id: 'series-desk',
        stepNumber: '01',
        tabLabel: 'Series Room',
        badge: 'Universo Multiepisodio y Biblia de Continuidad',
        title: 'Construye un Universo Reutilizable una Vez — No un Solo Clip',
        promise:
          'Describe un canal de series, programa de formación o biografía por capítulos una sola vez. SceneFlow crea tu Biblia de Historia, Pizarra de Episodios y Reference Library compartida para mantener coherencia total.',
        creatorExampleTitle: 'The Glass Ledger · Thriller Neo-Noir de 6 Episodios',
        creatorExampleNote:
          'Elenco compartido (Elara Vance, Marcus Thorne, Dr. Aris Kael), escenario de la Bóveda y utilería del Códice bloqueados en los 6 episodios con 91/100 en Audience Resonance.',
        serviceExampleTitle: 'Legado Familiar por Capítulos o Currículo Empresarial',
        serviceExampleNote:
          'Guarda los presentadores aprobados, épocas familiares o sedes del cliente una vez — y genera del Episodio 2 al 10 en un clic sin desviación visual.',
        callouts: [
          {
            label: 'Base Instantánea y Puntaje de Audience Resonance',
            detail:
              'Genera automáticamente sinopsis, arcos por episodio y análisis de resonancia antes de producir.',
          },
          {
            label: 'Reference Library Compartida',
            detail:
              'Personajes, voces, vestuarios, locaciones y objetos se transfieren automáticamente a cada episodio.',
          },
          {
            label: 'Dirección de Serie por Voz o Texto',
            detail:
              'Habla o escribe ajustes para remodelar arcos de temporada o episodios individuales sin esfuerzo.',
          },
        ],
        visuals: {
          topBadge: 'Audience Resonance Serie: 91 / 100 · 6 Episodios Sincronizados',
          bottomBadge: 'Reference Library Compartida Fijada en Todos los Episodios',
          thumbLabels: [
            'Elara Vance · Protagonista',
            'Marcus Thorne · Elenco',
            'Bóveda de Archivo · Set',
            'Códice de Cuarzo · Utilería',
          ],
        },
      },
      {
        id: 'blueprint-board',
        stepNumber: '02',
        tabLabel: 'Blueprint Room',
        badge: 'Entrevista Guiada, Elenco por Edades y Luz Verde',
        title: 'Asegura una Historia Emotiva y tu Elenco Antes de Gastar en Video',
        promise:
          'Comienza con una entrevista natural o concepto. Blueprint Room estructura tus momentos clave, destaca personajes individuales por escena, fija identidad multiedad y permite aprobar vía enlace compartido.',
        creatorExampleTitle: 'Tratamiento por Escenas y Estilo Visual Bloqueado',
        creatorExampleNote:
          'Cada momento une intención dramática, personajes participantes, reglas de iluminación anamórfica y comentarios narrados de Audience Resonance.',
        serviceExampleTitle: 'Blueprint Pass ($29) sin Horas de PM y Filtro Familiar',
        serviceExampleNote:
          'Las fichas de memoria y la protección antifantasia entregan un Borrador 1 ilustrado y narrado en ~3 min. El cliente comparte un enlace de solo comentarios con familia, filtra notas + sugerencias AR en revisiones IA (con audio y storyboards renovados) y activa un PM solo al aprobar.',
        callouts: [
          {
            label: 'Fichas de Memoria y Protección Anti-Ficción',
            detail:
              'Hitos clave por vertical y revisión rápida de 15 s por voz/texto capturan personas y épocas reales sin inventar datos biográficos.',
          },
          {
            label: 'Enlace Dual para Familia / Equipo y Filtro del Cliente',
            detail:
              'Los invitados escuchan en 70+ idiomas de filme (14 idiomas nativos de interfaz) y comentan sin gastar rondas ni aprobar; el cliente selecciona notas para 1 revisión IA limpia.',
          },
          {
            label: 'Audio y Storyboards Renovados + Paquetes de $19',
            detail:
              'Cada iteración re-ilustra escenas nuevas, regenera la narración, recalcula Audience Resonance y permite ampliar +3 iteraciones al instante.',
          },
        ],
        visuals: {
          topBadge: 'Blueprint AR: 92 / 100 · Elenco Destacado por Escena',
          bottomBadge: 'Continuidad Multiedad + Enlace de Aprobación para Clientes',
          thumbLabels: [
            'Arco de Protagonista',
            'Dr. Aris Kael · Escena 2',
            'Muelle del Puerto · Acto II',
            'Llave Crono · Objeto Clave',
          ],
        },
      },
      {
        id: 'production-stage',
        stepNumber: '03',
        tabLabel: 'Production Stage',
        badge: 'Shot Director, Control de Vestuario y Agentes Autónomos',
        title: 'Previsualiza el Corte Cine 4K con Voces — Luego Deja que los Agentes Produzcan',
        promise:
          'Revisa tu Guion de Producción base, bloquea referencias de continuidad, reproduce el Corte Cine 4K Pre-vis completo con voces, elige el vestuario exacto por plano en Shot Director y ejecuta agentes autónomos.',
        creatorExampleTitle: 'Escena 1: Bóveda Subterránea · Anamórfico 4K',
        creatorExampleNote:
          'Cambia el vestuario de Elara por plano, dirige encuadres por voz o texto, mezcla diálogo/SFX/música en Production Mixer y lanza los Production Agents.',
        serviceExampleTitle: 'Fotos Reales del Cliente + Recreaciones Cinematográficas',
        serviceExampleNote:
          'Combina fotografías reales con efecto Ken Burns y recreaciones IA en 4K para recuerdos no fotografiados — manteniendo una memoria de 12 min en $43–28 de cómputo (y filmes legado de 20 min en 4K bajo ~$75).',
        callouts: [
          {
            label: 'Vestuario por Plano y Shot Director por Voz/Texto',
            detail:
              'Selecciona atuendos exactos en cada toma y refina encuadres o expresiones conversando.',
          },
          {
            label: 'Cortafuegos de Presupuesto con Corte Cine 4K Pre-vis',
            detail:
              'Escucha diálogos, narración, efectos y música sobre fotogramas antes de gastar créditos de movimiento.',
          },
          {
            label: 'Audio Agent, Stills Agent y Clips Agent Autónomos',
            detail:
              'Genera escena por escena o activa la producción automatizada completa.',
          },
        ],
        visuals: {
          topBadge: 'Shot Director · Vestuario Seleccionado · Corte Cine 4K Pre-vis Listo',
          bottomBadge: 'Audio Agent, Stills Agent y Clips Agent Orquestan Todas las Escenas',
          thumbLabels: [
            'Plano 1 · Plano General Bóveda',
            'Plano 3 · Macro Bisagra',
            'Escena 2 · Entrega de Llave',
            'Escena 3 · Travelling Pasillo',
          ],
        },
      },
      {
        id: 'screening-room',
        stepNumber: '04',
        tabLabel: 'Screening Room',
        badge: 'Revisión Precisa por Cuadro, 70+ Idiomas y Publicación',
        title: 'Colabora por Enlace Privado y Entrega en Cualquier Idioma',
        promise:
          'Proyecta cortes de cine 4K, cortes preliminares y masters 4K finales en un solo reproductor. Recibe notas con código de tiempo, genera más de 70 versiones dobladas y exporta o publica donde quieras.',
        creatorExampleTitle: 'Máster de Estreno, Tráilers Verticales y Doblajes Globales',
        creatorExampleNote:
          'Genera avances verticales 9:16 automáticamente, adapta diálogos en más de 70 mercados y publica en YouTube o postula a SceneFlow Originals.',
        serviceExampleTitle: 'Revisión Sin Fricción para Clientes y Entrega Multilingüe',
        serviceExampleNote:
          'Tus clientes ven el corte en móvil o escritorio sin iniciar sesión, dejan comentarios puntuales y reciben archivos MP4 listos en el idioma de su familia o equipo.',
        callouts: [
          {
            label: 'Enlaces de Revisión Sin Inicio de Sesión',
            detail:
              'Envía enlaces privados `/share/screening-room/` para aprobación rápida de clientes, directivos o familiares.',
          },
          {
            label: 'Sincronización en Escena en 70+ Idiomas',
            detail:
              'Conserva la música y el ambiente sonoro mientras adapta voces y diálogos para audiencias globales.',
          },
          {
            label: 'Exportación Máster 4K y Recortes Promocionales',
            detail:
              'Descarga masters limpios con 100% de derechos comerciales o publica avances directamente en redes sociales.',
          },
        ],
        visuals: {
          topBadge: 'Notas con Código de Tiempo · Enlace para Clientes Sin Registro',
          bottomBadge: '14 Idiomas de Interfaz · Más de 70 Canales de Doblaje en Escena',
          thumbLabels: [
            'EN · Máster Original',
            'ES / PT · Doblaje Sincronizado',
            'ZH / TH / HI · Versiones',
            '9:16 Tráiler Vertical',
          ],
        },
      },
    ],
  },
  useCaseDirectory: {
    viewByUseCaseLabel: 'Explorar por Caso de Uso',
    viewByRoomLabel: 'Explorar por Sala del Estudio',
    tracks: [
      {
        id: 'memoir-services',
        tabLabel: 'Video Memorias y Legado Familiar',
        badge: 'Servicio Insignia · $149–$1,250/Filme',
        headline: 'Transforma Entrevistas Familiares y Fotos Antiguas en Cine Conmemorativo',
        description:
          'Captura una historia de vida con entrevista inteligente, bloquea retratos multiedad desde los años 70 hasta hoy, ejecuta Production Agents autónomos, recrea clips en 1 clic con FlowDirector y entrega por enlace privado de Screening Room.',
        featureIcons: [
          'clientIntake',
          'selfieStudio',
          'startBlueprint',
          'treatment',
          'continuity',
          'directShot',
          'animatic',
          'scriptSupervisor',
          'productionAgent',
          'screeningCollab',
          'languageStreams',
        ],
      },
      {
        id: 'commercial-training',
        tabLabel: 'Agencias de 20 Proyectos y Capacitación',
        badge: '20+ Proyectos Activos · Agentes Autónomos + FlowDirector QA',
        headline: 'Gestiona 20 Proyectos Simultáneos con un 50%–80% Menos de Costo mediante Automatización',
        description:
          'Activa portales marca blanca y topes de créditos para PMs, valida márgenes en Blueprints compartidos, lanza agentes autónomos en 20 proyectos activos, revisa videos en FlowDirector con arreglos en 1 clic y entrega en 70+ idiomas.',
        featureIcons: [
          'producerStudio',
          'clientOps',
          'continuityQuarantine',
          'blueprintShare',
          'productionAgent',
          'scriptSupervisor',
          'budget',
          'byokSecurity',
          'studioAcademy',
          'multilanguageUi',
          'screeningPlayer',
        ],
      },
      {
        id: 'producer-ops-academy',
        tabLabel: 'Centro de Productores, Operaciones con Clientes y Academia',
        badge: 'Agency OS · RBAC multi-PM · Studio Academy y Chat Inteligente',
        headline: 'Operaciones Marca Blanca, CRM de Clientes, Bóveda de Cuarentena y Studio Academy',
        description:
          'Todo lo que las agencias y equipos de producción necesitan más allá de la generación: Studio para productores y equipos, Clientes y Operaciones de Agencia (CRM, Kanban de SLA, embudo y limpieza de bóveda), cuarentena de continuidad sin datos EXIF, BYOK + app móvil, y SceneFlow Studio Academy con un Asistente de Chat Inteligente para guías prácticas y estrategia de producción, Mapas Visuales de Pantalla, Playbooks VSP y Calculadora de Créditos.',
        featureIcons: [
          'producerStudio',
          'clientOps',
          'studioAcademy',
          'continuityQuarantine',
          'byokSecurity',
          'clientIntake',
          'producerLaunchpad',
          'blueprintShare',
        ],
      },
      {
        id: 'series-animation',
        tabLabel: 'Series Episódicas y Animación 3D',
        badge: 'IP Multiepisodio · Arte y Elenco Bloqueados',
        headline: 'Dirige una Biblia de Showrunner Completa desde el Piloto hasta el Final de Temporada',
        description:
          'Construye arcos de temporada multiepisodio, congela dirección de arte fotorrealista o animación 3D estilizada en cada entrega, dirige beats y fotogramas clave y renderiza clips de cine de alta calidad.',
        featureIcons: [
          'newSeries',
          'seriesReview',
          'seriesDirector',
          'directEpisode',
          'startEpisode',
          'productionAgent',
          'stillsWorkbench',
          'clipsWorkbench',
        ],
      },
      {
        id: 'creator-podcast',
        tabLabel: 'Canales de YouTube y Podcasts Narrativos',
        badge: 'Canales de Alta Retención · Shows Multivoz',
        headline: 'Publica Episodios Semanales con Voces de Estudio, Música Original y Mezcla Fina',
        description:
          'Evalúa ganchos de retención antes de producir, dirige química entre múltiples anfitriones y banda sonora a medida, ajusta tiempos en Production Mixer y publica paquetes 16:9 + 9:16 con OAuth en 1 clic.',
        featureIcons: [
          'sceneWorkflow',
          'seriesResonance',
          'musicScore',
          'scriptSupervisor',
          'mixer',
          'streamsInventory',
          'shipPackage',
        ],
      },
      {
        id: 'filmmaker-pitch',
        tabLabel: 'Pre-Vis de Cineastas y Tráilers de Pitch',
        badge: 'Carpetas de Luz Verde · Cine Proof-of-Concept',
        headline: 'Pon a Prueba tu Guion y Entra a Reuniones de Pitch con un Tráiler Terminado',
        description:
          'Co-escribe con FlowDirector, mide ritmo estructural con Audience Resonance en Blueprint y Guion, comparte storyboards ilustrados, formatea guiones estándar y monta tráilers cinematográficos.',
        featureIcons: [
          'blueprintDirector',
          'blueprintResonance',
          'blueprintShare',
          'goToProduction',
          'productionScript',
          'scriptResonance',
          'promoTrailers',
        ],
      },
    ],
  },
  directoryDrawer: {
    badge: 'Automatización y 39 Capacidades · Corte Cine 4Ks WebM Narrados en 14 Idiomas',
    title: 'Automatiza Producción y Control de Calidad en 20+ Proyectos Simultáneos',
    subtitle:
      'Cada herramienta incluye ahora un película de cine WebM limpio con narración completa de estudio en 70+ idiomas de filme (interfaz en 14 idiomas). Descubre los Portales Marca Blanca, el Estudio de Selfies, FlowDirector en 1 clic y los agentes autónomos.',
    expandCta: 'Explorar 39 Capacidades Narradas',
    collapseCta: 'Ocultar Directorio de Capacidades',
    automationEyebrow: 'Diseñado para Creadores de Alto Volumen y Proveedores con 20 Proyectos',
    automationTitle: 'Automatización Integral: Los Agentes Producen. FlowDirector Audita y Repara en 1 Clic.',
    automationSubtitle:
      'Deja de vigilar prompts plano por plano. Los agentes de Audio, Stills, Clips y Producción construyen escenas en segundo plano mientras FlowDirector evalúa cada MP4 en Audience Resonance y Cumplimiento del Director, recreando clips en un clic.',
    spotlightFlowDirectorLabel: 'FlowDirector QA de Video',
    spotlightFlowDirectorMeta: 'Audiencia AR + Director · Recrea Clips en 1 Clic',
    spotlightAgentsLabel: 'Agentes Autónomos de Producción',
    spotlightAgentsMeta: '300+ Prompts Automatizados · Escala a 20 Proyectos Activos',
    spotlightNarrated5kLabel: '39 Capacidades · Corte Cine 4Ks Narrados',
    spotlightNarrated5kMeta: 'Videos Corte Cine 4K WebM 16:9 + Narración de Estudio en los 14 Idiomas',
  },
  academyStrip: {
    badge: 'Curva de Aprendizaje Cero · SceneFlow Studio Academy',
    title: 'Domina Cada Flujo con un Asistente de Chat Inteligente, Mapas Visuales y Guías Interactivas.',
    subtitle:
      'Pregunta al Asistente de Chat Inteligente cualquier duda sobre la plataforma o la producción—desde pasos prácticos hasta estrategia de producción—además de buscar en 13 guías, explorar Mapas Visuales de Pantalla con tours en 14 idiomas, completar 6 tutoriales interactivos, lanzar Playbooks para Creadores y VSP Marca Blanca y calcular presupuestos en la Calculadora Unificada de Créditos y Tours 360°.',
    pills: [
      'Asistente de Chat Inteligente para cualquier consulta de plataforma o producción',
      '6 Tutoriales Interactivos y Mapas Visuales',
      'Playbooks Creador/VSP y Calculadora de Créditos',
    ],
    watchAcademyCta: 'Ver Tour de Academy (30s)',
    startExplorerCta: 'Comenzar con Explorer — $9',
  },
  mobileCompanion: MOBILE_COMPANION_COPY_ES,
} satisfies StudioLandingCopy
