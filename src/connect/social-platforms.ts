/**
 * SORAHNEX Connect — inventaire des plateformes sociales Zernio.
 *
 * Source : documentation officielle Zernio (docs.zernio.com/platforms,
 * catégorie « Social » : 12 plateformes) + catalogue d'opérations v2
 * interrogé en direct le 29 décembre 2026 (`GET /v2/operations`, réponses
 * 200 pour `/v2/profiles`, `/v2/operations`, `/v2/accounts`).
 *
 * Règles d'honnêteté appliquées ici :
 * - une plateforme indisponible chez Zernio (Reddit bloqué par Reddit,
 *   Snapchat en bêta fermée) est marquée `connectable: false` et ne doit
 *   jamais apparaître comme connectable dans l'interface ;
 * - les capacités (statistiques, commentaires, messages privés) reflètent
 *   ce que la plateforme expose via Zernio ; les limites propres à chaque
 *   réseau (média obligatoire, crédits prépayés X…) sont explicites.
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

export interface SocialPlatformDef {
  slug: string;
  nom: string;
  categorie: SocialPlatformCategory;
  /** Couleur d'avatar (décoratif, cohérent avec le catalogue Connect). */
  couleur: string;
  accroche: string;
  /** Publication ordinaire, canal de discussion, ou indisponible. */
  publication: 'complete' | 'canal' | 'indisponible';
  connectable: boolean;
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
    slug: 'facebook', nom: 'Facebook Pages', categorie: 'reseaux', couleur: '#1877F2',
    accroche: 'Pages Facebook : publications texte, images, vidéos et liens, statistiques et commentaires.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: true,
    selection: 'Vous choisirez vos Pages dans l’écran Zernio, après connexion.',
  },
  {
    slug: 'instagram', nom: 'Instagram', categorie: 'visuel', couleur: '#E1306C',
    accroche: 'Publications, Reels et Stories visuels, statistiques et commentaires/DM selon le type de compte.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: true,
    selection: 'Compte Business ou Créateur requis (connexion via Meta).',
  },
  {
    slug: 'tiktok', nom: 'TikTok', categorie: 'video', couleur: '#161823',
    accroche: 'Vidéos courtes programmables, statistiques de vues et interactions.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    restriction: 'Les statistiques détaillées exigent un compte TikTok Business connecté via Zernio.',
  },
  {
    slug: 'linkedin', nom: 'LinkedIn', categorie: 'professionnel', couleur: '#0A66C2',
    accroche: 'Profils et pages entreprises : publications professionnelles programmables.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: false, messagesPrives: false,
    selection: 'Vous choisirez vos organisations LinkedIn dans l’écran Zernio.',
  },
  {
    slug: 'youtube', nom: 'YouTube', categorie: 'video', couleur: '#FF0000',
    accroche: 'Vidéos et Shorts avec titre, visibilité configurable, statistiques de chaîne.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
  },
  {
    slug: 'twitter', nom: 'X (Twitter)', categorie: 'reseaux', couleur: '#000000',
    accroche: 'Posts, fils et sondes, statistiques d’engagement en temps réel.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    restriction: 'Exige des crédits X prépayés côté plateforme Zernio : sans solde, Zernio refuse la publication (erreur 402).',
  },
  {
    slug: 'pinterest', nom: 'Pinterest', categorie: 'visuel', couleur: '#E60023',
    accroche: 'Épingles visuelles programmables, statistiques d’impressions et de sauvegardes.',
    publication: 'complete', connectable: true, mediaRequis: true, programmation: true, statistiques: true,
    commentaires: false, messagesPrives: false,
    selection: 'Vous choisirez vos tableaux (boards) dans l’écran Zernio.',
  },
  {
    slug: 'threads', nom: 'Threads', categorie: 'reseaux', couleur: '#101010',
    accroche: 'Posts texte et visuels liés à Instagram, avec statistiques d’engagement.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
  },
  {
    slug: 'bluesky', nom: 'Bluesky', categorie: 'reseaux', couleur: '#0285FF',
    accroche: 'Posts texte et visuels sur le réseau décentralisé, statistiques simples.',
    publication: 'complete', connectable: true, programmation: true, statistiques: true,
    commentaires: true, messagesPrives: false,
    restriction: 'Connexion par identifiants Bluesky (mot de passe d’application) plutôt que par OAuth classique — flux guidé par Zernio.',
  },
  {
    slug: 'googlebusiness', nom: 'Google Business Profile', categorie: 'professionnel', couleur: '#4285F4',
    accroche: 'Publications de fiches d’établissement Google (horaires, nouveautés, offres).',
    publication: 'complete', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: false,
    restriction: 'Une fiche par établissement connecté ; formats limités aux posts Google.',
  },
  {
    slug: 'snapchat', nom: 'Snapchat', categorie: 'video', couleur: '#FFFC00',
    accroche: 'En bêta fermée chez Zernio : connexion pas encore ouverte.',
    publication: 'indisponible', connectable: false, programmation: false, statistiques: false,
    commentaires: false, messagesPrives: false,
    restriction: 'Bêta fermée chez Zernio au 29 décembre 2026 : nous l’afficherons comme connectable uniquement lorsqu’elle ouvrira.',
  },
  {
    slug: 'reddit', nom: 'Reddit', categorie: 'reseaux', couleur: '#FF4500',
    accroche: 'Indisponible chez Zernio pour le moment.',
    publication: 'indisponible', connectable: false, programmation: false, statistiques: false,
    commentaires: false, messagesPrives: false,
    restriction: 'Reddit bloque les applications tierces : Zernio ne peut ni publier ni lire les comptes pour le moment.',
  },
  {
    slug: 'whatsapp', nom: 'WhatsApp Business', categorie: 'messagerie', couleur: '#25D366',
    accroche: 'Messagerie professionnelle WhatsApp : conversations avec vos clients, répondues depuis la boîte de réception SORAHNEX.',
    publication: 'canal', connectable: true, programmation: false, statistiques: false,
    commentaires: false, messagesPrives: true,
    restriction: 'Canal de messagerie professionnelle (numéro WhatsApp Business requis) : frais par conversation côté Zernio. Sert aux échanges avec vos clients, pas aux publications.',
  },
  {
    slug: 'telegram', nom: 'Telegram', categorie: 'messagerie', couleur: '#229ED9',
    accroche: 'Canal Telegram : messages publiés dans vos canaux et groupes connectés.',
    publication: 'canal', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: true,
    restriction: 'Canal de discussion plutôt que réseau social : les publications partent dans le canal choisi. Connexion guidée par Zernio (flux par identifiants du canal, pas d’OAuth classique).',
  },
  {
    slug: 'discord', nom: 'Discord', categorie: 'messagerie', couleur: '#5865F2',
    accroche: 'Serveur Discord : messages publiés dans les salons connectés.',
    publication: 'canal', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: true,
    restriction: 'Canal de discussion : définissez les salons autorisés lors de la connexion.',
  },
  {
    slug: 'slack', nom: 'Slack', categorie: 'messagerie', couleur: '#611f69',
    accroche: 'Workspace Slack : messages publiés dans les canaux connectés.',
    publication: 'canal', connectable: true, programmation: true, statistiques: false,
    commentaires: false, messagesPrives: true,
    restriction: 'Canal de discussion d’équipe : les messages partent dans les canaux choisis.',
  },
];

export function plateformeParSlug(slug: string): SocialPlatformDef | undefined {
  return SOCIAL_PLATFORMS.find((p) => p.slug === slug);
}

export function plateformesConnectables(): SocialPlatformDef[] {
  return SOCIAL_PLATFORMS.filter((p) => p.connectable);
}
