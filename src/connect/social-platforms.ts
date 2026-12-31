/**
 * SORAHNEX Connect — inventaire précis des plateformes Zernio.
 *
 * Sources officielles vérifiées le 29 décembre 2026 :
 * - guide « Connecting accounts » (docs.zernio.com/guides/connecting-accounts :
 *   tableau des valeurs `platform` — recoupées par la doc métriques qui
 *   énumère les 16 slugs de publication) ;
 * - page /platforms (catégories Social + Messaging) ;
 * - références API v2 : create-post (customContent, platformOptions,
 *   validations), create-comment-reply, create-comment-private-reply,
 *   get-post-metrics, create-post-retry.
 *
 * Familles (Phase 4) :
 * - `reseau-social` : profil social (publication, statistiques, interactions) ;
 * - `plateforme-publication` : destination de contenu sans fil social
 *   classique (vidéo YouTube, fiche Google) ;
 * - `messagerie` : canaux de discussion (publication = messages dans un
 *   canal/salon, pas un post social).
 *
 * Règles d'honnêteté :
 * - une plateforme indisponible chez Zernio (Reddit bloqué par Reddit,
 *   Snapchat en bêta fermée) est `connectable: false`, sans opérations
 *   présentées comme disponibles, et le serveur refuse aussi la connexion ;
 * - `operations` ne liste que ce que la documentation officielle atteste
 *   pour cette plateforme (pas de promesse générique).
 *
 * Les `slug` sont les identifiants officiels Zernio v2 (X = `twitter`).
 * La parité avec la liste serveur (`supabase/functions/sorahnex-connect/
 * logic.ts`) est verrouillée par `tests/zernio-inventory.test.ts`.
 */

export type SocialPlatformCategory = 'reseaux' | 'video' | 'visuel' | 'professionnel' | 'messagerie';

export const SOCIAL_CATEGORY_LIBELLES: Record<SocialPlatformCategory, string> = {
  reseaux: 'Réseaux sociaux',
  video: 'Vidéo',
  visuel: 'Images & visuel',
  professionnel: 'Professionnel & local',
  messagerie: 'Canaux de discussion',
};

export type SocialPlatformFamille = 'reseau-social' | 'plateforme-publication' | 'messagerie';

export const SOCIAL_FAMILLE_LIBELLES: Record<SocialPlatformFamille, string> = {
  'reseau-social': 'Réseau social',
  'plateforme-publication': 'Plateforme de publication',
  messagerie: 'Canal de messagerie',
};

export interface SocialPlatformDef {
  slug: string;
  nom: string;
  categorie: SocialPlatformCategory;
  famille: SocialPlatformFamille;
  /** Couleur d'avatar (décoratif, cohérent avec le catalogue Connect). */
  couleur: string;
  accroche: string;
  /** Publication ordinaire, canal de discussion, ou indisponible. */
  publication: 'complete' | 'canal' | 'indisponible';
  connectable: boolean;
  /** Opérations réellement prises en charge via Zernio (doc officielle). */
  operations: string[];
  mediaRequis?: boolean;
  programmation: boolean;
  statistiques: boolean;
  commentaires: boolean;
  messagesPrives: boolean;
  /** Étape de sélection supplémentaire chez Zernio, le cas échéant. */
  selection?: string;
  restriction?: string;
}

export const SOCIAL_PLATFORMS: SocialPlatformDef[] = [
  {
    slug: 'facebook', nom: 'Facebook Pages', categorie: 'reseaux', famille: 'reseau-social', couleur: '#1877F2',
    accroche: 'Pages Facebook : publications texte, images, vidéos et liens, statistiques et commentaires.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: true,
    operations: ['Publication texte, image, vidéo et liens', 'Programmation', 'Statistiques du post et du compte', 'Commentaires : lecture et réponses', 'Messages Messenger via la boîte de réception'],
    selection: 'Vous choisirez vos Pages dans l’écran de connexion officiel de Facebook, après connexion.',
  },
  {
    slug: 'instagram', nom: 'Instagram', categorie: 'visuel', famille: 'reseau-social', couleur: '#E1306C',
    accroche: 'Publications, Reels et Stories visuels, statistiques et commentaires/DM selon le type de compte.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: true,
    operations: ['Publication photo et vidéo, Reels et Stories (média requis)', 'Programmation', 'Statistiques', 'Commentaires : lecture et réponses', 'DM Instagram via la boîte de réception', 'Réponse privée à un commentaire (une fois, sous 7 jours)'],
    selection: 'Compte Business ou Créateur requis (connexion via Meta).',
  },
  {
    slug: 'tiktok', nom: 'TikTok', categorie: 'video', famille: 'reseau-social', couleur: '#161823',
    accroche: 'Vidéos courtes programmables, statistiques de vues et interactions.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    operations: ['Publication vidéo (média requis)', 'Programmation', 'Statistiques via compte Business connecté', 'Commentaires : lecture et réponses'],
    restriction: 'Les statistiques détaillées exigent un compte TikTok Business connecté.',
  },
  {
    slug: 'linkedin', nom: 'LinkedIn', categorie: 'professionnel', famille: 'reseau-social', couleur: '#0A66C2',
    accroche: 'Profils et pages entreprises : publications professionnelles programmables.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    operations: ['Publication texte, image et vidéo', 'Programmation', 'Statistiques', 'Commentaires : lecture et réponses (mention de l’auteur possible)', 'Choix des organisations à la connexion'],
    selection: 'Vous choisirez vos organisations LinkedIn dans l’écran de connexion officiel de LinkedIn.',
  },
  {
    slug: 'youtube', nom: 'YouTube', categorie: 'video', famille: 'plateforme-publication', couleur: '#FF0000',
    accroche: 'Vidéos et Shorts avec titre, visibilité configurable, statistiques de chaîne.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    operations: ['Publication vidéo et Shorts (média requis)', 'Titre et visibilité (public, privé, non répertorié)', 'Programmation', 'Statistiques de la chaîne', 'Commentaires'],
  },
  {
    slug: 'twitter', nom: 'X (Twitter)', categorie: 'reseaux', famille: 'reseau-social', couleur: '#000000',
    accroche: 'Posts, fils et sondes, statistiques d’engagement en temps réel.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    operations: ['Posts, fils (threads) et sondes', 'Programmation', 'Statistiques d’engagement', 'Commentaires', 'Crédits X prépayés requis côté plateforme'],
    restriction: 'Exige des crédits X prépayés : sans solde suffisant, la publication est refusée (erreur 402).',
  },
  {
    slug: 'pinterest', nom: 'Pinterest', categorie: 'visuel', famille: 'reseau-social', couleur: '#E60023',
    accroche: 'Épingles visuelles programmables, statistiques d’impressions et de sauvegardes.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: false, messagesPrives: false,
    operations: ['Épingles image (une image par épingle, exigée par le réseau)', 'Programmation', 'Statistiques d’impressions et de sauvegardes', 'Choix du tableau à la connexion'],
    selection: 'Vous choisirez vos tableaux (boards) dans l’écran de connexion officiel de Pinterest.',
  },
  {
    slug: 'threads', nom: 'Threads', categorie: 'reseaux', famille: 'reseau-social', couleur: '#101010',
    accroche: 'Posts texte et visuels liés à Instagram, avec statistiques d’engagement.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    operations: ['Posts texte, image et vidéo', 'Programmation', 'Statistiques', 'Commentaires'],
  },
  {
    slug: 'bluesky', nom: 'Bluesky', categorie: 'reseaux', famille: 'reseau-social', couleur: '#0285FF',
    accroche: 'Posts texte et visuels sur le réseau décentralisé, statistiques simples.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    operations: ['Posts texte et visuels', 'Programmation', 'Statistiques', 'Commentaires (réponses avec pièce jointe possible)'],
    restriction: 'Connexion par identifiants Bluesky (mot de passe d’application) plutôt que par OAuth classique — flux guidé dans l’écran de connexion.',
  },
  {
    slug: 'googlebusiness', nom: 'Google Business Profile', categorie: 'professionnel', famille: 'plateforme-publication', couleur: '#4285F4',
    accroche: 'Publications de fiches d’établissement Google (horaires, nouveautés, offres).',
    publication: 'complete', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: false,
    operations: ['Posts de fiche d’établissement (formats propres à Google)', 'Programmation'],
    restriction: 'Une fiche par établissement connecté ; formats limités aux posts Google.',
  },
  {
    slug: 'snapchat', nom: 'Snapchat', categorie: 'video', famille: 'reseau-social', couleur: '#FFFC00',
    accroche: 'Connexion pas encore ouverte dans SORAHNEX.',
    publication: 'indisponible', connectable: false, programmation: false, statistiques: false,
    commentaires: false, messagesPrives: false, operations: [],
    restriction: 'Cette connexion n’est pas encore proposée dans SORAHNEX : elle n’apparaîtra comme connectable que lorsqu’elle sera réellement disponible.',
  },
  {
    slug: 'reddit', nom: 'Reddit', categorie: 'reseaux', famille: 'reseau-social', couleur: '#FF4500',
    accroche: 'Indisponible dans SORAHNEX pour le moment.',
    publication: 'indisponible', connectable: false, programmation: false, statistiques: false,
    commentaires: false, messagesPrives: false, operations: [],
    restriction: 'Reddit bloque actuellement les applications tierces : ni la publication ni la lecture des comptes ne sont proposées pour le moment.',
  },
  {
    slug: 'whatsapp', nom: 'WhatsApp Business', categorie: 'messagerie', famille: 'messagerie', couleur: '#25D366',
    accroche: 'Messagerie professionnelle WhatsApp : conversations avec vos clients, répondues depuis la boîte de réception SORAHNEX.',
    publication: 'canal', connectable: true, programmation: false, statistiques: false,
    commentaires: false, messagesPrives: true,
    operations: ['Conversations clients via la boîte de réception', 'Réponses depuis SORAHNEX (après confirmation)'],
    restriction: 'Canal de messagerie professionnelle (numéro WhatsApp Business requis) : des frais par conversation peuvent s’appliquer côté WhatsApp Business. Sert aux échanges avec vos clients, pas aux publications.',
  },
  {
    slug: 'telegram', nom: 'Telegram', categorie: 'messagerie', famille: 'messagerie', couleur: '#229ED9',
    accroche: 'Canal Telegram : messages publiés dans vos canaux et groupes connectés.',
    publication: 'canal', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: true,
    operations: ['Messages publiés dans vos canaux et groupes connectés', 'Programmation'],
    restriction: 'Canal de discussion plutôt que réseau social : les publications partent dans le canal choisi. Connexion guidée dans l’écran de connexion (flux par identifiants du canal, pas d’OAuth classique).',
  },
  {
    slug: 'discord', nom: 'Discord', categorie: 'messagerie', famille: 'messagerie', couleur: '#5865F2',
    accroche: 'Serveur Discord : messages publiés dans les salons connectés.',
    publication: 'canal', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: true,
    operations: ['Messages publiés dans les salons de vos serveurs', 'Programmation'],
    restriction: 'Canal de discussion : définissez les salons autorisés lors de la connexion.',
  },
  {
    slug: 'slack', nom: 'Slack', categorie: 'messagerie', famille: 'messagerie', couleur: '#611f69',
    accroche: 'Workspace Slack : messages publiés dans les canaux connectés.',
    publication: 'canal', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: true,
    operations: ['Messages publiés dans les canaux de votre workspace', 'Programmation'],
    restriction: 'Canal de discussion d’équipe : les messages partent dans les canaux choisis.',
  },
];

export function plateformeParSlug(slug: string): SocialPlatformDef | undefined {
  return SOCIAL_PLATFORMS.find((p) => p.slug === slug);
}

export function plateformesConnectables(): SocialPlatformDef[] {
  return SOCIAL_PLATFORMS.filter((p) => p.connectable);
}
