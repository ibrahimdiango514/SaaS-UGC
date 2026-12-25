/**
 * SORAHNEX Studio — logique de l'espace de création (sans React, sans réseau).
 *
 * - La navigation permanente affiche les 14 catégories de la taxonomie, dans
 *   l'ordre décidé, même si une catégorie a peu de modèles.
 * - Chaque catégorie expose la sélection commerciale réelle (10 à 20 modèles
 *   lorsque l'inventaire le permet). Aucun modèle fictif n'est ajouté.
 * - Le statut commercial est distinct du simple présence dans l'inventaire :
 *   Disponible, En vérification, Bientôt disponible, Indisponible.
 * - Le formulaire d'un modèle n'expose que ses champs déclarés : prompt,
 *   fichiers de référence, durée, format, résolution et options réelles.
 * - Aucun prix monétaire n'est calculé ici : le coût en crédits vient du devis
 *   serveur. Le mode aperçu utilise seulement un montant d'exemple étiqueté.
 */
import taxonomyData from '../catalogue/taxonomy.json';
import { canonicalCategoryOf } from '../catalogue/categories';
import { inputFileParams, declaredPublicLink, isPublicHttpsUrl, type InputFileKind } from '../catalogue/input-files';
import {
  buildPayload, durationValueLabel, initialValues, validateDraft,
  type DraftValues, type FieldValue,
} from '../catalogue/payload';
import type {
  CatalogueDuration, CatalogueModel, CatalogueParam, ModelStatus, SelectionFile, TaxonomyEntry,
} from '../catalogue/types';

export const TAXONOMY = taxonomyData as TaxonomyEntry[];

/** Sélection commerciale : 10 à 20 modèles par catégorie lorsque l'inventaire le permet. */
export const SELECTION_MIN = 10;
export const SELECTION_MAX = 20;

export const MODEL_STATUS_LABELS: Record<ModelStatus, string> = {
  available: 'Disponible',
  verification: 'En vérification',
  soon: 'Bientôt disponible',
  unavailable: 'Indisponible',
};

export function modelStatusLabel(status: ModelStatus | undefined): string {
  return MODEL_STATUS_LABELS[status ?? 'verification'];
}

export type VideoSpaceMode = 'text-to-video' | 'image-to-video' | 'video-editing' | 'extend';

export interface StudioEntry {
  /** Identifiant stable de l'entrée dans le rail (`cat:…`). */
  id: string;
  /** Catégorie canonique (clé de `taxonomy.json`). */
  categoryId: string;
  /** Fonction vidéo quand la catégorie appartient à l'espace vidéo. */
  videoMode: VideoSpaceMode | null;
  label: string;
  description: string;
  models: CatalogueModel[];
  /** Seuil commercial minimal. */
  minimum: number;
  /** Plafond commercial. */
  maximum: number;
  /** Taille totale de l'inventaire réel de la catégorie. */
  totalInventory: number;
  /** Vrai quand la sélection est sous le seuil de 10 modèles. */
  preparing: boolean;
}

const VIDEO_CATEGORY_IDS = new Set(['video-generation', 'video-from-image', 'video-editing']);

/* ------------------------------------------------------------------ */
/* Détection des fonctions réelles d'un modèle vidéo                   */
/* ------------------------------------------------------------------ */

/** Un modèle de prolongement : identifiant ou champ `extend*` explicite. */
export function isExtendModel(model: CatalogueModel): boolean {
  if (/extend/i.test(model.id)) return true;
  return model.params.some((param) => /^extend(?:_times|_seconds|_duration|_video)?$/i.test(param.key));
}

/** Champs fichier réellement déclarés par la fiche, avec leur type. */
export function mediaInputs(model: CatalogueModel): Array<{ param: CatalogueParam; kind: InputFileKind }> {
  return inputFileParams(model);
}

/**
 * Fonctions vidéo qu'un modèle prend réellement en charge.
 * La catégorie canonique fait foi ; « Prolonger » est réservé aux fiches qui
 * déclarent une capacité de prolongement, jamais déduite d'un simple libellé.
 */
export function videoModesOf(model: CatalogueModel): VideoSpaceMode[] {
  const category = canonicalCategoryOf(model);
  if (!VIDEO_CATEGORY_IDS.has(category)) return [];
  if (isExtendModel(model)) return ['extend'];
  if (category === 'video-generation') return ['text-to-video'];
  if (category === 'video-from-image') return ['image-to-video'];
  if (category === 'video-editing') return ['video-editing'];
  return [];
}

/** Un modèle appartient à l'espace vidéo s'il appartient à une des trois catégories vidéo. */
export function isVideoModel(model: CatalogueModel): boolean {
  return VIDEO_CATEGORY_IDS.has(canonicalCategoryOf(model));
}

/* ------------------------------------------------------------------ */
/* Bibliothèque verticale de catégories                                */
/* ------------------------------------------------------------------ */

function videoModeOfCategory(categoryId: string): VideoSpaceMode | null {
  if (categoryId === 'video-generation') return 'text-to-video';
  if (categoryId === 'video-from-image') return 'image-to-video';
  if (categoryId === 'video-editing') return 'video-editing';
  return null;
}

/**
 * Construit la bibliothèque permanente : les 14 catégories de la taxonomie,
 * dans l'ordre décidé, avec la sélection commerciale réelle de chacune.
 *
 * - une catégorie n'est jamais masquée parce qu'elle a peu de modèles ;
 * - un modèle n'est marqué « Disponible » que s'il figure dans la liste
 *   opérationnelle du serveur (`operationalIds`) ; sinon son statut vient de
 *   la sélection (En vérification, Bientôt disponible, Indisponible) ;
 * - les fiches absentes du catalogue statique viennent des compléments réels
 *   de la sélection (aucun modèle inventé).
 */
export function buildLibrary(
  catalogue: CatalogueModel[],
  selection: SelectionFile | null,
  operationalIds: Set<string> = new Set(),
): StudioEntry[] {
  const fiches = new Map<string, CatalogueModel>();
  for (const model of catalogue) fiches.set(model.id, model);
  for (const model of selection?.catalogue_complements ?? []) fiches.set(model.id, model);

  const selectedByCategory = new Map<string, Array<{ id: string; order: number; status: ModelStatus }>>();
  for (const picked of selection?.models ?? []) {
    const list = selectedByCategory.get(picked.category) ?? [];
    list.push({ id: picked.id, order: picked.order, status: picked.status });
    selectedByCategory.set(picked.category, list);
  }

  return TAXONOMY.map((entry) => {
    const meta = selection?.categories.find((category) => category.key === entry.id);
    const picks = [...(selectedByCategory.get(entry.id) ?? [])].sort((a, b) => a.order - b.order);
    const models: CatalogueModel[] = [];
    for (const pick of picks) {
      const fiche = fiches.get(pick.id);
      if (!fiche) continue;
      // Extend n'est plus une catégorie de la navigation : les modèles vidéo
      // de prolongement restent dans la sélection technique et sont proposés
      // uniquement depuis un résultat vidéo compatible.
      if (entry.id === 'video-editing' && isExtendModel(fiche)) continue;
      const status: ModelStatus = operationalIds.has(pick.id) ? 'available' : pick.status;
      models.push({ ...fiche, commercialStatus: status });
    }
    return {
      id: `cat:${entry.id}`,
      categoryId: entry.id,
      videoMode: videoModeOfCategory(entry.id),
      label: entry.label,
      description: entry.description,
      models,
      minimum: SELECTION_MIN,
      maximum: SELECTION_MAX,
      totalInventory: meta?.total ?? 0,
      preparing: models.length < SELECTION_MIN,
    };
  });
}

/** Filtre les catégories et les modèles par une recherche libre (nom, usage, catégorie). */
export function filterLibrary(entries: StudioEntry[], query: string): StudioEntry[] {
  const needle = query.trim().toLocaleLowerCase('fr');
  if (!needle) return entries;
  const out: StudioEntry[] = [];
  for (const entry of entries) {
    const entryMatch = `${entry.label} ${entry.description}`.toLocaleLowerCase('fr').includes(needle);
    const models = entryMatch
      ? entry.models
      : entry.models.filter((model) => `${model.name} ${model.description} ${model.id}`.toLocaleLowerCase('fr').includes(needle));
    if (models.length) out.push(entryMatch ? entry : { ...entry, models });
  }
  return out;
}

/** Entrée contenant un identifiant de modèle donné, ou `null`. */
export function entryForModel(entries: StudioEntry[], modelId: string): StudioEntry | null {
  return entries.find((entry) => entry.models.some((model) => model.id === modelId)) ?? null;
}

export function allEntries(entries: StudioEntry[]): StudioEntry[] {
  return entries;
}

/**
 * Modèles vidéo Extend retenus dans la sélection technique, hors navigation.
 * Utilisés en aperçu ; en réel, `extension_candidates` reste l'autorité qui
 * filtre les modèles compatibles avec la vidéo source.
 */
export function buildExtendTools(
  catalogue: CatalogueModel[],
  selection: SelectionFile | null,
  operationalIds: Set<string> = new Set(),
): CatalogueModel[] {
  const fiches = new Map<string, CatalogueModel>();
  for (const model of catalogue) fiches.set(model.id, model);
  for (const model of selection?.catalogue_complements ?? []) fiches.set(model.id, model);
  const out: Array<{ order: number; model: CatalogueModel }> = [];
  for (const pick of selection?.models ?? []) {
    if (pick.category !== 'video-editing') continue;
    const fiche = fiches.get(pick.id);
    if (!fiche || !isExtendModel(fiche)) continue;
    const status: ModelStatus = operationalIds.has(pick.id) ? 'available' : pick.status;
    out.push({ order: pick.order, model: { ...fiche, commercialStatus: status } });
  }
  return out.sort((a, b) => a.order - b.order).map((item) => item.model);
}

/* ------------------------------------------------------------------ */
/* Formulaire adapté au modèle                                         */
/* ------------------------------------------------------------------ */

const LABELS: Record<string, string> = {
  prompt: 'Description',
  negative_prompt: 'À éviter',
  aspect_ratio: 'Format',
  ratio: 'Format',
  resolution: 'Résolution',
  duration: 'Durée',
  duration_seconds: 'Durée',
  quality: 'Qualité',
  generate_audio: 'Son généré',
  generate_audio_switch: 'Son généré',
  audio: 'Audio',
  seed: 'Graine aléatoire',
  camera_fixed: 'Caméra fixe',
  strength: 'Intensité de l’effet',
  cfg_scale: 'Fidélité à l’instruction',
  num_images: 'Nombre d’images',
  high_bitrate: 'Haut débit',
  draft: 'Brouillon',
  request_id: 'Identifiant de la génération source',
  extend_times: 'Nombre de prolongements',
  extend_seconds: 'Durée ajoutée',
  image_url: 'Image de départ',
  last_image: 'Image de fin',
  end_image_url: 'Image de fin',
  first_frame: 'Image de départ',
  images_list: 'Images de référence',
  image_urls: 'Images de référence',
  reference_images: 'Images de référence',
  video_url: 'Vidéo source',
  input_video: 'Vidéo source',
  videos_list: 'Vidéos de référence',
  video_files: 'Vidéo source',
  audio_url: 'Audio source',
  audio_files: 'Audio source',
  audio_ids: 'Audio de référence',
  mask_image_url: 'Masque image',
  mask_video_url: 'Masque vidéo',
  watermark_image_url: 'Filigrane',
};

/** Libellé français lisible pour une clé de paramètre déclarée par la fiche. */
export function friendlyLabel(param: Pick<CatalogueParam, 'key' | 'label'>): string {
  if (LABELS[param.key]) return LABELS[param.key];
  const words = param.key.replace(/[_-]+/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : param.label;
}

function mediaLabel(param: CatalogueParam, kind: InputFileKind): string {
  if (LABELS[param.key]) return LABELS[param.key];
  if (kind === 'image') return 'Image de référence';
  if (kind === 'video') return 'Vidéo source';
  return 'Audio source';
}

export function optionsOf(param: CatalogueParam): string[] {
  return (param.options ?? []).map(String);
}

function enumParam(model: CatalogueModel, pattern: RegExp): CatalogueParam | null {
  return model.params.find((param) => param.type === 'enum' && pattern.test(param.key)) ?? null;
}

function promptParamOf(model: CatalogueModel): CatalogueParam | null {
  return model.params.find((param) => /^(prompt|text|texte|description|script|instruction|instructions)$/i.test(param.key)
    && param.type === 'text') ?? null;
}

export interface FormPlan {
  promptParam: CatalogueParam | null;
  mediaParams: Array<{ param: CatalogueParam; kind: InputFileKind; label: string }>;
  duration: CatalogueDuration | null;
  ratioParam: CatalogueParam | null;
  resolutionParam: CatalogueParam | null;
  extraParams: CatalogueParam[];
  publicLinkParams: CatalogueParam[];
}

/** Répartit les champs déclarés du modèle en blocs utiles (aucun paramètre inventé). */
export function formPlan(model: CatalogueModel): FormPlan {
  const promptParam = promptParamOf(model);
  const mediaParams = mediaInputs(model).map(({ param, kind }) => ({ param, kind, label: mediaLabel(param, kind) }));
  const mediaKeys = new Set(mediaParams.map((entry) => entry.param.key));
  const ratioParam = enumParam(model, /aspect|ratio|format/i);
  const resolutionParam = enumParam(model, /resolution|qualite|quality/i);
  const durationKey = model.duration?.field;
  const publicLinks = model.params.filter(declaredPublicLink);
  const publicKeys = new Set(publicLinks.map((param) => param.key));
  const extraParams = model.params.filter((param) => !mediaKeys.has(param.key)
    && !publicKeys.has(param.key)
    && param.key !== promptParam?.key
    && param.key !== durationKey
    && param.key !== ratioParam?.key
    && param.key !== resolutionParam?.key);
  return { promptParam, mediaParams, duration: model.duration, ratioParam, resolutionParam, extraParams, publicLinkParams: publicLinks };
}

export interface DurationControl {
  field: string;
  label: string;
  kind: 'select' | 'range';
  options: number[];
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  capped: boolean;
  unit: 's' | 'images';
}

/**
 * Durées réellement proposées par le modèle, sans plafond arbitraire.
 * Les bornes et les choix viennent de la fiche (schéma du fournisseur),
 * et le serveur revalide chaque valeur au devis et à la génération.
 */
export function durationControl(model: CatalogueModel): DurationControl | null {
  const duration = model.duration;
  if (!duration) return null;
  const unit: 's' | 'images' = duration.unit === 'images' ? 'images' : 's';
  const label = friendlyLabel({ key: duration.field, label: duration.label });
  if (duration.kind === 'select') {
    const options = [...(duration.options ?? [])].filter((option) => Number.isFinite(option)).sort((a, b) => a - b);
    const defaultValue = options.includes(duration.default) ? duration.default : (options[0] ?? duration.default);
    return {
      field: duration.field, label, kind: 'select', options,
      min: options[0] ?? 0, max: options[options.length - 1] ?? 0, step: 1,
      defaultValue, capped: false, unit,
    };
  }
  const min = duration.min ?? 1;
  const max = duration.max ?? Math.max(min, min + 5);
  const step = duration.step ?? 1;
  const defaultValue = Math.min(Math.max(duration.default, min), max);
  return {
    field: duration.field, label, kind: 'range', options: [],
    min, max, step, defaultValue, capped: false, unit,
  };
}

/** Valeurs initiales : défauts déclarés + format par défaut réel du modèle. */
export function initialDraft(model: CatalogueModel): DraftValues {
  const values = initialValues(model);
  const plan = formPlan(model);
  const control = durationControl(model);
  if (control) values[control.field] = control.defaultValue;
  if (plan.ratioParam) {
    const options = optionsOf(plan.ratioParam);
    const declared = plan.ratioParam.default !== undefined ? String(plan.ratioParam.default) : '';
    const preferred = options.includes(declared) ? declared
      : options.find((option) => option === '9:16') ?? options[0] ?? '';
    if (preferred) values[plan.ratioParam.key] = preferred;
  }
  for (const param of [plan.resolutionParam, ...plan.extraParams]) {
    if (!param || param.type !== 'enum' || param.default === undefined) continue;
    const options = optionsOf(param);
    if (options.includes(String(param.default))) values[param.key] = String(param.default);
  }
  return values;
}

export interface ParamBuild {
  ok: boolean;
  params: Record<string, unknown>;
  missing: string[];
  errors: Record<string, string>;
}

/** Paramètres exacts à envoyer au devis et à la génération (types réels). */
export function buildModelParams(model: CatalogueModel, values: DraftValues): ParamBuild {
  const validation = validateDraft(model, values);
  const errors = { ...validation.errors };
  for (const param of model.params) {
    if (!declaredPublicLink(param)) continue;
    const raw = values[param.key];
    if (typeof raw !== 'string' || raw.trim() === '') continue;
    if (!isPublicHttpsUrl(raw.trim())) {
      errors[param.key] = 'Lien HTTPS public requis : hôte public, sans identifiant ni port.';
    }
  }
  if (!validation.ok || Object.keys(errors).length > 0) {
    return { ok: false, params: {}, missing: validation.missing, errors };
  }
  const built = buildPayload(model, values);
  if (!built.ok) return { ok: false, params: {}, missing: built.missing, errors: built.errors };
  return { ok: true, params: built.payload.params as Record<string, unknown>, missing: [], errors: {} };
}

export interface ModelSummary {
  duration: string;
  formats: string[];
  resolutions: string[];
  inputs: Array<'prompt' | 'image' | 'video' | 'audio'>;
  extendable: boolean;
  hasPrompt: boolean;
}

/** Résumé lisible des capacités déclarées par un modèle (pour les cartes). */
export function modelSummary(model: CatalogueModel): ModelSummary {
  const plan = formPlan(model);
  const control = durationControl(model);
  const duration = !control ? 'Durée libre'
    : control.kind === 'select'
      ? `${control.options.map((option) => `${option}`).join(' / ')} ${control.unit}`
      : `${control.min}–${control.max} ${control.unit}`;
  const inputs: ModelSummary['inputs'] = [];
  if (plan.promptParam) inputs.push('prompt');
  for (const kind of ['image', 'video', 'audio'] as const) {
    if (plan.mediaParams.some((entry) => entry.kind === kind)) inputs.push(kind);
  }
  return {
    duration,
    formats: plan.ratioParam ? optionsOf(plan.ratioParam) : [],
    resolutions: plan.resolutionParam ? optionsOf(plan.resolutionParam) : [],
    inputs,
    extendable: isExtendModel(model),
    hasPrompt: Boolean(plan.promptParam),
  };
}

export function requiredMissingLabel(model: CatalogueModel, key: string): string {
  const param = model.params.find((entry) => entry.key === key);
  return param ? friendlyLabel(param) : key;
}

/** Libellé court d'une durée choisie (« 5 s »). */
export function durationText(model: CatalogueModel, values: DraftValues): string {
  const control = durationControl(model);
  if (!control) return 'Durée libre';
  const value = values[control.field];
  if (model.duration) return durationValueLabel(model.duration, value as FieldValue | undefined);
  const numeric = Number(value);
  return Number.isFinite(numeric) ? `${numeric} ${control.unit}` : '—';
}

/* ------------------------------------------------------------------ */
/* Aperçu : coût d'exemple (jamais utilisé pour une génération réelle)  */
/* ------------------------------------------------------------------ */

export function exampleQuoteCredits(model: CatalogueModel, values: DraftValues): number {
  const control = durationControl(model);
  const duration = control ? Number(values[control.field] ?? control.defaultValue) : 5;
  const category = canonicalCategoryOf(model);
  if (VIDEO_CATEGORY_IDS.has(category)) return Math.max(2, Math.round((Number.isFinite(duration) ? duration : 5) * 1.6));
  if (category === 'image-generation' || category === 'image-editing') return 4;
  if (category === 'audio' || category === 'lipsync-avatar') return 3;
  if (category === 'image-to-3d' || category === 'text-to-3d') return 3;
  return 1;
}

/** Un modèle n'est opérationnel que si le serveur l'a vérifié et publié. */
export function isOperational(model: CatalogueModel): boolean {
  return model.commercialStatus === 'available';
}

export interface PromptCopy {
  title: string;
  placeholder: string;
  help: string;
}

/** Textes du champ d'instruction adaptés à la catégorie et au modèle (prolongement). */
export function promptCopy(entry: StudioEntry, model?: CatalogueModel | null): PromptCopy {
  if (model && isExtendModel(model)) {
    return {
      title: 'Décrivez la suite',
      placeholder: 'Ex. Le personnage continue de marcher et s’éloigne vers la rue éclairée…',
      help: 'Décrivez la suite du plan à prolonger.',
    };
  }
  if (entry.videoMode === 'text-to-video') {
    return {
      title: 'Décrivez votre vidéo',
      placeholder: 'Ex. Un plan produit en lumière naturelle, la caméra avance lentement, reflets doux sur le packaging…',
      help: 'Décrivez le sujet, le mouvement et l’ambiance.',
    };
  }
  if (entry.videoMode === 'image-to-video') {
    return {
      title: 'Décrivez le mouvement',
      placeholder: 'Ex. Le personnage tourne doucement la tête, le vent soulève ses cheveux, caméra fixe…',
      help: 'Décrivez ce qui bouge et comment la caméra se comporte.',
    };
  }
  if (entry.videoMode === 'video-editing') {
    return {
      title: 'Décrivez la modification',
      placeholder: 'Ex. Retire l’élément au centre, stabilise l’image et garde les couleurs naturelles…',
      help: 'Décrivez uniquement ce qui doit changer dans la vidéo.',
    };
  }
  if (entry.categoryId === 'image-generation' || entry.categoryId === 'image-editing') {
    return {
      title: 'Décrivez votre image',
      placeholder: 'Ex. Portrait studio lumineux, fond neutre, lumière douce sur le visage…',
      help: 'Décrivez le sujet, le cadre et la lumière.',
    };
  }
  if (entry.categoryId === 'audio' || entry.categoryId === 'lipsync-avatar') {
    return {
      title: 'Texte ou consigne audio',
      placeholder: 'Ex. Voix posée et chaleureuse pour une publicité de 10 secondes…',
      help: 'Indiquez le ton et le contenu attendu.',
    };
  }
  if (entry.categoryId === 'image-to-3d') {
    return {
      title: 'Décrivez l’objet 3D',
      placeholder: 'Ex. Un fauteuil en bois sculpté, texture naturelle, objet prêt pour l’impression…',
      help: 'Décrivez la forme, les matériaux et le niveau de détail attendu.',
    };
  }
  if (entry.categoryId === 'text-to-3d') {
    return {
      title: 'Décrivez votre objet 3D',
      placeholder: 'Ex. Une lampe design en métal brossé, socle rond, style minimaliste…',
      help: 'Décrivez l’objet, sa matière et son style.',
    };
  }
  if (entry.categoryId === 'training') {
    return {
      title: 'Décrivez le style ou le visage à entraîner',
      placeholder: 'Ex. Style aquarelle douce, portraits lumineux sur fond clair…',
      help: 'Décrivez ce que le modèle LoRA doit apprendre, puis ajoutez vos exemples.',
    };
  }
  if (entry.categoryId === 'lora') {
    return {
      title: 'Décrivez la création avec votre style',
      placeholder: 'Ex. Portrait d’un personnage dans une rue enneigée, style aquarelle douce…',
      help: 'Décrivez la scène et sélectionnez votre LoRA dans les options.',
    };
  }
  if (entry.categoryId === 'text-assistant') {
    return {
      title: 'Rédigez votre demande',
      placeholder: 'Ex. Rédige une fiche produit claire et persuasive pour un sérum naturel…',
      help: 'Précisez le format, le ton et le public attendu.',
    };
  }
  if (entry.categoryId === 'llm') {
    return {
      title: 'Posez votre question ou donnez une consigne',
      placeholder: 'Ex. Explique simplement le fonctionnement d’un devis en crédits…',
      help: 'Donnez le contexte et le résultat attendu.',
    };
  }
  if (entry.categoryId === 'other') {
    return {
      title: 'Consigne de l’outil',
      placeholder: 'Ex. Transcris cet audio, extrais le texte de cette image…',
      help: 'Précisez la consigne ou laissez vide si l’outil travaille seul sur le fichier.',
    };
  }
  return {
    title: 'Description',
    placeholder: 'Décrivez ce que vous voulez obtenir…',
    help: 'Plus votre description est précise, plus le résultat est fidèle.',
  };
}
