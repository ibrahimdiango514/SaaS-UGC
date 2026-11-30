/**
 * Bibliothèque des messages de bienvenue — STATUT : PROVISOIRE.
 *
 * ## Ce que ce fichier est
 * Un réservoir de textes courts, prêts à être relus et validés par le
 * propriétaire. **Aucun de ces textes ne doit être considéré comme définitif** :
 * ils sont marqués PROVISOIRE, et le propriétaire valide la formulation avant
 * toute intégration publique. Tant que ce fichier porte ce bandeau, les textes
 * sont considérés comme une proposition, pas comme une promesse produit.
 *
 * ## Règles tenues par les textes
 *  - aucun chiffre inventé (nombre de clients, de vidéos, de ventes, de délai) ;
 *  - aucun prix, aucun nom de fournisseur, aucune mention d'abonnement ;
 *  - aucun résultat promis (pas de « vos ventes vont doubler ») ;
 *  - adaptation au contexte réel disponible : prénom, espace ouvert, moment de
 *    la journée. Si une donnée manque, la variante sans cette donnée est
 *    utilisée — rien n'est deviné ni complété d'office.
 *
 * ## Combinaison sans répétition immédiate
 * Le choix se fait parmi les variantes compatibles avec le contexte, en
 * excluant celle qui vient d'être affichée (mémorisée par `MessageBienvenue`).
 */
export type MomentJournee = 'matin' | 'apres-midi' | 'soir';
export type EspaceContexte = 'hub' | 'studio' | 'business';

export interface ContexteBienvenue {
  /** Prénom nettoyé du profil, ou `null` si le profil n'en fournit pas. */
  prenom: string | null;
  espace: EspaceContexte;
  moment: MomentJournee;
}

export interface MessageBienvenue {
  id: string;
  /** Texte affiché. Les parties entre accolades sont remplacées par le contexte. */
  texte: string;
  /** Contextes dans lesquels ce texte reste vrai. */
  espaces: EspaceContexte[];
  /** Données de contexte exigées : si l'une manque, le texte n'est pas utilisé. */
  exige?: Array<'prenom' | 'moment'>;
  statut: 'PROVISOIRE';
}

export const BIBLIOTHEQUE_BIENVENUE: MessageBienvenue[] = [
  {
    id: 'hub-simple',
    texte: 'Bonjour{prenom}. Choisissez l’espace qui correspond à ce que vous venez faire.',
    espaces: ['hub'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'hub-moment',
    texte: 'Bonjour{prenom}. On commence par le Studio ou par Grow ?',
    espaces: ['hub'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'hub-sobre',
    texte: 'Content de vous revoir{prenom}. Vos deux espaces sont prêts.',
    espaces: ['hub'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'studio-direct',
    texte: 'Bonjour{prenom}. Choisissez un modèle, réglez-le, vérifiez : tout se passe dans un seul écran.',
    espaces: ['studio'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'studio-fichiers',
    texte: 'Bonjour{prenom}. Vos images, vidéos et sons s’importent depuis vos fichiers, jamais par un lien.',
    espaces: ['studio'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'studio-credits',
    texte: 'Bonjour{prenom}. Le nombre de crédits est confirmé avant chaque lancement.',
    espaces: ['studio'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'business-lecture',
    texte: 'Bonjour{prenom}. Votre activité se lit ici : prospects, ventes, stocks et trésorerie.',
    espaces: ['business'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'business-relances',
    texte: 'Bonjour{prenom}. Les relances à faire apparaissent en premier.',
    espaces: ['business'],
    statut: 'PROVISOIRE',
  },
  {
    id: 'business-sobre',
    texte: 'Bonjour{prenom}. Vous reprenez là où vous vous étiez arrêté.',
    espaces: ['business'],
    statut: 'PROVISOIRE',
  },
];

/** Remplace le prénom, ou retire proprement la marque s'il n'y en a pas. */
export function appliquerContexte(texte: string, contexte: ContexteBienvenue): string {
  const prenom = contexte.prenom ? ` ${contexte.prenom}` : '';
  return texte
    .replace(/\{prenom\}/g, prenom)
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Choisit un message pour ce contexte sans répéter celui qui vient d'être vu.
 * `aleatoire` est injectable pour rendre le choix vérifiable par test.
 */
export function choisirMessage(
  contexte: ContexteBienvenue,
  dernierId: string | null,
  aleatoire: () => number = Math.random,
): MessageBienvenue | null {
  const compatibles = BIBLIOTHEQUE_BIENVENUE.filter((message) => {
    if (!message.espaces.includes(contexte.espace)) return false;
    if (message.exige?.includes('prenom') && !contexte.prenom) return false;
    return true;
  });
  if (compatibles.length === 0) return null;
  // Sans répétition immédiate : on retire le dernier vu quand un autre existe.
  const viviers = compatibles.length > 1 ? compatibles.filter((message) => message.id !== dernierId) : compatibles;
  const index = Math.min(viviers.length - 1, Math.floor(Math.max(0, Math.min(0.999999, aleatoire())) * viviers.length));
  return viviers[index];
}

/** Moment de la journée à partir de l'heure locale (jamais une heure inventée). */
export function momentDeLaJournee(date: Date): MomentJournee {
  const heure = date.getHours();
  if (heure < 12) return 'matin';
  if (heure < 18) return 'apres-midi';
  return 'soir';
}
