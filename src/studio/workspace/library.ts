/**
 * SORAHNEX Studio — logique de l'espace de création (sans React, sans réseau).
 *
 * - La bibliothèque verticale de catégories est dérivée de la taxonomie
 *   canonique et des modèles réellement publiés. Une catégorie vide n'est
 *   jamais affichée.
 * - L'espace vidéo est découpé en quatre fonctions réelles : Texte → Vidéo,
 *   Image → Vidéo, Montage vidéo et Prolonger. Un modèle n'apparaît que dans
 *   les fonctions qu'il déclare réellement (catégorie + champs de sa fiche).
 * - Le formulaire d'un modèle n'expose que ses champs déclarés : prompt,
 *   fichiers de référence, durée, format, résolution et options réelles.
 * - Aucun prix monétaire n'est calculé ici : le coût en crédits vient du devis
 *   serveur. Le mode aperçu utilise seulement un montant d'exemple étiqueté.
 */
import taxonomyData from '../catalogue/taxonomy.json';
import { canonicalCategoryOf } from '../catalogue/categories';
import { inputFileParams, declaredPublicLink, type InputFileKind } from '../catalogue/input-files';
import {
  buildPayload, durationValueLabel, initialValues, validateDraft,
  type DraftValues, type FieldValue,
} from '../catalogue/payload';
import type { CatalogueDuration, CatalogueModel, CatalogueParam, TaxonomyEntry } from '../catalogue/types';

export const TAXONOMY = taxonomyData as TaxonomyEntry[];

/** Plafond d'affichage du Studio vidéo (les fiches qui déclarent plus restent bornées). */
export const DUREE_STUDIO_MAX = 30;

export type VideoSpaceMode = 'text-to-video' | 'image-to-video' | 'video-editing' | 'extend';

export interface VideoSpaceDef {
  id: VideoSpaceMode;
  label: string;
  description: string;
}

/** Les quatre fonctions de l'espace vidéo (ordre d'affichage). */
export const VIDEO_SPACE: VideoSpaceDef[] = [
  {
    id: 'text-to-video', label: 'Texte → Vidéo',
    description: 'Créez une vidéo à partir d’une description écrite. Choisissez un modèle, ajustez la durée et le format, puis lancez la génération.',
  },
  {
    id: 'image-to-video', label: 'Image → Vidéo',
    description: 'Animez une image fixe. Importez votre visuel de référence, décrivez le mouvement et choisissez le format adapté.',
  },
  {
    id: 'video-editing', label: 'Montage vidéo',
    description: 'Transformez une vidéo existante : nettoyage, restyle, remontage ou effets. Importez votre clip source et réglez l’effet.',
  },
  {
    id: 'extend', label: 'Prolonger',
    description: 'Prolongez une vidéo existante. Le modèle reprend le plan là où il s’arrête, avec la durée et le format qu’il prend en charge.',
  },
];

export interface StudioEntry {
  /** Identifiant stable de l'entrée dans le rail (`video:…` ou `cat:…`). */
  id: string;
  /** Catégorie canonique sous-jacente (clé de `taxonomy.json`). */
  categoryId: string;
  /** Fonction vidéo quand l'entrée appartient à l'espace vidéo. */
  videoMode: VideoSpaceMode | null;
  label: string;
  description: string;
  models: CatalogueModel[];
}

export interface StudioGroup {
  id: string;
  label: string;
  entries: StudioEntry[];
}

const VIDEO_CATEGORY_IDS = new Set(['video-generation', 'video-from-image', 'video-editing']);

const CATEGORY_GROUP: Record<string, { id: string; label: string }> = {
  'image-generation': { id: 'image', label: 'Image' },
  'image-editing': { id: 'image', label: 'Image' },
  audio: { id: 'audio', label: 'Audio & Voix' },
  'lipsync-avatar': { id: 'avatar', label: 'Avatars & Lipsync' },
  'image-to-3d': { id: '3d', label: '3D' },
  'text-to-3d': { id: '3d', label: '3D' },
  training: { id: 'tools', label: 'Styles & Outils' },
  lora: { id: 'tools', label: 'Styles & Outils' },
  'text-assistant': { id: 'text', label: 'Texte & Outils' },
  llm: { id: 'text', label: 'Texte & Outils' },
  other: { id: 'text', label: 'Texte & Outils' },
};

/** Libellés français lisibles des catégories (la taxonomie reste la source des clés). */
const CATEGORY_LABELS: Record<string, string> = {
  'image-generation': 'Texte → Image',
  'image-editing': 'Retouche d’image',
  audio: 'Audio & Voix',
  'lipsync-avatar': 'Lipsync & Avatars',
  'image-to-3d': 'Image → 3D',
  'text-to-3d': 'Texte → 3D',
  training: 'Entraînement LoRA',
  lora: 'Styles & visages LoRA',
  'text-assistant': 'Rédaction',
  llm: 'Assistants & LLM',
  other: 'Autres outils',
};

const GROUP_ORDER: Array<{ id: string; label: string }> = [
  { id: 'image', label: 'Image' },
  { id: 'audio', label: 'Audio & Voix' },
  { id: 'avatar', label: 'Avatars & Lipsync' },
  { id: '3d', label: '3D' },
  { id: 'text', label: 'Texte & Outils' },
  { id: 'tools', label: 'Styles & Outils' },
];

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

/**
 * Construit les groupes et entrées du rail de gauche. Seuls les modèles
 * publiés par le serveur sont retenus ; toute entrée vide est masquée.
 */
export function buildLibrary(models: CatalogueModel[], published: Set<string>): StudioGroup[] {
  const visible = models.filter((model) => published.has(model.id));
  const groups: StudioGroup[] = [];

  const videoEntries: StudioEntry[] = VIDEO_SPACE.map((def) => ({
    id: `video:${def.id}`,
    categoryId: def.id === 'extend' ? 'video-editing' : `video-${def.id === 'text-to-video' ? 'generation' : def.id === 'image-to-video' ? 'from-image' : 'editing'}`,
    videoMode: def.id,
    label: def.label,
    description: def.description,
    models: visible.filter((model) => videoModesOf(model).includes(def.id)),
  })).filter((entry) => entry.models.length > 0);

  if (videoEntries.length) groups.push({ id: 'video', label: 'Vidéo', entries: videoEntries });

  const byGroup = new Map<string, StudioEntry[]>();
  for (const entry of TAXONOMY) {
    if (VIDEO_CATEGORY_IDS.has(entry.id)) continue;
    const list = visible.filter((model) => canonicalCategoryOf(model) === entry.id);
    if (list.length === 0) continue;
    const group = CATEGORY_GROUP[entry.id] ?? { id: 'text', label: 'Texte & Outils' };
    const entries = byGroup.get(group.id) ?? [];
    entries.push({
      id: `cat:${entry.id}`,
      categoryId: entry.id,
      videoMode: null,
      label: CATEGORY_LABELS[entry.id] ?? entry.label,
      description: entry.description,
      models: list,
    });
    byGroup.set(group.id, entries);
  }

  for (const group of GROUP_ORDER) {
    const entries = byGroup.get(group.id);
    if (entries && entries.length) groups.push({ id: group.id, label: group.label, entries });
  }
  return groups;
}

/** Filtre le rail et les modèles par une recherche libre (nom, usage, catégorie). */
export function filterLibrary(groups: StudioGroup[], query: string): StudioGroup[] {
  const needle = query.trim().toLocaleLowerCase('fr');
  if (!needle) return groups;
  const out: StudioGroup[] = [];
  for (const group of groups) {
    const entries: StudioEntry[] = [];
    for (const entry of group.entries) {
      const entryMatch = `${entry.label} ${entry.description}`.toLocaleLowerCase('fr').includes(needle);
      const models = entryMatch
        ? entry.models
        : entry.models.filter((model) => `${model.name} ${model.description} ${model.id}`.toLocaleLowerCase('fr').includes(needle));
      if (models.length) entries.push({ ...entry, models });
    }
    if (entries.length) out.push({ ...group, entries });
  }
  return out;
}

/** Entrée contenant un identifiant de modèle donné, ou `null`. */
export function entryForModel(groups: StudioGroup[], modelId: string): StudioEntry | null {
  for (const group of groups) {
    for (const entry of group.entries) {
      if (entry.models.some((model) => model.id === modelId)) return entry;
    }
  }
  return null;
}

export function allEntries(groups: StudioGroup[]): StudioEntry[] {
  return groups.flatMap((group) => group.entries);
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

/** Durées réellement proposées par le modèle, plafonnées à 30 s pour le Studio. */
export function durationControl(model: CatalogueModel): DurationControl | null {
  const duration = model.duration;
  if (!duration) return null;
  const unit: 's' | 'images' = duration.unit === 'images' ? 'images' : 's';
  const label = friendlyLabel({ key: duration.field, label: duration.label });
  if (duration.kind === 'select') {
    const all = [...(duration.options ?? [])].filter((option) => Number.isFinite(option)).sort((a, b) => a - b);
    const kept = all.filter((option) => option <= DUREE_STUDIO_MAX);
    const options = kept.length ? kept : all;
    const defaultValue = options.includes(duration.default) ? duration.default : (options[0] ?? duration.default);
    return {
      field: duration.field, label, kind: 'select', options,
      min: options[0] ?? 0, max: options[options.length - 1] ?? 0, step: 1,
      defaultValue, capped: kept.length < all.length, unit,
    };
  }
  const min = duration.min ?? 1;
  const realMax = duration.max ?? Math.max(min, DUREE_STUDIO_MAX);
  const max = Math.min(realMax, Math.max(DUREE_STUDIO_MAX, min));
  const step = duration.step ?? 1;
  const defaultValue = Math.min(Math.max(duration.default, min), max);
  return {
    field: duration.field, label, kind: 'range', options: [],
    min, max, step, defaultValue, capped: max < realMax, unit,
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
  if (!validation.ok) return { ok: false, params: {}, missing: validation.missing, errors: validation.errors };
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
  return 1;
}

export interface PromptCopy {
  title: string;
  placeholder: string;
  help: string;
}

/** Textes du champ d'instruction adaptés à la fonction sélectionnée. */
export function promptCopy(entry: StudioEntry): PromptCopy {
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
  if (entry.videoMode === 'extend') {
    return {
      title: 'Décrivez la suite',
      placeholder: 'Ex. Le personnage continue de marcher et s’éloigne vers la rue éclairée…',
      help: 'Décrivez la suite du plan à prolonger.',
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
  return {
    title: 'Description',
    placeholder: 'Décrivez ce que vous voulez obtenir…',
    help: 'Plus votre description est précise, plus le résultat est fidèle.',
  };
}
