/**
 * Assistant vidéo Studio (Lot 3) — logique pure du parcours en 10 étapes :
 * compréhension → brief → modèles adaptés → coût réel serveur → confirmation
 * explicite → transmission. Aucun appel réseau ici : les fonctions sont
 * testables et partagées entre l'interface et ses vérifications.
 *
 * Règles non négociables portées par ces helpers :
 *   - seuls les modèles réellement activés du catalogue Studio sont
 *     proposés (jamais un modèle « coming soon » ou désactivé) ;
 *   - les paramètres éditables sont ceux que le schéma du modèle déclare
 *     réellement (mêmes règles que Studio : `supportedParams`), bornés aux
 *     choix par liste (durée, ratio, résolution…) — le reste vaut les
 *     défauts du modèle, comme dans Studio ;
 *   - la confirmation exige un devis EXACT et frais du serveur, un solde
 *     suffisant, un service actif et un modèle disponible : à défaut, elle
 *     est bloquée plutôt que devinée.
 */
import type { MuApiModel, VideoCostEstimate } from '../lib/types';
import type { CreditSummary } from '../studio/catalog';
import { defaultParams, supportedParams, type ParamValue } from '../studio/model';

/** Modèles que Studio peut réellement lancer : activés, pas « bientôt ». */
export function modelesAdaptibles(models: readonly MuApiModel[]): MuApiModel[] {
  return models
    .filter((m) => m.is_enabled && !m.is_coming_soon)
    .slice()
    .sort((a, b) => ((a.sort_order ?? 999) - (b.sort_order ?? 999))
      || a.display_name.localeCompare(b.display_name, 'fr'));
}

export interface ChoixParametre {
  cle: string;
  libelle: string;
  options: Array<string | number>;
  valeur: ParamValue;
}

/** Clés de paramètres « éditoriaux » présentées en choix par liste. */
const MOTIFS_PARAMETRES_CURATION = /duration|second|ratio|aspect|resolution|quality|taille|size/i;

/**
 * Paramètres curatés d'un modèle : entrées `select` déclarées dans son
 * schéma (et supportées par Studio) dont le nom évoque durée/ratio/
 * résolution/qualité. Valeur initiale = défaut du schéma, sinon 1re option.
 */
export function parametresCurates(model: MuApiModel): ChoixParametre[] {
  const choix: ChoixParametre[] = [];
  for (const [cle, def] of supportedParams(model)) {
    if (!MOTIFS_PARAMETRES_CURATION.test(cle)) continue;
    const options = def?.options ?? [];
    if (!options.length) continue;
    choix.push({
      cle,
      libelle: def.label ?? cle,
      options,
      valeur: def.default !== undefined ? def.default : (options[0] as string | number),
    });
  }
  return choix;
}

/**
 * Fusionne les défauts du modèle (comme Studio au premier affichage) et les
 * choix curatés de l'utilisateur. Une valeur de liste garde son type exact
 * déclaré (un nombre reste un nombre — le serveur valide chaque clé).
 */
export function fusionnerParametres(
  model: MuApiModel,
  choix: Readonly<Record<string, ParamValue>>,
): Record<string, string | number | boolean> {
  const fusion = { ...defaultParams(model) };
  for (const [cle, def] of supportedParams(model)) {
    const valeurChoisi = choix[cle];
    if (valeurChoisi === undefined) continue;
    const option = (def?.options ?? []).find((o) => String(o) === String(valeurChoisi));
    fusion[cle] = option !== undefined ? option : valeurChoisi;
  }
  return fusion;
}

/** Résumé lisible des paramètres transmis au devis (confirmation). */
export function resumeParametres(params: Readonly<Record<string, string | number | boolean>>): string {
  const entrees = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  if (!entrees.length) return 'Paramètres par défaut du modèle';
  return entrees.map(([cle, valeur]) => `${cle} : ${String(valeur)}`).join(' · ');
}

/**
 * Porte de confirmation : devis exact du serveur (frais, avec identifiant),
 * solde suffisant, service actif, modèle disponible ET case de vérification
 * cochée par l'utilisateur. Tout le reste bloque — jamais de montant deviné.
 */
export function peutConfirmerVideo(args: {
  resume: CreditSummary;
  estimate: VideoCostEstimate | null;
  confirme: boolean;
}): boolean {
  const { resume, estimate, confirme } = args;
  return Boolean(
    confirme
    && estimate
    && estimate.service_active === true
    && estimate.model_available === true
    && resume.exactQuote
    && resume.enough
    && resume.creditsCost !== null
    && resume.creditsCost > 0,
  );
}
