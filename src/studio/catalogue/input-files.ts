/**
 * Entrées par fichiers du monteur Studio — jamais d'URL.
 *
 * Un champ de fiche qui désigne un média (image, vidéo, audio) n'est JAMAIS
 * saisi comme une adresse : l'utilisateur choisit un fichier local, qui est
 * téléversé dans son espace privé et remplacé par une référence
 * `storage://<espace>/studio-inputs/<fichier>`. Le serveur remplace ensuite
 * cette référence par un lien signé de courte durée au moment de l'envoi au
 * fournisseur (`supabase/functions/studio-runtime/handler.ts`, `inputParams`).
 *
 * Ce module ne dépend ni de React ni du stockage : il ne fait que classer les
 * champs et vérifier, avant toute génération, qu'un fichier réel a bien été
 * fourni. Les tests peuvent donc l'utiliser directement.
 */
import type { CatalogueModel, CatalogueParam } from './types';

export type InputFileKind = 'image' | 'video' | 'audio';

const TEXT_WORDS = /(prompt|texte|text|caption|title|titre|description|voice|voix|style|tags|lien|lien_public|account|board|link)/;

/**
 * Certaines fiches déclarent explicitement un « lien public » attendu par le
 * fournisseur (publication sur un réseau, archive d'entraînement). Le Studio
 * ne demande JAMAIS d'URL : ces champs ne sont pas saisissables ici, et le
 * modèle est annoncé comme bloqué avec son motif exact, plutôt que de faire
 * croire qu'un fichier importé serait accepté.
 */
export function declaredPublicLink(param: CatalogueParam): boolean {
  const text = `${param.label} ${param.description ?? ''}`;
  if (/\bpublic\s+URLs?\b/i.test(text)) return true;
  return param.key === 'zip' && /\bURLs?\b/i.test(text);
}

/** Champs fichier d'une fiche, dans l'ordre déclaré. */
export function inputFileKind(param: CatalogueParam): InputFileKind | null {
  const haystack = `${param.key} ${param.label} ${param.description ?? ''}`.toLocaleLowerCase('fr');
  if (TEXT_WORDS.test(haystack) && !/image|photo|video|vidéo|audio|fichier|file/.test(haystack)) return null;
  if (/image|photo|picture|thumbnail|vignette|frame|image_url|images_list/.test(haystack)) return 'image';
  if (/video|vidéo|clip|movie|mp4|webm|reference_video/.test(haystack)) return 'video';
  if (/audio|son|speech|music|musique|mp3|wav|ogg/.test(haystack)) return 'audio';
  return null;
}

/** Champs fichier d'une fiche, dans l'ordre déclaré. */
export function inputFileParams(model: CatalogueModel): Array<{ param: CatalogueParam; kind: InputFileKind }> {
  const out: Array<{ param: CatalogueParam; kind: InputFileKind }> = [];
  for (const param of model.params) {
    const kind = inputFileKind(param);
    if (kind && !declaredPublicLink(param)) out.push({ param, kind });
  }
  return out;
}

/** Champs qu'une fiche attend sous forme de lien public : jamais saisis ici. */
export function publicLinkParams(model: CatalogueModel): CatalogueParam[] {
  return model.params.filter(declaredPublicLink);
}

/** Une référence privée est la seule valeur acceptée pour un champ fichier. */
export function isStorageRef(value: unknown): value is string {
  return typeof value === 'string' && /^storage:\/\/[0-9a-f-]{36}\/studio-inputs\/[^\s]+$/i.test(value);
}

/** Toutes les références d'un champ, qu'il soit simple ou multiple. */
export function storageRefs(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter(isStorageRef);
  return isStorageRef(value) ? [value] : [];
}

/**
 * Vérifie qu'un modèle qui accepte une vidéo de référence a bien reçu un
 * fichier vidéo réel (et non une URL saisie à la main ou un champ vide).
 */
export function referenceVideoStatus(model: CatalogueModel, values: Record<string, unknown>): {
  declared: boolean;
  keys: string[];
  received: string[];
  missing: string[];
} {
  const keys: string[] = [];
  const received: string[] = [];
  const missing: string[] = [];
  for (const { param, kind } of inputFileParams(model)) {
    if (kind !== 'video') continue;
    keys.push(param.key);
    const refs = storageRefs(values[param.key]);
    if (refs.length) received.push(...refs);
    else if (param.required) missing.push(param.key);
  }
  return { declared: keys.length > 0, keys, received, missing };
}

/**
 * Champs médias obligatoires encore vides : la configuration ne peut pas
 * partir tant qu'ils ne contiennent pas un fichier réel.
 */
export function missingRequiredFiles(model: CatalogueModel, values: Record<string, unknown>): string[] {
  return inputFileParams(model)
    .filter(({ param }) => param.required && storageRefs(values[param.key]).length === 0)
    .map(({ param }) => param.key);
}
