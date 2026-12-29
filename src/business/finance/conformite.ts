/**
 * Échéances et conformité — obligations DÉCLARÉES par l'entreprise.
 *
 * ## Ce que ce module ne fait JAMAIS
 * Il n'invente aucune obligation légale, aucune date limite, aucune règle
 * fiscale. Il n'embarque aucun catalogue de pays : une échéance n'existe ici
 * que parce que l'utilisateur l'a saisie, avec sa source (où il l'a lue) et
 * sa date de vérification. Une obligation sans source est affichée comme
 * « à vérifier » — jamais présentée comme un fait.
 *
 * ## Ce qu'il fait
 * À partir de ces déclarations configurables (cadence, jour du mois, pays,
 * organisme), il calcule les occurrences à venir et passées, leurs statuts
 * (effectué / en retard / à traiter / à venir) et l'agenda trié. Tout est
 * pur et déterministe : mêmes entrées, même agenda.
 */

export type Cadence = 'ponctuelle' | 'mensuelle' | 'trimestrielle' | 'annuelle';

export const CADENCE_LABELS: Record<Cadence, string> = {
  ponctuelle: 'Ponctuelle (date unique)',
  mensuelle: 'Chaque mois',
  trimestrielle: 'Tous les 3 mois',
  annuelle: 'Chaque année',
};

export interface ObligationReglementaire {
  id: string;
  libelle: string;
  organisme: string;
  pays: string;
  cadence: Cadence;
  /** Jour du mois (1-31, borné au nombre de jours du mois) pour les cadences récurrentes. */
  jourDuMois: number | null;
  /** Mois d'ancrage du cycle trimestriel (1-12). */
  moisDepart: number | null;
  /** Mois de l'échéance annuelle (1-12). */
  moisAnnuel: number | null;
  /** Date unique pour une obligation ponctuelle (ISO aaaa-mm-jj). */
  dateUnique: string;
  /** Où l'information a été lue (portail officiel, courrier, comptable…). Vide = non sourcée. */
  source: string;
  /** Date à laquelle l'échéance a été vérifiée par l'utilisateur. Vide = jamais vérifiée. */
  verifieLe: string;
  /** Une obligation suspendue ne génère plus d'occurrences à venir. */
  suspendue: boolean;
  notes: string;
  updatedAt: string;
}

export type StatutAction = 'effectue' | 'en_cours' | 'annule';

export interface ActionConformite {
  id: string;
  obligationId: string;
  /** Date d'échéance visée (ISO) — rattache l'action à une occurrence précise. */
  datePrevue: string;
  statut: StatutAction;
  /** Date réelle de réalisation (déclaration déposée, paiement fait…). */
  dateRealisation: string;
  /** Référence : n° de déclaration, quittance, accusé… */
  reference: string;
  notes: string;
  piecesJointes: string[];
  updatedAt: string;
}

/** Une occurrence signale une alerte à partir de ce nombre de jours. */
export const SEUIL_ALERTE_JOURS = 30;

export type StatutOccurrence = 'effectue' | 'en_retard' | 'a_traiter' | 'a_venir';

export const STATUT_OCCURRENCE_LABELS: Record<StatutOccurrence, string> = {
  effectue: 'Effectué',
  en_retard: 'En retard',
  a_traiter: 'À traiter',
  a_venir: 'À venir',
};

export interface Occurrence {
  obligation: ObligationReglementaire;
  datePrevue: string;
  statut: StatutOccurrence;
}

const MOIS_FR = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function pad2(n: number): string { return String(n).padStart(2, '0'); }

export function joursDansMois(annee: number, mois: number): number {
  // mois 1-12 ; le jour 0 du mois suivant = dernier jour du mois visé.
  return new Date(Date.UTC(annee, mois, 0)).getUTCDate();
}

/** Date ISO bornée : un jour 31 devient le dernier jour du mois (ex. 28 février). */
export function dateOccurrenceIso(annee: number, mois: number, jour: number): string {
  const j = Math.min(Math.max(1, Math.trunc(jour) || 1), joursDansMois(annee, mois));
  return `${annee}-${pad2(mois)}-${pad2(j)}`;
}

export function ajouterJours(dateIso: string, jours: number): string {
  const base = Date.parse(`${dateIso}T00:00:00Z`);
  if (Number.isNaN(base)) return dateIso;
  return new Date(base + jours * 86_400_000).toISOString().slice(0, 10);
}

/** Jours entre deux dates ISO (signé : positif si `fin` est après `debut`). */
export function ecartJours(debut: string, fin: string): number | null {
  const a = Date.parse(`${debut}T00:00:00Z`);
  const b = Date.parse(`${fin}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / 86_400_000);
}

function moisDansCycleTrimestriel(mois: number, moisDepart: number): boolean {
  return (((mois - moisDepart) % 3) + 3) % 3 === 0;
}

/**
 * Toutes les occurrences d'une obligation entre deux bornes incluses.
 * Une obligation suspendue ne produit rien (l'historique passé reste lu via
 * les actions, jamais réécrit).
 */
export function occurrencesEntre(
  obligation: ObligationReglementaire,
  debut: string,
  fin: string,
): string[] {
  if (debut > fin || obligation.suspendue) return [];
  if (obligation.cadence === 'ponctuelle') {
    const d = obligation.dateUnique;
    return d && d >= debut && d <= fin ? [d] : [];
  }
  const jour = obligation.jourDuMois ?? 1;
  const sorties: string[] = [];
  let [annee, mois] = [Number(debut.slice(0, 4)), Number(debut.slice(5, 7))];
  const [anneeFin, moisFin] = [Number(fin.slice(0, 4)), Number(fin.slice(5, 7))];
  while (annee < anneeFin || (annee === anneeFin && mois <= moisFin)) {
    const concerne = obligation.cadence === 'mensuelle'
      || (obligation.cadence === 'annuelle' && mois === (obligation.moisAnnuel ?? 1))
      || (obligation.cadence === 'trimestrielle' && moisDansCycleTrimestriel(mois, obligation.moisDepart ?? 1));
    if (concerne) {
      const candidate = dateOccurrenceIso(annee, mois, jour);
      if (candidate >= debut && candidate <= fin) sorties.push(candidate);
    }
    mois += 1;
    if (mois > 12) { mois = 1; annee += 1; }
  }
  return sorties;
}

/** Prochaine occurrence à partir de `depuis` (incluse), ou `null` si aucune. */
export function prochaineOccurrence(obligation: ObligationReglementaire, depuis: string): string | null {
  if (obligation.cadence === 'ponctuelle') {
    const d = obligation.dateUnique;
    return d && d >= depuis ? d : null;
  }
  const liste = occurrencesEntre(obligation, depuis, ajouterJours(depuis, 400));
  return liste[0] ?? null;
}

/** Clé `obligationId|datePrevue` des occurrences effectuées. */
export function clesEffectuees(actions: readonly ActionConformite[]): Set<string> {
  const cles = new Set<string>();
  for (const action of actions) {
    if (action.statut === 'effectue' && action.obligationId && action.datePrevue) {
      cles.add(`${action.obligationId}|${action.datePrevue}`);
    }
  }
  return cles;
}

export function statutOccurrence(
  datePrevue: string,
  estEffectue: boolean,
  aujourdHui: string,
): StatutOccurrence {
  if (estEffectue) return 'effectue';
  if (datePrevue < aujourdHui) return 'en_retard';
  const dans = ecartJours(aujourdHui, datePrevue) ?? 0;
  return dans <= SEUIL_ALERTE_JOURS ? 'a_traiter' : 'a_venir';
}

/**
 * Agenda : occurrences passées (pour les retards et les effectués récents)
 * et futures sur les fenêtres données, triées par date, statut calculé.
 */
export function construireAgenda(
  obligations: readonly ObligationReglementaire[],
  actions: readonly ActionConformite[],
  aujourdHui: string,
  options: { joursPasses?: number; joursFuturs?: number } = {},
): Occurrence[] {
  const joursPasses = options.joursPasses ?? 90;
  const joursFuturs = options.joursFuturs ?? 90;
  const debut = ajouterJours(aujourdHui, -joursPasses);
  const fin = ajouterJours(aujourdHui, joursFuturs);
  const effectuees = clesEffectuees(actions);
  const occurrences: Occurrence[] = [];
  for (const obligation of obligations) {
    // Les effectués restent lisibles même si l'obligation a été suspendue.
    const dates = new Set<string>([
      ...occurrencesEntre(obligation, debut, fin),
      ...actions
        .filter((a) => a.obligationId === obligation.id && a.statut === 'effectue' && a.datePrevue >= debut && a.datePrevue <= fin)
        .map((a) => a.datePrevue),
    ]);
    for (const datePrevue of dates) {
      occurrences.push({
        obligation,
        datePrevue,
        statut: statutOccurrence(datePrevue, effectuees.has(`${obligation.id}|${datePrevue}`), aujourdHui),
      });
    }
  }
  return occurrences.sort((a, b) => (a.datePrevue < b.datePrevue ? -1 : a.datePrevue > b.datePrevue ? 1 : a.obligation.libelle.localeCompare(b.obligation.libelle)));
}

export interface ResumeConformite {
  enRetard: number;
  aTraiter: number;
  aVenir: number;
  effectues: number;
}

export function resumeConformite(agenda: readonly Occurrence[]): ResumeConformite {
  const resume: ResumeConformite = { enRetard: 0, aTraiter: 0, aVenir: 0, effectues: 0 };
  for (const o of agenda) {
    if (o.statut === 'en_retard') resume.enRetard += 1;
    else if (o.statut === 'a_traiter') resume.aTraiter += 1;
    else if (o.statut === 'a_venir') resume.aVenir += 1;
    else resume.effectues += 1;
  }
  return resume;
}

/** Libellé lisible de la cadence déclarée — relu depuis les champs saisis. */
export function decritCadence(obligation: ObligationReglementaire): string {
  const jour = obligation.jourDuMois ?? 1;
  switch (obligation.cadence) {
    case 'ponctuelle':
      return obligation.dateUnique ? `Le ${dateFrCourte(obligation.dateUnique)} (une seule fois)` : 'Date unique non renseignée';
    case 'mensuelle':
      return `Chaque mois, le ${jour}`;
    case 'trimestrielle': {
      const depart = MOIS_FR[(obligation.moisDepart ?? 1) - 1] ?? 'janvier';
      return `Tous les 3 mois (à partir de ${depart}), le ${jour}`;
    }
    case 'annuelle': {
      const mois = MOIS_FR[(obligation.moisAnnuel ?? 1) - 1] ?? 'janvier';
      return `Chaque année en ${mois}, le ${jour}`;
    }
  }
}

export function dateFrCourte(dateIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return dateIso || '—';
  const [a, m, j] = dateIso.split('-');
  return `${j}/${m}/${a}`;
}
