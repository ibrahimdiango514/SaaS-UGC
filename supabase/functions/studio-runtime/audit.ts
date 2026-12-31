/**
 * Échantillonnage des paramètres pour l'audit des devis.
 *
 * Ce module ne facture rien et n'appelle aucun endpoint de génération : il
 * construit uniquement des requêtes valides pour l'endpoint `estimate-cost`.
 * Les exemples d'URL ci-dessous viennent des fiches MuAPI (documents publics)
 * et servent seulement à mesurer un coût fournisseur.
 */
import { declaredExternalLink, enumChoices, muapiDefaults, muapiFormFields, validateMuapiInput } from '../universal-catalog/schema.ts';
import type { Json } from './core.ts';

const SAMPLE_URLS: Record<string, string> = {
  image: 'https://d3adwkbyhxyrtq.cloudfront.net/webassets/videomodels/seedream-v4-edit-input.jpg',
  video: 'https://d3adwkbyhxyrtq.cloudfront.net/webassets/videomodels/sample-video.mp4',
  audio: 'https://d3adwkbyhxyrtq.cloudfront.net/webassets/audiomodels/sample-audio.mp3',
  zip: 'https://d3adwkbyhxyrtq.cloudfront.net/loradata/train_lora.zip',
  lora: 'https://cdn.muapi.ai/outputs/generated/example.safetensors',
};

const VIDEO_CATEGORIES = new Set(['Text to Video', 'Image to Video', 'Video to Video']);

function mediaKind(key: string, def: Json, hint?: string): string | null {
  const field = typeof def.field === 'string' ? def.field.toLowerCase() : '';
  if (field === 'zip') return 'zip';
  if (field.includes('video')) return 'video';
  if (field.includes('audio')) return 'audio';
  if (field.includes('image')) return 'image';
  const k = key.toLowerCase();
  if (/(lora|safetensor)/.test(k)) return 'lora';
  if (/(zip|training_file|images_data)/.test(k)) return 'zip';
  if (/(mask|image|photo|picture|avatar|face|logo)/.test(k)) return 'image';
  if (/(video|clip|motion)/.test(k)) return 'video';
  if (/(audio|voice|music|sound)/.test(k)) return 'audio';
  if (declaredExternalLink(def)) return 'image';
  return hint ?? null;
}

function isMediaType(type: string): boolean {
  return type === 'string' || type === 'array';
}

function bounds(def: Json): { min: number | null; max: number | null; step: number } {
  const mins = [def.minimum, def.minValue].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const maxs = [def.maximum, def.maxValue].filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return {
    min: mins.length ? Math.max(...mins) : null,
    max: maxs.length ? Math.min(...maxs) : null,
    step: typeof def.step === 'number' && def.step > 0 ? def.step : 1,
  };
}

function sampleString(key: string, def: Json, hint?: string): string {
  const kind = mediaKind(key, def, hint);
  if (kind && isMediaType(String(def.type))) return SAMPLE_URLS[kind]!;
  if (def.format === 'uri' || def.format === 'url') return SAMPLE_URLS[hint ?? 'image']!;
  if (key === 'path' || key === 'url' || key === 'uri') return SAMPLE_URLS[hint ?? 'image']!;
  const examples = Array.isArray(def.examples) ? def.examples : [];
  const example = def.example ?? examples.find((x) => typeof x === 'string');
  if (typeof def.pattern === 'string') {
    if (typeof example === 'string' && new RegExp(def.pattern).test(example)) return example;
    return ''; // le schéma sera refusé proprement par validateMuapiInput
  }
  let value = key.toLowerCase() === 'negative_prompt' ? 'flou, basse qualité'
    : /(name|title|character)/i.test(key) ? 'test'
      : 'Un paysage de test.';
  if (typeof def.minLength === 'number' && value.length < def.minLength) value = value.padEnd(def.minLength, 'a');
  if (typeof def.maxLength === 'number' && value.length > def.maxLength) value = value.slice(0, def.maxLength);
  return value;
}

function sampleValue(def: Json, key: string, hint?: string): unknown {
  const type = String(def.type ?? 'string');
  if (Array.isArray(def.enum)) {
    const first = enumChoices(def)?.[0]?.value;
    if (first !== undefined) return first;
  }
  if (type === 'object') {
    const props = def.properties && typeof def.properties === 'object' ? def.properties as Json : {};
    const required = Array.isArray(def.required) ? def.required as string[] : [];
    const out: Json = {};
    for (const [k, raw] of Object.entries(props)) {
      if (required.includes(k)) out[k] = sampleValue(raw as Json, k, hint);
      else if ((raw as Json).default !== undefined && (raw as Json).default !== null) out[k] = (raw as Json).default;
    }
    return out;
  }
  if (type === 'array') {
    const items = def.items && typeof def.items === 'object' ? def.items as Json : { type: 'string' };
    const minItems = Math.max(1, Number(def.minItems) || 1);
    const arrayHint = mediaKind(key, def, hint) ?? hint;
    return Array.from({ length: minItems }, () => sampleValue(items, key, arrayHint));
  }
  if (type === 'boolean') return typeof def.default === 'boolean' ? def.default : false;
  if (['number', 'float', 'integer', 'int'].includes(type)) {
    const b = bounds(def);
    let value = typeof def.default === 'number' ? def.default : b.min ?? 1;
    if (b.min !== null && value < b.min) value = b.min;
    if (b.max !== null && value > b.max) value = b.max;
    if (def.step && b.min !== null) value = b.min + Math.round((value - b.min) / b.step) * b.step;
    return ['integer', 'int'].includes(type) ? Math.round(value) : value;
  }
  return sampleString(key, def, hint);
}

/** Paramètres valides représentatifs du formulaire par défaut (sans média réel). */
export function sampleModelParams(model: Json): { ok: true; params: Json } | { ok: false; code: string; field: string | null } {
  const root = model.input_schema?.schemas?.input_data;
  if (!root || typeof root !== 'object') return { ok: false, code: 'SCHEMA_UNSUPPORTED', field: null };
  const properties = root.properties && typeof root.properties === 'object' ? root.properties as Json : {};
  const required = Array.isArray(root.required) ? root.required as string[] : [];
  const base: Json = {};
  for (const key of required) {
    if (!Object.hasOwn(properties, key)) continue;
    base[key] = sampleValue(properties[key] as Json, key);
  }
  const withDefaults = muapiDefaults(model.input_schema, base) as Json;
  const check = validateMuapiInput(model.input_schema, withDefaults);
  if (!check.ok) return { ok: false, code: check.code, field: check.field };
  return { ok: true, params: withDefaults };
}

export function isVideoAuditCategory(category: string): boolean {
  return VIDEO_CATEGORIES.has(category);
}

/** Toutes les durées numériques déclarées par le schéma (enum ou plage). */
export function durationChoices(model: Json): number[] {
  const prop = model.input_schema?.schemas?.input_data?.properties?.duration;
  if (!prop || typeof prop !== 'object') return [];
  const d = prop as Json;
  if (Array.isArray(d.enum)) {
    return [...new Set((enumChoices(d) ?? []).map((x) => x.value).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0))].sort((a, b) => a - b);
  }
  const b = bounds(d);
  if (b.min !== null && b.max !== null && b.max >= b.min && b.max - b.min <= 120) {
    const step = typeof d.step === 'number' && d.step > 0 ? d.step : 1;
    const values: number[] = [];
    for (let v = b.min; v <= b.max + 1e-9; v += step) values.push(Number(v.toFixed(6)));
    return values;
  }
  if (typeof d.default === 'number' && Number.isFinite(d.default)) return [d.default];
  return [];
}

/** Toutes les résolutions déclarées par le schéma. */
export function resolutionChoices(model: Json): string[] {
  const prop = model.input_schema?.schemas?.input_data?.properties?.resolution;
  if (!prop || typeof prop !== 'object') return ['default'];
  const d = prop as Json;
  if (Array.isArray(d.enum)) {
    const values = (enumChoices(d) ?? []).map((x) => x.value).filter((v): v is string => typeof v === 'string' && v.length > 0);
    if (values.length) return values;
  }
  if (typeof d.default === 'string' && d.default) return [d.default];
  return ['default'];
}

export interface DeclaredCapabilities {
  image_input: boolean; video_input: boolean; audio_input: boolean; text_input: boolean;
  durations: number[] | null; resolutions: string[] | null;
  parameters: number; required_parameters: string[];
}
/**
 * Capacités déclarées d'un modèle, lues uniquement dans sa fiche officielle
 * (aperçu administratif, jamais un formulaire client) : emplacements de
 * téléversement déclarés (`field`), chaîne de texte déclarée sans format
 * d'URL, et contraintes `duration`/`resolution` déclarées. Aucun nom de champ
 * ne déduit une capacité : sans déclaration, la valeur reste `false`/`null`.
 */
export function declaredCapabilities(model: Json): DeclaredCapabilities | null {
  const fields = muapiFormFields(model.input_schema);
  if (!fields) return null;
  const media = new Set<string>();
  let textInput = false;
  const walk = (node: unknown, depth: number): void => {
    if (depth > 8 || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const x of node) walk(x, depth + 1); return; }
    const def = node as Json;
    if (typeof def.field === 'string') media.add(def.field);
    if (def.type === 'string' && def.format !== 'uri' && def.format !== 'url') textInput = true;
    for (const v of Object.values(def)) walk(v, depth + 1);
  };
  for (const f of fields) walk(f.definition, 0);
  const has = (...kinds: string[]) => kinds.some((k) => media.has(k));
  const durations = durationChoices(model);
  const props = (model.input_schema as Json | undefined)?.schemas?.input_data?.properties as Json | undefined;
  const resDef = props?.resolution && typeof props.resolution === 'object' ? props.resolution as Json : null;
  let resolutions: string[] | null = null;
  if (resDef) {
    if (Array.isArray(resDef.enum)) {
      const values = [...new Set((enumChoices(resDef) ?? []).map((x) => x.value).filter((v): v is string => typeof v === 'string' && v.length > 0))];
      if (values.length) resolutions = values;
    }
    if (!resolutions && typeof resDef.default === 'string' && resDef.default) resolutions = [resDef.default];
  }
  return {
    image_input: has('image', 'images_list'),
    video_input: has('video', 'videos_list'),
    audio_input: has('audio', 'audios_list'),
    text_input: textInput,
    durations: durations.length ? durations : null,
    resolutions,
    parameters: fields.length,
    required_parameters: fields.filter((f) => f.required).map((f) => f.key),
  };
}
export function applyDurationResolution(base: Json, duration: number | null, resolution: string | null): Json {
  const params: Json = { ...base };
  if (duration !== null) params.duration = duration;
  if (resolution !== null && resolution !== 'default') params.resolution = resolution;
  return params;
}
