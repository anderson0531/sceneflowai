import type { LongformChapterAnatomyLocaleCopy } from '../longformChapterAnatomyTypes'

export const CHAPTER_ANATOMY_FR: LongformChapterAnatomyLocaleCopy = {
  eyebrow: 'Plan interactif long format · Long-métrage 1 h+ OU Série multi-épisodes',
  heading: 'Découvrez comment fonctionne vraiment un récit de vie et une reconstitution historique de plus d’une heure',
  subtitle:
    'Une courte bande-annonce ne fait qu’effleurer la profondeur d’une œuvre. Explorez une production complète de 68 minutes en 6 chapitres — livrable en long-métrage 4K continu ou en série captivante de 6 épisodes — pour voir comment SceneFlow recrée les chapitres jamais filmés avec les visages, lieux, cultures et repères historiques exacts de chaque époque.',
  modeLabel: 'Format de livraison :',
  modeFeatureLabel: 'Long-métrage 1 h+',
  modeFeatureMeta: '68 min en continu · 6 chapitres · 360+ plans 4K mis en scène',
  modeSeriesLabel: 'Série multi-épisodes',
  modeSeriesMeta: '6 épisodes à savourer (10–12 min chacun) · Coffre de continuité partagé',
  totalRuntimeBadge: '68 min de durée totale',
  totalFramesBadge: '360+ plans 4K mis en scène',
  inputBoxHeading: 'Ce que vous fournissez',
  recreatedBoxHeading: 'Ce que SceneFlow recrée pour les spectateurs',
  labelPeople: 'Personnages verrouillés par âge',
  labelLocation: 'Lieux & décors d’époque',
  labelCulture: 'Culture & contexte historique',
  labelAudioProps: 'Souvenirs, voix & musique',
  livingVaultNote:
    'Coffre de continuité vivant : lancez l’épisode 7 ou de nouveaux chapitres familiaux l’an prochain grâce à votre code de bibliothèque de continuité — visages, voix et objets de famille restent verrouillés à vie.',
  sampleChapterReadyBadge: 'Chapitre de reconstitution vedette',
  sampleChapterNote:
    'Extrait complet de 3 à 5 min — conçu pour démontrer une continuité durable des personnages, décors et repères culturels sur plusieurs scènes, bien au-delà des clips IA de 5 secondes.',
  watchChapterCta: 'Voir l’aperçu du chapitre',
  chapters: [
    {
      id: 'ch1_roots',
      chapterNumber: 1,
      featureLabel: 'Chapitre 1',
      seriesLabel: 'Épisode 1',
      timecodeRange: '00:00 – 10:30',
      durationLabel: '10,5 min',
      eraBadge: '1958 · Racines d’enfance',
      title: 'La ruelle pavée et les soirées radio',
      posterImage: '/images/landing/longform/life-ch1-1958-childhood.jpg',
      clientInputLabel: '2 photos noir et blanc jaunies + note vocale de 3 min',
      clientInputDetail:
        'Seulement deux clichés d’enfance froissés et un bref enregistrement téléphonique évoquant les déjeuners du dimanche et la cuisine de grand-mère.',
      reenactmentPeople:
        'Elena à 14 ans et ses jeunes parents générés avec un verrouillage strict de la structure faciale à partir de portraits récents.',
      reenactmentLocation:
        'Quartier méditerranéen d’après-guerre en 1958, cour en pierre et cuisinière baignée de soleil.',
      reenactmentCulture:
        'Émissions de radio authentiques de la fin des années 1950, vie locale d’après-guerre, tenues d’époque et ambiance du marché dominical.',
      reenactmentAudioProps:
        'Voix de narration chaleureuse clonée, guitare folk italienne, bruitages de cuisine qui crépite et carnet de recettes à fermoir en laiton verrouillé.',
      narrativeSummary:
        'Ouvre le récit dans le monde sensoriel vivant de 1958 afin que les plus jeunes ne retiennent pas qu’une date, mais ressentent la rue, la musique et la chaleur familiale qui ont tout façonné.',
    },
    {
      id: 'ch2_crossing',
      chapterNumber: 2,
      featureLabel: 'Chapitre 2',
      seriesLabel: 'Épisode 2',
      timecodeRange: '10:30 – 22:30',
      durationLabel: '12,0 min',
      eraBadge: '1966 · La traversée',
      title: 'Pluie sur le quai de Naples et nouvel horizon',
      posterImage: '/images/trailers/video-memoir-poster.webp',
      featuredChapterBadge: 'Reconstitution d’époque signature',
      clientInputLabel: '1 photo de passeport + souvenir parlé de 4 min',
      clientInputDetail:
        'Aucune vidéo n’existe du départ de 1966 — juste une unique photo de passeport et le souvenir d’Elena rencontrant Mateo sur le navire.',
      reenactmentPeople:
        'Elena à 22 ans et Mateo à 24 ans verrouillés sur plus de 65 plans continus sans aucune dérive de visage ni de costume.',
      reenactmentLocation:
        'Passerelle portuaire de 1966 luisante de pluie, pont du paquebot sous les lanternes tungstène et hall des douanes à l’arrivée.',
      reenactmentCulture:
        'Codes du voyage maritime du milieu des années 1960, manteaux de laine d’époque, grandes étapes de l’immigration transatlantique et unes de presse.',
      reenactmentAudioProps:
        'Dialogues clonés à double perspective, ambiances de corne de brume et de pluie, cordes orchestrales modulées et véritable carnet en cuir de 1966.',
      narrativeSummary:
        'Porte à l’écran le tournant jamais filmé d’une vie entière — prouvant comment SceneFlow maintient l’émotion du jeu et la justesse historique sur tout un chapitre de 12 minutes.',
    },
    {
      id: 'ch3_storefront',
      chapterNumber: 3,
      featureLabel: 'Chapitre 3',
      seriesLabel: 'Épisode 3',
      timecodeRange: '22:30 – 34:00',
      durationLabel: '11,5 min',
      eraBadge: '1974 · Bâtir à partir de rien',
      title: 'Premier hiver au four en briques du coin',
      posterImage: '/images/landing/longform/life-ch3-1974-bakery.jpg',
      clientInputLabel: '3 Polaroïds anciens + adresse de la boutique',
      clientInputDetail:
        'Trois Polaroïds jaunis de l’enseigne d’origine de la boulangerie et les récits des réveils à 4 h du matin durant la récession de 1974.',
      reenactmentPeople:
        'Elena à 30 ans et Mateo à 32 ans avec coiffures d’époque, tabliers farinés et traits familiaux constants.',
      reenactmentLocation:
        'Devanture d’angle enneigée de 1974, lettrage peint à la main sur vitrine et four en briques d’occasion rougeoyant.',
      reenactmentCulture:
        'Économie des commerces de quartier des années 1970, voitures d’époque le long du trottoir, tubes de radio locale et ténacité ouvrière.',
      reenactmentAudioProps:
        'Crépitement du foyer, clochette matinale et verrouillage exact de la prononciation des rues du quartier et des noms de famille.',
      narrativeSummary:
        'Tisse le véritable contexte économique et culturel des années 1970 dans le combat entrepreneurial familial — transformant des anecdotes privées en documentaire historique durable.',
    },
    {
      id: 'ch4_rally',
      chapterNumber: 4,
      featureLabel: 'Chapitre 4',
      seriesLabel: 'Épisode 4',
      timecodeRange: '34:00 – 45:30',
      durationLabel: '11,5 min',
      eraBadge: '1978 · Crise jamais photographiée',
      title: 'La nuit où le quartier a sauvé la boulangerie',
      posterImage: '/images/landing/longform/life-ch4-1978-storm-rally.jpg',
      clientInputLabel: '0 photo · Récit familial oral uniquement',
      clientInputDetail:
        'Personne n’avait d’appareil photo lors de la tempête hivernale et de l’inondation de 1978 — pourtant c’est la nuit la plus racontée de l’histoire familiale.',
      reenactmentPeople:
        'Elena, Mateo, leurs jeunes enfants et les voisins récurrents verrouillés en continuité et mis en scène en pleine action.',
      reenactmentLocation:
        'Le même intérieur verrouillé de la boulangerie de 1974, transformé par l’averse, la lueur des lanternes et une chaîne humaine de seaux.',
      reenactmentCulture:
        'Solidarité authentique de la fin des années 1970, vêtements d’hiver d’époque et tension des bulletins régionaux.',
      reenactmentAudioProps:
        'Pistes SFX d’orage saisissantes, percussions rythmées comme un battement de cœur et sauvetage de la malle de recettes en cuir de 1966.',
      narrativeSummary:
        'Illustre la mise en scène active à continuité verrouillée de SceneFlow : même sans aucune photo d’archive, les spectateurs vivent le point culminant émotionnel avec des visages et des lieux intacts.',
    },
    {
      id: 'ch5_generations',
      chapterNumber: 5,
      featureLabel: 'Chapitre 5',
      seriesLabel: 'Épisode 5',
      timecodeRange: '45:30 – 56:30',
      durationLabel: '11,0 min',
      eraBadge: '1994–2012 · Passer le flambeau',
      title: 'Remises de diplômes, mariages et tablées du dimanche',
      posterImage: '/images/landing/longform/life-ch5-family-table.jpg',
      clientInputLabel: '15 photos d’album familial + notes vocales de proches',
      clientInputDetail:
        'Photos numérisées des grands moments des années 1990–2000 accompagnées des témoignages audio des enfants et nièces recueillis via le lien invité.',
      reenactmentPeople:
        'Progression fluide de l’âge (52 → 68 ans) et cohérence des ressemblances familiales sur trois générations.',
      reenactmentLocation:
        'Grande salle à manger familiale, pelouse de remise de diplômes universitaires et véranda d’été ensoleillée fidèles aux vraies maisons.',
      reenactmentCulture:
        'Mode de chaque décennie, intérieurs domestiques et célébrations reliant l’héritage d’immigration à la vie familiale contemporaine.',
      reenactmentAudioProps:
        'Pistes audio multi-perspectives : regardez en français, anglais, italien, japonais ou espagnol pour que chaque génération comprenne sans effort.',
      narrativeSummary:
        'Marie avec fluidité les photographies familiales chéries et des scènes de liaison mises en scène afin que trois décennies de souvenirs défilent comme du cinéma et non comme un diaporama figé.',
    },
    {
      id: 'ch6_legacy',
      chapterNumber: 6,
      featureLabel: 'Chapitre 6',
      seriesLabel: 'Épisode 6',
      timecodeRange: '56:30 – 68:00',
      durationLabel: '11,5 min',
      eraBadge: 'Aujourd’hui · Héritage vivant',
      title: 'Les retrouvailles des 80 ans et la recette transmise',
      posterImage: '/images/landing/longform/life-ch6-80th-reunion.jpg',
      clientInputLabel: '1 vidéo smartphone de salon + photos de famille récentes',
      clientInputDetail:
        'Un moment chaleureux de 5 minutes filmé dans le salon où Elena, 82 ans, transmet son cahier de recettes à sa petite-fille Maya.',
      reenactmentPeople:
        'La véritable Elena à 82 ans reliée en douceur aux rappels visuels de ses 14, 22 et 52 ans.',
      reenactmentLocation:
        'Table familiale contemporaine baignée de soleil, faisant écho au cadrage chaleureux de la cuisine de 1958 du chapitre 1.',
      reenactmentCulture:
        'Célébration intergénérationnelle d’aujourd’hui honorant les racines culturelles, la préservation de la langue et la continuité familiale.',
      reenactmentAudioProps:
        'Master 4K complet (mixage broadcast -14 LUFS), livre imprimé souvenir relié par QR code et coffre de continuité verrouillé pour les chapitres futurs.',
      narrativeSummary:
        'Clôt le long-métrage de 68 minutes (ou le final de la saison 1) sur une émotion pleine — offrant aux familles un patrimoine de qualité cinéma et une bande-annonce de 2 minutes prête à partager.',
    },
  ],
  mathHeading: 'Pourquoi les outils vidéo IA court format ne peuvent pas tenir sur plus d’une heure',
  mathSubtitle:
    'Générer un joli clip de 5 secondes est facile. Maintenir plus de 360 plans cohérents sur 6 décennies, une distribution récurrente, une reconstitution historique et un mixage broadcast fait céder tous les générateurs de clips par prompt.',
  mathShortformLabel: 'Apps de clips IA court format',
  mathSceneFlowLabel: 'Studio long format SceneFlow',
  mathStats: [
    {
      metric: '360+ plans',
      label: 'Par production d’une heure',
      shortformReality: 'Plus de 1 500 relances manuelles de prompts ; visages, vêtements et pièces se déforment toutes les 5 secondes.',
      sceneFlowReality: 'Le coffre de continuité verrouille visages, vieillissement, lieux et objets d’un chapitre ou épisode à l’autre.',
    },
    {
      metric: '80–120 h → 2–4 h',
      label: 'Économie de production',
      shortformReality: 'Des semaines de montage manuel fragile, de mixage DAW externe et une consommation GPU insoutenable.',
      sceneFlowReality: 'Plan directeur → Résonance audience → Agents parallèles → Mixeur broadcast dans un seul pipeline unifié.',
    },
    {
      metric: 'Long-métrage OU Série',
      label: 'Arc narratif sur plusieurs décennies',
      shortformReality: 'Aucune architecture dramatique, aucun contexte historique ou culturel, rythme plat après 30 secondes.',
      sceneFlowReality: 'Scénarios multi-actes à plus de 90 % de résonance avec contexte d’époque et régional — livrés en 1 film ou 6+ épisodes.',
    },
  ],
}
