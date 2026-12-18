/**
 * Schéma client du moteur `studio-runtime`.
 *
 * Le serveur ne transmet QUE des règles de validation (`customerSchema` dans
 * `supabase/functions/studio-runtime/core.ts`) : type, enum, bornes, défaut,
 * `required`. Aucune description fournisseur, aucun exemple, aucun coût, aucune
 * URL d'endpoint ne traverse cette couche.
 *
 * Ce module est volontairement pur (aucun réseau, aucun React) : il est testé
 * directement, et l'écran de génération ne fait que l'afficher.
 */

export type RuntimeFieldType =
  | 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object';

export type RuntimeMediaKind = 'image' | 'video' | 'audio' | 'file';

export interface RuntimeField {
  key: string;
  type: RuntimeFieldType;
  required: boolean;
  label: string;
  /** Type d'élément pour un tableau (`array`). */
  itemType: RuntimeFieldType | null;
  enumValues: string[] | null;
  min: number | null;
  max: number | null;
  step: number | null;
  defaultValue: string | number | boolean | null;
  /** Champ média : la valeur est une référence privée `storage://…`. */
  media: RuntimeMediaKind | null;
  multiple: boolean;
}

export interface RuntimeFormSchema {
  fields: RuntimeField[];
  required: string[];
}

type Json = Record<string, unknown>;

const record = (value: unknown): Json =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {};

function numberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

const MEDIA_BY_KEY: Array<[RegExp, RuntimeMediaKind]> = [
  [/lora|safetensors|training_file/i, 'file'],
  [/audio|voice|music|sound/i, 'audio'],
  [/video|clip|motion/i, 'video'],
  [/image|photo|picture|mask|avatar|face|logo/i, 'image'],
];

/** Un champ média est reconnu à son NOM et à son type, jamais à sa description. */
function mediaKindOf(key: string, type: RuntimeFieldType): RuntimeMediaKind | null {
  if (type !== 'string' && type !== 'array') return null;
  for (const [pattern, kind] of MEDIA_BY_KEY) if (pattern.test(key)) return kind;
  return null;
}

const LABELS: Record<string, string> = {
  prompt: 'Description de la scène',
  negative_prompt: 'À éviter',
  aspect_ratio: 'Format',
  resolution: 'Résolution',
  duration: 'Durée (secondes)',
  image_url: 'Image de départ',
  last_image: "Image d'arrivée",
  image_urls: 'Images de référence',
  images_list: 'Images de référence',
  reference_images: 'Images de référence',
  video_url: 'Vidéo source',
  audio_url: 'Audio source',
  mask_image_url: 'Masque (image)',
  mask_video_url: 'Masque (vidéo)',
  seed: 'Graine aléatoire',
  num_images: "Nombre d'images",
  cfg_scale: "Fidélité à l'instruction",
  camera_fixed: 'Caméra fixe',
  strength: "Intensité de l'effet",
  generate_audio: "Générer l'audio",
  audio: 'Audio',
  high_bitrate: 'Haut débit',
  draft: 'Brouillon',
  draft_request_id: 'Identifiant du brouillon',
  quality: 'Qualité',
};

export function humanFieldLabel(key: string): string {
  if (LABELS[key]) return LABELS[key];
  const words = key.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Extrait le schéma d'entrée réel, ou `null` si le serveur n'en a pas fourni. */
export function runtimeInputSchema(schema: unknown): RuntimeFormSchema | null {
  const root = record(schema);
  const schemas = record(root.schemas);
  const input = record(schemas.input_data ?? root);
  const properties = record(input.properties);
  const keys = Object.keys(properties);
  if (!keys.length) return null;
  const required = Array.isArray(input.required)
    ? input.required.filter((key): key is string => typeof key === 'string')
    : [];
  const order = Array.isArray(input['x-order-properties'])
    ? (input['x-order-properties'] as unknown[]).filter((key): key is string => typeof key === 'string')
    : keys;
  const ordered = [...order.filter((key) => key in properties), ...keys.filter((key) => !order.includes(key))];

  const fields = ordered.map((key): RuntimeField => {
    const def = record(properties[key]);
    const rawType = typeof def.type === 'string' ? def.type : 'string';
    // Les fiches fournisseur déclarent `int` (et parfois `float`) : sans
    // normalisation, un champ numérique était rendu en texte, sans bornes.
    const normalizedType = rawType === 'int' ? 'integer'
      : rawType === 'float' || rawType === 'double' ? 'number' : rawType;
    const type: RuntimeFieldType = ['string', 'number', 'integer', 'boolean', 'array', 'object'].includes(normalizedType)
      ? (normalizedType as RuntimeFieldType)
      : 'string';
    const enumValues = Array.isArray(def.enum)
      ? def.enum.filter((value): value is string => typeof value === 'string')
      : null;
    const isMedia = mediaKindOf(key, type);
    const fallback = def.default;
    return {
      key,
      type,
      required: required.includes(key),
      label: humanFieldLabel(key),
      itemType: type === 'array' && typeof record(def.items).type === 'string'
        ? (record(def.items).type as RuntimeFieldType)
        : null,
      enumValues: enumValues && enumValues.length ? enumValues : null,
      min: numberOrNull(def.minimum) ?? numberOrNull(def.minValue),
      max: numberOrNull(def.maximum) ?? numberOrNull(def.maxValue),
      step: numberOrNull(def.step),
      defaultValue: isMedia
        ? null
        : typeof fallback === 'string' || typeof fallback === 'number' || typeof fallback === 'boolean'
          ? fallback
          : null,
      media: isMedia,
      multiple: isMedia === 'image' && (type === 'array' || /s$|list/i.test(key)),
    };
  });
  return { fields, required };
}

export type RuntimeValues = Record<string, string | number | boolean | string[] | undefined>;

/** Valeurs initiales : uniquement les défauts publiés par le schéma. */
export function runtimeInitialValues(schema: RuntimeFormSchema | null): RuntimeValues {
  const values: RuntimeValues = {};
  for (const field of schema?.fields ?? []) {
    if (field.defaultValue !== null) values[field.key] = field.defaultValue;
    else if (field.media && field.multiple) values[field.key] = [];
  }
  return values;
}

function isEmpty(value: unknown): boolean {
  if (value === undefined || value === null) return true;
  if (typeof value === 'string') return value.trim().length === 0;
  if (Array.isArray(value)) return value.length === 0;
  return false;
}

/** Champs obligatoires manquants, dans l'ordre du schéma. */
export function runtimeMissing(fields: RuntimeField[], values: RuntimeValues): RuntimeField[] {
  return fields.filter((field) => field.required && isEmpty(values[field.key]));
}

/**
 * Paramètres envoyés au devis puis à la génération.
 * Aucune valeur vide n'est transmise : le serveur applique ses propres défauts,
 * et un champ facultatif laissé vide ne doit pas écraser un défaut fournisseur.
 */
export function runtimeParams(fields: RuntimeField[], values: RuntimeValues): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  for (const field of fields) {
    const value = values[field.key];
    if (isEmpty(value)) continue;
    // Un tableau saisi à la main (une valeur par ligne, ou séparée par des
    // virgules) est envoyé comme tableau : le serveur refuse une chaîne.
    if (field.type === 'array' && !field.media && typeof value === 'string') {
      const items = value.split(/[\n,]/).map((item) => item.trim()).filter(Boolean);
      if (items.length) params[field.key] = items;
      continue;
    }
    if ((field.type === 'number' || field.type === 'integer') && typeof value === 'string') {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) params[field.key] = field.type === 'integer' ? Math.round(parsed) : parsed;
      continue;
    }
    params[field.key] = value;
  }
  return params;
}

/** Bornes effectives d'un champ numérique (le serveur revalide de toute façon). */
export function runtimeNumberBounds(field: RuntimeField): { min: number | null; max: number | null; step: number } {
  const step = field.step ?? (field.type === 'integer' ? 1 : 0.1);
  return { min: field.min, max: field.max, step };
}
