/**
 * Affichage du catalogue Studio (dérogation écrite du 2026-12-01 : affichage
 * autorisé, dépense non autorisée).
 *
 * Un prix absent n'est jamais remplacé par 0 : on écrit « Prix non publié ».
 * Une entrée non connectée reste visible avec la mention « Bientôt ».
 */

export interface ModeleCatalogue {
  id: string;
  nom: string;
  categorie: string;
  prix_usd: number | string | null;
  devise: string | null;
  prix_lu_le: string | null;
  bientot: boolean;
}

export const PRIX_NON_PUBLIE = 'Prix non publié';
export const MENTION_BIENTOT = 'Bientôt';

const NOMBRE_FR = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4 });

/** Un prix est publié seulement s'il est un nombre fini, non nul. */
export function prixPublie(modele: Pick<ModeleCatalogue, 'prix_usd'>): number | null {
  if (modele.prix_usd === null || modele.prix_usd === undefined || modele.prix_usd === '') return null;
  const valeur = typeof modele.prix_usd === 'number' ? modele.prix_usd : Number(modele.prix_usd);
  if (!Number.isFinite(valeur) || valeur <= 0) return null;
  return valeur;
}

/** « 0,40 $ » si publié, sinon « Prix non publié » (jamais « 0 $ »). */
export function libellePrix(modele: Pick<ModeleCatalogue, 'prix_usd' | 'devise'>): string {
  const valeur = prixPublie(modele);
  if (valeur === null) return PRIX_NON_PUBLIE;
  const symbole = (modele.devise ?? 'USD').toUpperCase() === 'USD' ? '$' : '';
  return `${NOMBRE_FR.format(valeur)} ${symbole}`.trim();
}

/** « Bientôt » tant que l'entrée n'est pas connectée. */
export function libelleDisponibilite(modele: Pick<ModeleCatalogue, 'bientot'>): string {
  return modele.bientot ? MENTION_BIENTOT : 'Disponible';
}

/** Filtre local de recherche : nom, identifiant ou catégorie. */
export function filtrerModeles(modeles: ModeleCatalogue[], recherche: string): ModeleCatalogue[] {
  const q = recherche.trim().toLowerCase();
  if (!q) return modeles;
  return modeles.filter((m) => `${m.nom} ${m.id} ${m.categorie}`.toLowerCase().includes(q));
}
