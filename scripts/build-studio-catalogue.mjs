#!/usr/bin/env node
/**
 * Construit le catalogue complet du Studio depuis les deux endpoints PUBLICS
 * de MuAPI (aucune clé, aucune génération, aucun crédit, aucune écriture en
 * base) :
 *   GET https://api.muapi.ai/api/v1/models        → listing (874 entrées)
 *   GET https://api.muapi.ai/api/v1/models/{name} → fiche (schéma d'entrée)
 *
 * Sortie :
 *   public/catalogue/sorahnex-studio.json            — fiches compactes, classées
 *   public/catalogue/sorahnex-studio-coherence.json  — tableau de cohérence
 *
 * Usage :
 *   node scripts/build-studio-catalogue.mjs            # réseau + cache /tmp
 *   node scripts/build-studio-catalogue.mjs --offline  # cache local seulement
 *
 * Le script échoue si un modèle n’entre dans AUCUNE catégorie : le classement
 * « Autres » ne doit jamais exister. Il échoue aussi si le nombre de modèles
 * classés diffère du total du listing.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_CATALOG = join(ROOT, 'public/catalogue/sorahnex-studio.json');
const OUT_COHERENCE = join(ROOT, 'public/catalogue/sorahnex-studio-coherence.json');
const CACHE = process.env.MUAPI_CACHE ?? '/tmp/muapi-details';
const LISTING_CACHE = process.env.MUAPI_LISTING ?? '/tmp/muapi-models.json';
const BASE = 'https://api.muapi.ai';
const OFFLINE = process.argv.includes('--offline');
const COMPACT_DESCRIPTION = 180;

const taxonomy = JSON.parse(readFileSync(join(ROOT, 'src/studio/catalogue/taxonomy.json'), 'utf8'));
const TAXONOMY_IDS = new Set(taxonomy.map((entry) => entry.id));
const TAXONOMY_ORDER = new Map(taxonomy.map((entry, index) => [entry.id, index]));

function fail(message) {
  console.error(`✗ ${message}`);
  process.exit(1);
}

async function getJson(url, attempts = 5) {
  let last = '';
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        redirect: 'error',
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(25000),
      });
      if (res.status === 404) return { status: 404, body: null };
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { status: res.status, body: await res.json() };
    } catch (error) {
      last = String(error?.message ?? error);
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }
  throw new Error(`${url}: ${last}`);
}

async function readListing() {
  if (existsSync(LISTING_CACHE)) {
    const cached = JSON.parse(readFileSync(LISTING_CACHE, 'utf8'));
    if (Array.isArray(cached.models) && cached.models.length) return cached;
  }
  if (OFFLINE) fail(`listing absent du cache : ${LISTING_CACHE}`);
  const { body } = await getJson(`${BASE}/api/v1/models`);
  mkdirSync(dirname(LISTING_CACHE), { recursive: true });
  writeFileSync(LISTING_CACHE, JSON.stringify(body));
  return body;
}

async function readDetails(names) {
  mkdirSync(CACHE, { recursive: true });
  const missing = names.filter((name) => !existsSync(join(CACHE, `${encodeURIComponent(name)}.json`)));
  if (missing.length && OFFLINE) fail(`${missing.length} fiches absentes du cache ${CACHE}`);
  const found = [];
  const concurrency = 10;
  for (let offset = 0; offset < missing.length; offset += concurrency) {
    await Promise.all(missing.slice(offset, offset + concurrency).map(async (name) => {
      const result = await getJson(`${BASE}/api/v1/models/${encodeURIComponent(name)}`);
      writeFileSync(join(CACHE, `${encodeURIComponent(name)}.json`), JSON.stringify(result));
      process.stderr.write(`\rfiches récupérées : ${offset + found.length + 1}/${missing.length}`);
      found.push(name);
    }));
  }
  if (missing.length) process.stderr.write('\n');
  const details = new Map();
  for (const name of names) {
    const file = join(CACHE, `${encodeURIComponent(name)}.json`);
    if (!existsSync(file)) continue;
    details.set(name, JSON.parse(readFileSync(file, 'utf8')));
  }
  return details;
}

/** Nettoie une description de tout montant monétaire : le Studio n’affiche que des crédits. */
function sanitize(text) {
  if (!text) return '';
  return String(text)
    .replace(/\$\s?\d[\d.,]*/g, '')
    .replace(/\b(?:USD|USDT|EUR|FCFA)\b/gi, '')
    .replace(/[€$]/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, COMPACT_DESCRIPTION);
}

function displayName(id) {
  const words = String(id).replace(/[_-]+/g, ' ').trim().split(/\s+/);
  return words.map((word, index) => {
    if (/^\d/.test(word)) return word;
    if (/^(ai|3d|4k|8k|hd|ugc|api|llm|seo|sdxl|sora|veo|kling|wan|hailuo|ltx|grok)$/i.test(word)) {
      return word.charAt(0).toUpperCase() + word.slice(1);
    }
    return word.charAt(0).toUpperCase() + word.slice(1);
  }).join(' ');
}

const DURATION_FIELDS = [
  'duration', 'duration_seconds', 'video_length', 'seconds', 'clip_length',
  'max_duration', 'num_frames', 'length',
];

function normalizeType(def) {
  const type = String(def?.type ?? '').toLowerCase();
  if (type === 'int' || type === 'integer') return 'int';
  if (type === 'number' || type === 'float' || type === 'double') return 'number';
  if (type === 'boolean' || type === 'bool') return 'boolean';
  if (type === 'array') return 'array';
  if (type === 'object') return 'object';
  if (Array.isArray(def?.enum)) return 'enum';
  return 'text';
}

function numberOf(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value);
  return null;
}

function outputKinds(detail) {
  const schemas = detail?.output_schema?.schemas;
  const output = schemas?.output_data ?? schemas;
  const properties = output?.properties ?? {};
  const kinds = new Set();
  for (const [key, def] of Object.entries(properties)) {
    const k = key.toLowerCase();
    const type = String(def?.type ?? '').toLowerCase();
    if (k.includes('video')) kinds.add('video');
    else if (k.includes('image') || k.includes('photo')) kinds.add('image');
    else if (k.includes('audio') || k.includes('music') || k.includes('voice') || k.includes('speech')) kinds.add('audio');
    else if (k.includes('text') || k.includes('transcript') || k.includes('caption')) kinds.add('text');
    else if (k.includes('model') || k.includes('mesh') || k.includes('glb')) kinds.add('modele3d');
    else if (type === 'string') kinds.add('fichier');
  }
  return [...kinds];
}

/**
 * Règles de classement, fondées sur la catégorie, le groupe, le domaine et les
 * champs réellement déclarés. Aucune règle « Autres » : un modèle non classé
 * fait échouer la génération.
 */
function classify(entry, detail) {
  const categories = new Set();
  const category = String(entry.category ?? '').toLowerCase();
  const group = String(entry.group_of ?? '').toLowerCase();
  const domain = String(entry.domain ?? '').toLowerCase();
  const name = String(entry.name ?? '').toLowerCase();
  const text = `${name} ${String(entry.description ?? '')}`.toLowerCase();
  const fields = (entry.input_fields ?? []).map((field) => String(field).toLowerCase());
  const outputs = outputKinds(detail);

  const categoryMap = {
    'text to image': 't2i',
    'image to image': 'retouche',
    'text to video': 't2v',
    'image to video': 'i2v',
    'video to video': 'v2v',
    'audio to video': 'avatars',
    'text to audio': 'audio',
    'text to text': 'llm',
    'lora support': 'lora',
    training: 'lora',
    'image to 3d': 'troisd',
    'text to 3d': 'troisd',
  };
  if (categoryMap[category]) categories.add(categoryMap[category]);

  // Groupes déclarés par la fiche.
  const groupMap = {
    avatar: 'avatars',
    lipsync: 'avatars',
    'ai-effects': 'effets',
    'video-edit': 'montage',
    'video-tools': 'outils-video',
    music: 'audio',
    audio: 'audio',
    '3d': 'troisd',
    'image-tools': 'retouche',
    enrichment: 'donnees',
    seo: 'seo',
    training: 'lora',
    moderation: 'moderation',
    sandbox: 'code',
  };
  if (groupMap[group]) categories.add(groupMap[group]);

  // Domaines produits (SEO, prospection, réseaux, bac à sable).
  if (domain === 'social') categories.add('social');
  if (domain === 'seo') {
    categories.add('seo');
    if (outputs.includes('text') || category === 'text to text') categories.add('llm');
  }
  if (['lead_enrichment', 'market_data', 'scraping'].includes(domain)) categories.add('donnees');
  if (domain === 'sandbox') categories.add('code');

  // Capacités réellement lues dans le NOM du modèle (pas dans une description
  // marketing) : une catégorie secondaire n’est ajoutée que si le modèle fait
  // vraiment une seconde chose identifiable.
  if (/lipsync|lip-sync|lip sync|avatar|talking/.test(name)) categories.add('avatars');
  if (/upscal|watermark|background-remov|background remov|interpolat|restor|denois|frame-extract|download|converter|convert-|extract-audio/i.test(name)) categories.add('outils-video');
  if (category === 'video to video'
    && /(?:^|[-_])(edit|extend|remix|merge|concat|splice|trim|subtitle)(?:$|[-_])/.test(name)) categories.add('montage');
  if (/effects?|face-swap|faceswap|morph/.test(name)) categories.add('effets');
  if (/^ocr-|ocr-|-ocr/.test(name)) categories.add('donnees');
  if (category === 'other' && /publish|post/.test(name)) categories.add('social');
  if (category === 'other' && /download/.test(name)) categories.add('outils-video');
  if (category === 'other' && /moderate/.test(name)) categories.add('moderation');

  // Un modèle dont l’unique entrée est une vidéo et qui accepte aussi une piste
  // audio est un vrai avatar parlant, même si sa catégorie publique est floue.
  if (fields.includes('video_url') && fields.includes('audio_url') && !categories.size) categories.add('avatars');

  return [...categories]
    .filter((id) => TAXONOMY_IDS.has(id))
    .sort((a, b) => TAXONOMY_ORDER.get(a) - TAXONOMY_ORDER.get(b));
}

function durationSpec(properties, required) {
  for (const key of DURATION_FIELDS) {
    const def = properties[key];
    if (!def) continue;
    const min = numberOf(def.minValue ?? def.min);
    const max = numberOf(def.maxValue ?? def.max);
    const step = numberOf(def.step);
    if (min !== null && max !== null && max >= min) {
      return {
        field: key,
        kind: 'range',
        label: String(def.title ?? 'Durée'),
        min,
        max,
        step: step && step > 0 ? step : 1,
        default: numberOf(def.default) ?? min,
        required: required.has(key),
        unit: key === 'num_frames' ? 'images' : 'secondes',
      };
    }
    if (Array.isArray(def.enum)) {
      const values = def.enum.map(numberOf).filter((value) => value !== null);
      if (values.length >= 2) {
        return {
          field: key,
          kind: 'select',
          label: String(def.title ?? 'Durée'),
          options: values,
          default: numberOf(def.default) ?? values[0],
          required: required.has(key),
          unit: key === 'num_frames' ? 'images' : 'secondes',
        };
      }
    }
  }
  return null;
}

function buildParams(properties, required, listingFields) {
  const params = [];
  for (const [key, def] of Object.entries(properties)) {
    const type = normalizeType(def);
    const rawEnum = Array.isArray(def?.enum) ? def.enum : null;
    const enumValues = rawEnum
      ? (type === 'int' || type === 'number' ? rawEnum.map(numberOf).filter((v) => v !== null) : rawEnum.map(String))
      : undefined;
    const min = numberOf(def?.minValue ?? def?.min);
    const max = numberOf(def?.maxValue ?? def?.max);
    const step = numberOf(def?.step);
    const itemType = def?.items ? normalizeType(def.items) : undefined;
    params.push({
      key,
      label: String(def?.title ?? def?.name ?? key.replace(/_/g, ' ')).slice(0, 90),
      type: enumValues?.length ? 'enum' : type,
      required: required.has(key),
      ...(enumValues?.length ? { options: enumValues } : {}),
      ...(min !== null ? { min } : {}),
      ...(max !== null ? { max } : {}),
      ...(step !== null && step > 0 ? { step } : {}),
      ...(def?.default !== undefined && def.default !== null ? { default: def.default } : {}),
      ...(itemType ? { itemType } : {}),
      ...(def?.format ? { format: String(def.format) } : {}),
      ...(def?.description ? { description: sanitize(def.description) } : {}),
    });
  }
  const known = new Set(params.map((param) => param.key));
  // Un champ obligatoire annoncé par le listing mais absent du schéma reste
  // saisissable : aucun champ obligatoire n’est caché.
  for (const key of listingFields) {
    if (known.has(key)) continue;
    params.push({
      key,
      label: key.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()),
      type: 'text',
      required: required.has(key),
      synthetic: true,
      description: 'Champ obligatoire annoncé sans type dans la fiche : saisie libre.',
    });
  }
  return params;
}

async function main() {
  const listing = await readListing();
  const entries = Array.isArray(listing.models) ? listing.models : [];
  if (!entries.length) fail('listing vide');
  const names = entries.map((entry) => entry.name).filter((name) => typeof name === 'string');
  const details = await readDetails(names);

  const models = [];
  const unclassified = [];
  const missingDetail = [];
  let sanitizedDescriptions = 0;
  for (const entry of entries) {
    const cached = details.get(entry.name);
    const detail = cached?.body?.data ?? cached?.body ?? null;
    if (!detail || typeof detail !== 'object') {
      missingDetail.push(entry.name);
    }
    const properties = detail?.input_schema?.schemas?.input_data?.properties ?? {};
    const schemaRequired = detail?.input_schema?.schemas?.input_data?.required ?? [];
    const required = new Set([
      ...(Array.isArray(entry.required_fields) ? entry.required_fields : []),
      ...(Array.isArray(schemaRequired) ? schemaRequired : []),
    ].map(String));
    const categories = classify(entry, detail);
    if (!categories.length) unclassified.push(entry.name);
    const rawDescription = String(entry.description ?? '');
    const description = sanitize(rawDescription);
    if (description !== rawDescription.slice(0, COMPACT_DESCRIPTION).trim()) sanitizedDescriptions += 1;
    const availability = entry.is_enabled === 0
      ? { status: 'disabled', reason: 'Désactivé dans le catalogue public du fournisseur.' }
      : entry.is_coming_soon
        ? { status: 'coming_soon', reason: 'Annoncé « bientôt disponible » par le fournisseur : aucune génération possible aujourd’hui.' }
        : missingDetail.includes(entry.name)
          ? { status: 'unverified', reason: `Fiche indisponible (${cached?.status ?? 'réseau'}) : impossible de vérifier les champs obligatoires.` }
          : { status: 'public', reason: '' };

    models.push({
      id: entry.name,
      name: displayName(entry.name),
      description,
      category: String(entry.category ?? '').slice(0, 60),
      group: entry.group_of ? String(entry.group_of) : null,
      domain: entry.domain ? String(entry.domain) : null,
      family: entry.family ? String(entry.family) : null,
      categories,
      availability,
      duration: durationSpec(properties, required),
      required: [...required].sort(),
      params: buildParams(properties, required, [...required]),
      outputs: outputKinds(detail),
    });
  }

  if (unclassified.length) {
    fail(`${unclassified.length} modèle(s) sans catégorie :\n${unclassified.slice(0, 20).join('\n')}`);
  }
  if (models.length !== names.length) fail(`classés ${models.length} ≠ listing ${names.length}`);

  const counts = Object.fromEntries(taxonomy.map((entry) => [entry.id, 0]));
  for (const model of models) for (const id of model.categories) counts[id] += 1;

  const coherence = {
    generated_at: new Date().toISOString(),
    source: {
      listing: `${BASE}/api/v1/models`,
      detail: `${BASE}/api/v1/models/{name}`,
      scope: 'public, sans clé, sans génération, sans écriture en base',
      apiTotal: Number(listing.total ?? entries.length),
    },
    totalMuapi: Number(listing.total ?? entries.length),
    totalStored: models.length,
    totalClassified: models.filter((model) => model.categories.length > 0).length,
    totalAutres: models.filter((model) => model.categories.length === 0).length,
    missingDetail: missingDetail.length,
    sanitizedDescriptions,
    withDurationRange: models.filter((model) => model.duration?.kind === 'range').length,
    withDurationSelect: models.filter((model) => model.duration?.kind === 'select').length,
    withoutDuration: models.filter((model) => !model.duration).length,
    modelsWithoutRequiredField: models.filter((model) => model.required.length === 0).length,
    syntheticRequiredFields: models.reduce(
      (total, model) => total + model.params.filter((param) => param.synthetic && param.required).length, 0,
    ),
    arrayParams: models.reduce((total, model) => total + model.params.filter((param) => param.type === 'array').length, 0),
    intParams: models.reduce((total, model) => total + model.params.filter((param) => param.type === 'int').length, 0),
    byCategory: counts,
  };

  writeFileSync(OUT_CATALOG, `${JSON.stringify({ models })}\n`);
  writeFileSync(OUT_COHERENCE, `${JSON.stringify(coherence, null, 2)}\n`);

  console.log(JSON.stringify(coherence, null, 2));
  console.log(`\n✓ ${models.length} modèles classés, 0 « Autres » → ${OUT_CATALOG}`);
}

await main();
