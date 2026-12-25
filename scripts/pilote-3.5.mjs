#!/usr/bin/env node
/**
 * SORAHNEX Studio — Phase 3.5 : lot pilote réel (préparation, hors ligne).
 *
 * Ce script ne fait AUCUN appel réseau, AUCUNE écriture en base, AUCUNE
 * génération, AUCUN débit de crédits. Il lit les instantanés du dépôt
 * (catalogue, sélection, preuves CSV, preuves Extend, migrations) et produit :
 *   - livrables/pilote-3.5/lot-pilote.json
 *   - livrables/pilote-3.5/matrice-parametres.csv
 *   - livrables/pilote-3.5/matrice-extend.csv
 *   - livrables/pilote-3.5/couts-manquants.csv
 *   - livrables/pilote-3.5/plan-mesure-couts.csv
 *   - livrables/pilote-3.5/rapport-resultats-attendu.csv
 *
 * Usage :
 *   node scripts/pilote-3.5.mjs --ecrire     # régénère les livrables
 *   node scripts/pilote-3.5.mjs --verifier   # vérifie les livrables (défaut)
 *
 * Les coûts attendus sont des valeurs d'instantanés (prix public ou devis
 * antérieur), pas des mesures faites aujourd'hui. Aucun modèle n'est déclaré
 * vérifié : `statut` reste « prepare_non_verifie ».
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'livrables/pilote-3.5');
const DATE_PREPARATION = '2026-12-24';
const BASE_COMMIT = 'a8cd0ac';

const MARGE = 0.5;
const USD_XOF = 620;
const VALEUR_CREDIT_XOF = 100;
const COUT_TRAITEMENT_USD = 0;

const SAMPLE = {
  image: 'https://d3adwkbyhxyrtq.cloudfront.net/webassets/videomodels/seedream-v4-edit-input.jpg',
  video: 'https://d3adwkbyhxyrtq.cloudfront.net/webassets/videomodels/sample-video.mp4',
  audio: 'https://d3adwkbyhxyrtq.cloudfront.net/webassets/audiomodels/sample-audio.mp3',
  zip: 'https://d3adwkbyhxyrtq.cloudfront.net/loradata/train_lora.zip',
};

const LISEZ_MOI =
  'Préparation hors ligne. Aucun modèle n’est vérifié et aucune opération réelle n’a été exécutée. '
  + 'Les coûts et crédits sont des attendus d’instantanés ; le devis serveur fait foi.';

/* ------------------------------------------------------------------ outils */

const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const readJson = (path) => JSON.parse(read(path));

function cellule(valeur) {
  const texte = String(valeur ?? '');
  return /[",\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

function decouper(ligne) {
  const cellules = [];
  let courante = '';
  let entreGuillemets = false;
  for (let index = 0; index < ligne.length; index += 1) {
    const caractere = ligne[index];
    if (entreGuillemets) {
      if (caractere === '"' && ligne[index + 1] === '"') { courante += '"'; index += 1; }
      else if (caractere === '"') entreGuillemets = false;
      else courante += caractere;
    } else if (caractere === '"') entreGuillemets = true;
    else if (caractere === ',') { cellules.push(courante); courante = ''; }
    else courante += caractere;
  }
  cellules.push(courante);
  return cellules;
}

function lireCsv(path) {
  const lignes = read(path).split(/\r?\n/).filter((ligne) => ligne.trim() !== '');
  const entete = decouper(lignes[0] ?? '');
  return lignes.slice(1).map((ligne) => {
    const cellules = decouper(ligne);
    return Object.fromEntries(entete.map((colonne, index) => [colonne, cellules[index] ?? '']));
  });
}

function csv(colonnes, rangees) {
  return [
    colonnes.join(','),
    ...rangees.map((rangee) => colonnes.map((colonne) => cellule(rangee[colonne])).join(',')),
  ].join('\n') + '\n';
}

function creditsPour(coutUsd) {
  if (!Number.isFinite(coutUsd) || coutUsd <= 0) return null;
  const prixXof = ((coutUsd + COUT_TRAITEMENT_USD) * USD_XOF) / (1 - MARGE);
  return Math.max(1, Math.ceil(Math.round((prixXof / VALEUR_CREDIT_XOF) * 1e6) / 1e6 - 1e-9));
}

const arrondi = (valeur, decimales = 5) => Math.round(Number(valeur) * 10 ** decimales) / 10 ** decimales;
const nombre = (valeur) => (valeur === null || valeur === undefined || !Number.isFinite(Number(valeur)) ? '' : String(arrondi(valeur)));

/* --------------------------------------------------------------- catalogue */

const catalogue = readJson('public/catalogue/sorahnex-studio.json');
const selection = readJson('public/catalogue/sorahnex-studio-selection.json');
const fiches = new Map(
  [...catalogue.models, ...(selection.catalogue_complements ?? [])].map((model) => [model.id, model]),
);
const selectionById = new Map(selection.models.map((pick) => [pick.id, pick]));
const taxonomy = readJson('src/studio/catalogue/taxonomy.json');

const MUAPI = lireCsv('preuves/muapi-modeles-prix-usd.csv');
const GRILLE = lireCsv('preuves/grille-credits-modeles-marge50.csv');
const DEVIS = lireCsv('preuves/devis-complets-863-modeles.csv');
const muapiById = new Map(MUAPI.map((row) => [row.modele, row]));
const grilleById = new Map(GRILLE.map((row) => [row.modele, row]));
const devisParModele = new Map();
for (const row of DEVIS) {
  devisParModele.set(row.modele, [...(devisParModele.get(row.modele) ?? []), row]);
}

/* ----------------------------------------------------------- preuves Extend */

const EXTEND_SELECTIONNES = [
  'flux-3-video-extend', 'seedance-2.5-intl-video-extend', 'seedance-2.5-video-extend',
  'pixverse-v6-extend', 'wan2.2-spicy-video-extend', 'seedance-2.5-flash-video-extend',
  'ltx-2.3-video-extend', 'happywan-prime-extend', 'seedance-v1.5-pro-video-extend',
];

const preuvesCapacites = (() => {
  const sql = read('livrables/N-extension-capabilities-2026-12-09.sql');
  const map = new Map();
  for (const ligne of sql.split('\n')) {
    const debut = ligne.match(/^\s*\('([^']+)',\s*'(continuation|scene_supplementaire)'/);
    if (!debut) continue;
    const champs = ligne.match(/array\[([^\]]*)\]::text\[\],\s*(null|'[^']*'),\s*(null|'[^']*'),\s*(array\[([^\]]*)\]::text\[\]|'[^']*')/);
    if (!champs) continue;
    const lireChamp = (brut) => (brut === 'null' ? null : brut.replace(/^'|'$/g, ''));
    const lireTableau = (brut) => [...String(brut ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1]);
    const evidence = ligne.match(/"observe_le":"([^"]+)"/);
    map.set(debut[1], {
      extension_kind: debut[2],
      video_fields: lireTableau(champs[1]),
      prompt_field: lireChamp(champs[2]),
      duration_field: lireChamp(champs[3]),
      last_frame_fields: champs[4].startsWith('array[') ? lireTableau(champs[5]) : [],
      observe_le: evidence?.[1] ?? null,
      source: 'livrables/N-extension-capabilities-2026-12-09.sql',
    });
  }
  return map;
})();

const mesuresEtendues = (() => {
  const sql = read('supabase/migrations/20261216150400_studio_extend_measured_caps.sql');
  const map = new Map();
  for (const ligne of sql.split('\n')) {
    const m = ligne.match(/\('([^']+)',\s*([0-9.]+),\s*([0-9.]+)\)/);
    if (!m) continue;
    map.set(m[1], {
      min_usd: Number(m[2]), max_usd: Number(m[3]),
      source: 'supabase/migrations/20261216150400_studio_extend_measured_caps.sql',
    });
  }
  return map;
})();

/* ------------------------------------------------------ sélection du lot */

const PROMPT_IMAGE = "Portrait d'une présentatrice souriante dans un studio lumineux, cadrage buste, fond neutre";
const PROMPT_VIDEO = 'Un plan fixe sur un flacon de parfum posé sur une table en bois, lumière douce et dorée';
const PROMPT_AUDIO = 'Bienvenue dans le Studio SORAHNEX. Voici une courte démonstration vocale.';

const PILOTE = [
  {
    id: 'gpt-image-2.6-flare-text-to-image', categorie: 'image-generation', role: 'image_source',
    config: { prompt: PROMPT_IMAGE, aspect_ratio: '1:1', resolution: '1K', quality: 'high', output_format: 'png' },
    dependances: [],
    sortie_attendue: 'Image PNG 1:1 (source pour image-editing, video-from-image, image-to-3d et lipsync-avatar).',
    note: 'Source de la chaîne image. Coût et crédits attendus d’après le devis 1K (0,06 USD).',
  },
  {
    id: 'elevenlabs-v4-turbo', categorie: 'audio', role: 'audio_source',
    config: { prompt: PROMPT_AUDIO, voice_id: 'voice_daniel' },
    dependances: [],
    sortie_attendue: 'Audio court (source pour lipsync-avatar et other/transcription).',
    note: 'Source de la chaîne audio.',
  },
  {
    id: 'seedance-pro-t2v-fast', categorie: 'video-generation', role: 'video_source',
    config: { prompt: PROMPT_VIDEO, resolution: '480p', duration: 5, aspect_ratio: '16:9', camera_fixed: true },
    dependances: [],
    sortie_attendue: 'Vidéo MP4 5 s, 480p, 16:9 — source pour video-editing et Extend flux-3 (taille réelle à confirmer < 50 Mo, durée 5 s < 15 s).',
    note: 'Source vidéo du pilote ; la durée 5 s respecte la limite « under 15 seconds » de flux-3-video-extend.',
  },
  {
    id: 'gpt-image-2.6-flare-image-to-image', categorie: 'image-editing', role: 'image_edit',
    config: {
      prompt: 'Remplace le fond par un mur bleu nuit, garde le sujet intact.',
      images_list: [SAMPLE.image], aspect_ratio: '1:1', resolution: '1K', quality: 'high', output_format: 'png',
    },
    dependances: [{ champ: 'images_list', type: 'resultat_pilote', modele_source: 'gpt-image-2.6-flare-text-to-image', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' }],
    sortie_attendue: 'Image PNG 1:1 modifiée.',
    note: 'Config d’exemple avec URL publique de fiche ; en test réel, utiliser la sortie image du pilote.',
  },
  {
    id: 'pixverse-v5.5-i2v', categorie: 'video-from-image', role: 'image_to_video',
    config: {
      prompt: 'Léger mouvement de caméra autour de la présentatrice.',
      images_list: [SAMPLE.image], style: 'none', aspect_ratio: '1:1', resolution: '360p', duration: 5, audio: false,
    },
    dependances: [{ champ: 'images_list', type: 'resultat_pilote', modele_source: 'gpt-image-2.6-flare-text-to-image', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' }],
    sortie_attendue: 'Vidéo MP4 5 s, 360p, 1:1 (durée choisie dans les options 5/8/10 s).',
    note: 'Durée minimale choisie (5 s) pour limiter le coût et rester dans les options acceptées.',
  },
  {
    id: 'tripo3d-h31-image-to-3d', categorie: 'image-to-3d', role: 'image_to_3d',
    config: { image_url: SAMPLE.image, texture: true },
    dependances: [{ champ: 'image_url', type: 'resultat_pilote', modele_source: 'gpt-image-2.6-flare-text-to-image', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' }],
    sortie_attendue: 'Fichier 3D généré (à confirmer : MIME et taille réels dans la bibliothèque).',
    note: 'Options par défaut ; texture activée.',
  },
  {
    id: 'ltx-2-19b-lipsync', categorie: 'lipsync-avatar', role: 'lipsync',
    config: {
      prompt: 'La présentatrice parle face caméra avec une expression naturelle.',
      image_url: SAMPLE.image, audio_url: SAMPLE.audio, resolution: '720p',
    },
    dependances: [
      { champ: 'image_url', type: 'resultat_pilote', modele_source: 'gpt-image-2.6-flare-text-to-image', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' },
      { champ: 'audio_url', type: 'resultat_pilote', modele_source: 'elevenlabs-v4-turbo', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' },
    ],
    sortie_attendue: 'Vidéo lipsync 720p (portrait animé sur la piste audio).',
    note: 'audio_url est le seul champ obligatoire ; image_url et prompt sont fournis pour un rendu avatar.',
  },
  {
    id: 'runway-aleph-v2v', categorie: 'video-editing', role: 'video_edit',
    config: {
      prompt: 'Ajoute une légère brume et un reflet doré, sans modifier le sujet.',
      video_url: SAMPLE.video, aspect_ratio: '16:9',
    },
    dependances: [{ champ: 'video_url', type: 'resultat_pilote', modele_source: 'seedance-pro-t2v-fast', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' }],
    sortie_attendue: 'Vidéo MP4 éditée (durée libre laissée au fournisseur).',
    note: 'Montage vidéo hors Extend ; le champ video_url est le seul champ média.',
  },
  {
    id: 'flux-3-video-extend', categorie: 'video-editing', role: 'extend',
    config: {
      prompt: 'La caméra recule doucement pour révéler le décor.',
      video_url: SAMPLE.video, aspect_ratio: '16:9', resolution: '720p', duration: 5, generate_audio: true,
    },
    dependances: [{ champ: 'video_url', type: 'resultat_pilote', modele_source: 'seedance-pro-t2v-fast', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' }],
    sortie_attendue: 'Vidéo MP4 prolongée de 5 s, 720p, 16:9, avec audio natif.',
    note: 'Seul modèle Extend du lot pilote. Source obligatoire : < 50 Mo et < 15 s (description de la fiche). La source 5 s 480p du pilote est prévue pour cela ; vérifier taille, mime et durée réels.',
  },
  {
    id: 'tripo3d-h31-text-to-3d', categorie: 'text-to-3d', role: 'text_to_3d',
    config: { prompt: 'Un flacon de parfum stylisé, géométrie propre, socle simple.', texture: true },
    dependances: [],
    sortie_attendue: 'Fichier 3D généré depuis le texte (MIME et taille à confirmer).',
    note: 'Options par défaut ; prompt sous la limite de 1024 caractères.',
  },
  {
    id: 'flux-1-dev-style-lora-trainer', categorie: 'training', role: 'lora_training',
    config: { dataset: SAMPLE.zip, trigger_word: 'sorahnex', training_steps: 1000, learning_rate: 0.0005 },
    dependances: [{ champ: 'dataset', type: 'asset_externe', remplacement: 'archive ZIP de test accessible en HTTPS public (petites images + légendes facultatives) ; le fournisseur attend une URL, pas une référence storage://' }],
    sortie_attendue: 'Fichier d’adaptateur LoRA (poids entraînés) ; MIME et taille à confirmer.',
    note: 'Écart d’instantané à vérifier : prix public 0,25 USD (grille 4 crédits) contre devis mesuré 2,50 USD (31 crédits attendus). Le devis serveur reste l’autorité.',
  },
  {
    id: 'flux-2-klein-4b-text-to-image-lora', categorie: 'lora', role: 'lora_apply',
    config: { prompt: 'Portrait stylisé d’une présentatrice en studio, éclairage doux.', aspect_ratio: '1:1' },
    dependances: [],
    sortie_attendue: 'Image PNG 1:1 (mode LoRA de base, sans adaptateur personnalisé).',
    note: 'lora_list est optionnel et absent du scénario de base : l’application d’un LoRA réel entraîné n’est pas couverte par ce pilote.',
  },
  {
    id: 'neuraldaredevil-8b-abliterated', categorie: 'text-assistant', role: 'text_assistant',
    config: {
      prompt: 'Rédige une description courte en français pour une image de présentatrice en studio.',
      system_prompt: 'Tu es un assistant concis.', max_tokens: 256,
    },
    dependances: [],
    sortie_attendue: 'Texte (protocole de sortie texte à confirmer côté runtime ; la fiche statique affiche « fichier »).',
    note: 'La sortie texte doit être vérifiée lors du test réel : aucun résultat texte n’est présumé ici.',
  },
  {
    id: 'gemini-3-5-flash', categorie: 'llm', role: 'llm',
    config: { prompt: "Explique en deux phrases ce qu'est un devis dynamique." },
    dependances: [],
    sortie_attendue: 'Texte (protocole de sortie texte à confirmer côté runtime).',
    note: 'Prompt seul ; pas de durée ni de résolution.',
  },
  {
    id: 'openai-whisper', categorie: 'other', role: 'transcription',
    config: { audio_url: SAMPLE.audio, language: 'fr', response_format: 'json' },
    dependances: [{ champ: 'audio_url', type: 'resultat_pilote', modele_source: 'elevenlabs-v4-turbo', remplacement: 'storage://<workspace>/studio-inputs/<fichier> via library_reuse' }],
    sortie_attendue: 'Transcription JSON ou texte (response_format=json).',
    note: 'Seul outil « other » du pilote ; les autres outils restent bloqués/documentés.',
  },
];

/* --------------------------------------------------- plan de mesure manquant */

const PLAN_MESURE = [
  ...[
    { id: '1k-1x1', config: { prompt: PROMPT_IMAGE, size: '1:1', resolution: '1K', output_format: 'png' }, couverture: 'défaut / résolution min' },
    { id: '2k-16x9', config: { prompt: PROMPT_IMAGE, size: '16:9', resolution: '2K', output_format: 'png' }, couverture: 'résolution intermédiaire' },
    { id: '4k-16x9', config: { prompt: PROMPT_IMAGE, size: '16:9', resolution: '4K', output_format: 'png' }, couverture: 'résolution haute' },
    { id: '8k-16x9', config: { prompt: PROMPT_IMAGE, size: '16:9', resolution: '8K', output_format: 'png' }, couverture: 'résolution max déclarée' },
  ].map((x) => ({ model_id: 'nano-banana-3', type_manque: 'cout_absent', ...x })),
  ...[
    { id: '1k-1x1', config: { prompt: 'Remplace le fond par un mur bleu nuit.', images_list: [SAMPLE.image], size: '1:1', resolution: '1K', output_format: 'png' }, couverture: 'défaut / résolution min' },
    { id: '2k-16x9', config: { prompt: 'Remplace le fond par un mur bleu nuit.', images_list: [SAMPLE.image], size: '16:9', resolution: '2K', output_format: 'png' }, couverture: 'résolution intermédiaire' },
    { id: '4k-16x9', config: { prompt: 'Remplace le fond par un mur bleu nuit.', images_list: [SAMPLE.image], size: '16:9', resolution: '4K', output_format: 'png' }, couverture: 'résolution haute' },
    { id: '8k-16x9', config: { prompt: 'Remplace le fond par un mur bleu nuit.', images_list: [SAMPLE.image], size: '16:9', resolution: '8K', output_format: 'png' }, couverture: 'résolution max déclarée' },
  ].map((x) => ({ model_id: 'nano-banana-3-edit', type_manque: 'cout_absent', ...x })),
  ...[
    { id: '480p-sdr-2s-audio', config: { prompt: PROMPT_VIDEO, aspect_ratio: '16:9', resolution: '480p', dynamic_range: 'sdr', duration: 2, audio: true }, couverture: 'durée min, résolution min' },
    { id: '720p-sdr-5s-audio', config: { prompt: PROMPT_VIDEO, aspect_ratio: '16:9', resolution: '720p', dynamic_range: 'sdr', duration: 5, audio: true }, couverture: 'défaut' },
    { id: '720p-sdr-5s-sans-audio', config: { prompt: PROMPT_VIDEO, aspect_ratio: '16:9', resolution: '720p', dynamic_range: 'sdr', duration: 5, audio: false }, couverture: 'comparaison option audio' },
    { id: '720p-sdr-15s-audio', config: { prompt: PROMPT_VIDEO, aspect_ratio: '16:9', resolution: '720p', dynamic_range: 'sdr', duration: 15, audio: true }, couverture: 'durée intermédiaire' },
    { id: '1080p-sdr-30s-audio', config: { prompt: PROMPT_VIDEO, aspect_ratio: '16:9', resolution: '1080p', dynamic_range: 'sdr', duration: 30, audio: true }, couverture: 'durée intermédiaire haute' },
    { id: '1080p-sdr-45s-audio', config: { prompt: PROMPT_VIDEO, aspect_ratio: '16:9', resolution: '1080p', dynamic_range: 'sdr', duration: 45, audio: true }, couverture: 'durée max' },
    { id: '4k-sdr-45s-audio', config: { prompt: PROMPT_VIDEO, aspect_ratio: '16:9', resolution: '4K', dynamic_range: 'sdr', duration: 45, audio: true }, couverture: 'résolution max, durée max' },
  ].map((x) => ({ model_id: 'happywan-prime-spicy-text-to-video', type_manque: 'cout_absent + devis_video_incomplet', ...x })),
  ...[
    { id: '480p-sdr-2s-audio', config: { prompt: PROMPT_IMAGE, images_list: [SAMPLE.image], aspect_ratio: 'adaptive', resolution: '480p', dynamic_range: 'sdr', duration: 2, audio: true }, couverture: 'durée min, résolution min' },
    { id: '720p-sdr-5s-audio', config: { prompt: PROMPT_IMAGE, images_list: [SAMPLE.image], aspect_ratio: 'adaptive', resolution: '720p', dynamic_range: 'sdr', duration: 5, audio: true }, couverture: 'défaut' },
    { id: '720p-sdr-15s-audio', config: { prompt: PROMPT_IMAGE, images_list: [SAMPLE.image], aspect_ratio: 'adaptive', resolution: '720p', dynamic_range: 'sdr', duration: 15, audio: true }, couverture: 'durée intermédiaire' },
    { id: '1080p-sdr-30s-audio', config: { prompt: PROMPT_IMAGE, images_list: [SAMPLE.image], aspect_ratio: 'adaptive', resolution: '1080p', dynamic_range: 'sdr', duration: 30, audio: true }, couverture: 'durée intermédiaire haute' },
    { id: '1080p-sdr-45s-audio', config: { prompt: PROMPT_IMAGE, images_list: [SAMPLE.image], aspect_ratio: 'adaptive', resolution: '1080p', dynamic_range: 'sdr', duration: 45, audio: true }, couverture: 'durée max' },
    { id: '4k-sdr-45s-audio', config: { prompt: PROMPT_IMAGE, images_list: [SAMPLE.image], aspect_ratio: 'adaptive', resolution: '4K', dynamic_range: 'sdr', duration: 45, audio: true }, couverture: 'résolution max' },
    { id: '4k-hdr-45s-audio', config: { prompt: PROMPT_IMAGE, images_list: [SAMPLE.image], aspect_ratio: 'adaptive', resolution: '4K', dynamic_range: 'hdr', duration: 45, audio: true }, couverture: 'HDR (autorisé uniquement en 4K par les règles de paramètres)' },
  ].map((x) => ({ model_id: 'happywan-prime-reference-to-video', type_manque: 'cout_absent + devis_video_incomplet', ...x })),
  ...[
    { id: '480p-sdr-2s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '480p', dynamic_range: 'sdr', duration: 2, audio: true }, couverture: 'durée min, résolution min' },
    { id: '480p-sdr-5s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '480p', dynamic_range: 'sdr', duration: 5, audio: true }, couverture: 'borne déjà mesurée : 0,375 USD (à reconfirmer)' },
    { id: '720p-sdr-5s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '720p', dynamic_range: 'sdr', duration: 5, audio: true }, couverture: 'défaut' },
    { id: '720p-sdr-20s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '720p', dynamic_range: 'sdr', duration: 20, audio: true }, couverture: 'durée intermédiaire' },
    { id: '1080p-sdr-30s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '1080p', dynamic_range: 'sdr', duration: 30, audio: true }, couverture: 'durée intermédiaire haute' },
    { id: '1080p-sdr-45s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '1080p', dynamic_range: 'sdr', duration: 45, audio: true }, couverture: 'borne déjà mesurée : 13,50 USD (à reconfirmer)' },
    { id: '4k-sdr-45s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '4K', dynamic_range: 'sdr', duration: 45, audio: true }, couverture: 'résolution max' },
    { id: '4k-hdr-45s-audio', config: { prompt: 'La caméra recule doucement pour révéler le décor.', video_url: SAMPLE.video, resolution: '4K', dynamic_range: 'hdr', duration: 45, audio: true }, couverture: 'HDR (autorisé uniquement en 4K par les règles de paramètres)' },
  ].map((x) => ({ model_id: 'happywan-prime-extend', type_manque: 'cout_absent_snapshot + devis_video_incomplet', ...x })),
  ...[
    { id: 'texte-minimal', config: { prompt: "Explique en deux phrases ce qu'est un devis dynamique." }, couverture: 'prompt seul / défauts' },
    { id: 'texte-1024-tokens', config: { prompt: "Résume en une phrase le fonctionnement d'un devis dynamique.", max_tokens: 1024 }, couverture: '-borne max_tokens intermédiaire' },
    { id: 'multimodal-1024-tokens', config: { prompt: 'Décris cette image en une phrase.', image_url: SAMPLE.image, max_tokens: 1024 }, couverture: 'entrée image optionnelle + tokens' },
  ].map((x) => ({ model_id: 'kimi-k3-1-pro-abliterated', type_manque: 'cout_absent', ...x })),
];

const CORRECTIONS = {
  'nano-banana-3': 'Mesurer les 4 configurations (1K, 2K, 4K, 8K) via estimate-cost ; vérifier la déclaration de sortie réelle (outputs vide dans la fiche statique) ; ensuite seulement renseigner le coût mesuré et le plafond dans une configuration contrôlée.',
  'nano-banana-3-edit': 'Mesurer les 4 configurations (1K, 2K, 4K, 8K) avec image d’exemple ; vérifier la déclaration de sortie réelle (outputs vide) ; ensuite renseigner le coût mesuré et le plafond.',
  'happywan-prime-spicy-text-to-video': 'Mesurer la grille durée × résolution (2–45 s, 480p–4K, audio on/off) ; compléter le devis vidéo complet (min/défaut/max puis toutes les durées si la relation n’est pas linéaire) ; renseigner credit_pricing, max_cost_usd et crédits dérivés du minimum mesuré.',
  'happywan-prime-reference-to-video': 'Mesurer la grille durée × résolution (2–45 s, 480p–4K, HDR en 4K uniquement) ; compléter le devis vidéo complet ; renseigner credit_pricing, max_cost_usd et crédits dérivés du minimum mesuré.',
  'happywan-prime-extend': 'Réconcilier les bornes déjà mesurées (0,375 USD à 5 s/480p ; 13,50 USD à 45 s/1080p) avec la grille complète 2–45 s et 4K/HDR ; compléter le devis vidéo ; étendre le plafond si 4K/HDR dépasse 13,50 USD. Source MP4/MOV, HDR en 4K uniquement.',
  'kimi-k3-1-pro-abliterated': 'Mesurer les 3 configurations (prompt seul, max_tokens 1024, multimodal image) via estimate-cost ; vérifier le protocole de sortie texte ; renseigner le coût mesuré et le plafond.',
};

const VIDEO_SANS_DEVIS = [
  'happywan-prime-spicy-text-to-video', 'happywan-prime-reference-to-video', 'happywan-prime-extend',
];

/* ------------------------------------------------------------- validation */

const ERREURS = [];
const exiger = (condition, message) => { if (!condition) ERREURS.push(message); };

function normaliserDuree(duree) {
  if (!duree) return { type: 'aucune', min_s: '', max_s: '', defaut_s: '', options: '' };
  if (duree.kind === 'range') {
    return { type: 'plage', min_s: String(duree.min ?? ''), max_s: String(duree.max ?? ''), defaut_s: String(duree.default ?? ''), options: '' };
  }
  if (duree.kind === 'select') {
    return { type: 'liste', min_s: '', max_s: '', defaut_s: String(duree.default ?? ''), options: (duree.options ?? []).join(';') };
  }
  return { type: String(duree.kind ?? ''), min_s: '', max_s: '', defaut_s: String(duree.default ?? ''), options: '' };
}

function detailParametre(param) {
  const morceaux = [`${param.key}:${param.type}${param.required ? '*' : ''}`];
  if (Array.isArray(param.options) && param.options.length) morceaux.push(`options=${param.options.join('|')}`);
  if (param.min !== undefined) morceaux.push(`min=${param.min}`);
  if (param.max !== undefined) morceaux.push(`max=${param.max}`);
  if (param.step !== undefined) morceaux.push(`pas=${param.step}`);
  if (param.default !== undefined) morceaux.push(`defaut=${JSON.stringify(param.default)}`);
  return morceaux.join(' ');
}

const CLES_MEDIA = /^(image_url|images_list|video_url|videos_list|audio_url|audios_list|mask_url|first_frame|last_frame|dataset|lora_list)$/;
const entreesMedia = (fiche) => fiche.params.filter((param) => CLES_MEDIA.test(param.key)).map((param) => `${param.key}${param.required ? '*' : ''}`);

function contraintesDe(fiche) {
  const contraintes = [];
  const video = fiche.params.find((param) => param.key === 'video_url');
  const description = video?.description ?? '';
  const mb = description.match(/under\s+([0-9]+)\s*MB/i);
  const secondes = description.match(/under\s+([0-9]+)\s*(seconds|second|s)\b/i);
  if (mb) contraintes.push(`source vidéo < ${mb[1]} Mo`);
  if (secondes) contraintes.push(`source vidéo < ${secondes[1]} s`);
  if (/\bMP4\b/i.test(description) && /\bMOV\b/i.test(description)) contraintes.push('source MP4 ou MOV');
  if (/^gpt-image-2/.test(fiche.id)) contraintes.push('aspect_ratio=auto impose resolution=1K ; aspect_ratio=1:1 interdit en 4K');
  if (fiche.id === 'happywan-prime-extend' || fiche.id === 'happywan-prime-reference-to-video') contraintes.push('dynamic_range=hdr impose resolution=4K');
  const dataset = fiche.params.find((param) => param.key === 'dataset');
  if (dataset) contraintes.push('dataset = URL HTTPS publique d’une archive ZIP (pas de fichier privé storage://)');
  return contraintes.join(' ; ');
}

function validerConfig(fiche, config) {
  const erreurs = [];
  const params = new Map(fiche.params.map((param) => [param.key, param]));
  for (const cle of fiche.required) {
    if (!(cle in config)) erreurs.push(`champ requis absent: ${cle}`);
  }
  for (const [cle, valeur] of Object.entries(config)) {
    const param = params.get(cle);
    if (!param) { erreurs.push(`champ inconnu: ${cle}`); continue; }
    if (param.type === 'enum') {
      if (!(param.options ?? []).includes(valeur)) erreurs.push(`${cle}=${JSON.stringify(valeur)} hors options`);
    } else if (param.type === 'int' || param.type === 'number') {
      if (typeof valeur !== 'number' || !Number.isFinite(valeur)) erreurs.push(`${cle} non numérique`);
      else {
        if (param.min !== undefined && valeur < param.min) erreurs.push(`${cle}<${param.min}`);
        if (param.max !== undefined && valeur > param.max) erreurs.push(`${cle}>${param.max}`);
      }
    } else if (param.type === 'boolean') {
      if (typeof valeur !== 'boolean') erreurs.push(`${cle} non booléen`);
    } else if (param.type === 'array') {
      if (!Array.isArray(valeur) || valeur.length === 0) erreurs.push(`${cle} doit être un tableau non vide`);
    } else if (typeof valeur !== 'string') {
      erreurs.push(`${cle} doit être une chaîne`);
    }
  }
  if ('duration' in config && fiche.duration) {
    const duree = config.duration;
    if (fiche.duration.kind === 'select') {
      if (!(fiche.duration.options ?? []).includes(duree)) erreurs.push(`duration=${duree} hors options ${JSON.stringify(fiche.duration.options)}`);
    } else if (fiche.duration.kind === 'range') {
      if (duree < fiche.duration.min || duree > fiche.duration.max) erreurs.push(`duration=${duree} hors plage ${fiche.duration.min}-${fiche.duration.max}`);
    }
  }
  if ('duration' in config && !fiche.duration) erreurs.push('duration fournie mais absente de la fiche');
  if (/^gpt-image-2/.test(fiche.id)) {
    if (config.aspect_ratio === 'auto' && config.resolution !== '1K') erreurs.push('gpt-image: aspect auto exige 1K');
    if (config.aspect_ratio === '1:1' && config.resolution === '4K') erreurs.push('gpt-image: 1:1 interdit en 4K');
  }
  if (fiche.id === 'happywan-prime-extend' || fiche.id === 'happywan-prime-reference-to-video') {
    if (config.dynamic_range === 'hdr' && config.resolution !== '4K') erreurs.push('happywan: HDR exige 4K');
  }
  return erreurs;
}

function lignesDevis(fiche, config) {
  const rows = devisParModele.get(fiche.id) ?? [];
  if (rows.length === 0) return [];
  const aResolution = fiche.params.some((param) => param.key === 'resolution');
  if (aResolution && config.resolution !== undefined) {
    const filtrees = rows.filter((row) => row.resolution === config.resolution);
    if (filtrees.length) return filtrees;
  }
  return rows;
}

function attenduDevis(fiche, config) {
  const rows = lignesDevis(fiche, config);
  if (!rows.length) return null;
  const couts = [];
  for (const row of rows) {
    const min = Number(row.cout_min_usd);
    const max = Number(row.cout_max_usd);
    if (!Number.isFinite(min) || !Number.isFinite(max)) continue;
    const dmin = Number(row.duree_min_s || NaN);
    const dmax = Number(row.duree_max_s || NaN);
    const duree = typeof config.duration === 'number' ? config.duration : null;
    if (duree !== null && Number.isFinite(dmin) && duree <= dmin) couts.push({ min, max: min });
    else if (duree !== null && Number.isFinite(dmax) && duree >= dmax) couts.push({ min: max, max });
    else couts.push({ min, max });
  }
  if (!couts.length) return null;
  const min = Math.min(...couts.map((c) => c.min));
  const max = Math.max(...couts.map((c) => c.max));
  return {
    cout_min_usd: arrondi(min), cout_max_usd: arrondi(max),
    credits_min: creditsPour(min), credits_max: creditsPour(max),
    resolution_devis: rows.map((row) => row.resolution).filter(Boolean).join(';'),
    date_devis: rows[0].date_devis ?? '',
    lignes: rows.length,
  };
}

/* -------------------------------------------------------- construction lot */

const modelsLot = PILOTE.map((entree, index) => {
  const fiche = fiches.get(entree.id);
  const pick = selectionById.get(entree.id);
  exiger(Boolean(fiche), `${entree.id}: fiche absente`);
  exiger(Boolean(pick), `${entree.id}: absent de la sélection`);
  if (!fiche || !pick) return null;
  exiger(/^[A-Za-z0-9._~-]{1,160}$/.test(entree.id), `${entree.id}: identifiant fournisseur invalide`);
  exiger(fiche.required.every((cle) => fiche.params.some((param) => param.key === cle)), `${entree.id}: champ requis absent des paramètres`);
  exiger(fiche.params.every((param) => param.key in entree.config || !fiche.required.includes(param.key)), `${entree.id}: paramètre requis non fourni dans la config`);
  const erreursConfig = validerConfig(fiche, entree.config);
  exiger(erreursConfig.length === 0, `${entree.id}: config invalide → ${erreursConfig.join(', ')}`);
  exiger(Array.isArray(fiche.outputs) && fiche.outputs.length > 0, `${entree.id}: sortie statique vide`);
  exiger(pick.category === entree.categorie, `${entree.id}: catégorie sélection ${pick.category} ≠ ${entree.categorie}`);
  const prix = muapiById.get(entree.id);
  const grille = grilleById.get(entree.id);
  exiger(Boolean(prix), `${entree.id}: prix public absent de l’instantané`);
  exiger(Boolean(grille), `${entree.id}: grille marge 50 % absente`);
  if (prix && grille) {
    const attendus = creditsPour(Number(prix.prix_usd));
    exiger(Number(grille.credits) === attendus, `${entree.id}: grille ${grille.credits} ≠ formule ${attendus}`);
  }
  const attendu = attenduDevis(fiche, entree.config);
  exiger(Boolean(attendu), `${entree.id}: aucun devis attendu exploitable`);
  const duree = normaliserDuree(fiche.duration);
  const alerteEcart = attendu && grille && Number(grille.credits) !== attendu.credits_min
    ? `Écart d’instantané : grille publique ${grille.credits} crédit(s) contre devis mesuré ${attendu.credits_min}–${attendu.credits_max} crédit(s). Le devis serveur fait foi.`
    : '';
  return {
    ordre: index + 1,
    id: entree.id,
    nom: fiche.name,
    categorie: entree.categorie,
    categorie_fournisseur: fiche.category,
    role: entree.role,
    statut_selection: pick.status,
    identifiant_valide: true,
    endpoint_estime: `/api/v1/models/${entree.id}/estimate-cost`,
    entrees_requises: fiche.required,
    entrees_media: entreesMedia(fiche),
    sortie_fiche: fiche.outputs,
    sortie_attendue: entree.sortie_attendue,
    duree,
    contraintes: contraintesDe(fiche),
    config_test: entree.config,
    dependances: entree.dependances,
    prix_public_usd: arrondi(Number(prix.prix_usd)),
    grille_credits_indicative: Number(grille.credits),
    devis_attendu: attendu,
    alerte_ecart: alerteEcart || null,
    note: entree.note,
    verification: { statut: 'non_verifie', preuve_reelle: false, verification_requise: 'validation administrateur payante + sortie réelle' },
  };
}).filter(Boolean);

const categoriesCouvertes = new Set(modelsLot.map((m) => m.categorie));
const categoriesAttendues = taxonomy.map((entry) => entry.id);
const categoriesManquantes = categoriesAttendues.filter((id) => !categoriesCouvertes.has(id));
exiger(modelsLot.length >= 12 && modelsLot.length <= 15, `lot de ${modelsLot.length} modèles (attendu 12 à 15)`);
exiger(new Set(modelsLot.map((m) => m.id)).size === modelsLot.length, 'identifiants en double dans le lot');
exiger(categoriesManquantes.length === 0, `catégories non couvertes : ${categoriesManquantes.join(', ')}`);
const sixSansInstantane = selection.models.filter((pick) => !muapiById.has(pick.id)).map((pick) => pick.id).sort();
exiger(sixSansInstantane.length === 6, `six modèles sans instantané attendus, trouvés ${sixSansInstantane.length}`);
for (const modele of sixSansInstantane) {
  exiger(!modelsLot.some((m) => m.id === modele), `${modele} ne doit pas être dans le lot pilote tant que son coût n’est pas mesuré`);
}
const videoSansDevis = selection.models.filter((pick) => ['video-generation', 'video-from-image', 'video-editing', 'lipsync-avatar'].includes(pick.category) && (devisParModele.get(pick.id) ?? []).length === 0).map((pick) => pick.id).sort();
exiger(videoSansDevis.length === 3 && VIDEO_SANS_DEVIS.every((id) => videoSansDevis.includes(id)), `3 modèles vidéo sans devis attendus : ${videoSansDevis.join(', ')}`);

/* --------------------------------------------------------- plan de mesure */

const planLignes = PLAN_MESURE.map((ligne) => {
  const fiche = fiches.get(ligne.model_id);
  exiger(Boolean(fiche), `plan: fiche absente pour ${ligne.model_id}`);
  if (!fiche) return null;
  const erreurs = validerConfig(fiche, ligne.config);
  exiger(erreurs.length === 0, `plan ${ligne.model_id}/${ligne.id}: ${erreurs.join(', ')}`);
  const variables = Object.keys(ligne.config).filter((cle) => !['prompt', 'images_list', 'video_url', 'image_url', 'audio_url'].includes(cle)).join(';') || 'prompt/media';
  return {
    model_id: ligne.model_id,
    categorie: selectionById.get(ligne.model_id)?.category ?? '',
    type_manque: ligne.type_manque,
    configuration_id: ligne.id,
    configuration_json: JSON.stringify(ligne.config),
    parametres_variables: variables,
    couverture: ligne.couverture,
    source_existante: mesuresEtendues.get(ligne.model_id)
      ? `bornes ${mesuresEtendues.get(ligne.model_id).min_usd}–${mesuresEtendues.get(ligne.model_id).max_usd} USD (${mesuresEtendues.get(ligne.model_id).source})`
      : 'aucune mesure existante',
    action_attendue: 'estimate-cost uniquement ; aucune génération ; aucun crédit ; appliquer la correction seulement après revue des mesures réelles',
    statut_mesure: mesuresEtendues.has(ligne.model_id) ? 'partiel_a_completer' : 'a_mesurer',
  };
}).filter(Boolean);

for (const modele of sixSansInstantane) {
  const lignes = planLignes.filter((ligne) => ligne.model_id === modele);
  exiger(lignes.length >= 3, `plan incomplet pour ${modele}`);
}

const manquantsLignes = sixSansInstantane.map((id) => {
  const fiche = fiches.get(id);
  const pick = selectionById.get(id);
  const lignes = planLignes.filter((ligne) => ligne.model_id === id);
  const video = VIDEO_SANS_DEVIS.includes(id);
  const mesure = mesuresEtendues.get(id);
  return {
    model_id: id,
    categorie: pick?.category ?? '',
    prix_public_csv: 'non publié',
    grille_credits: '',
    devis_lignes: String((devisParModele.get(id) ?? []).length),
    mesure_existante_usd: mesure ? `${mesure.min_usd}–${mesure.max_usd}` : 'aucune',
    source_mesure_existante: mesure?.source ?? '',
    devis_video_complet: video ? 'non' : 'sans objet',
    sortie_statique: (fiche?.outputs ?? []).length ? (fiche.outputs ?? []).join(';') : 'VIDE',
    manque: video ? 'coût absent + devis vidéo incomplet' : 'coût absent',
    configurations_plan: String(lignes.length),
    correction_preparee: CORRECTIONS[id] ?? '',
    statut_mesure: mesure ? 'partiel_a_completer' : 'a_mesurer',
  };
});

/* ---------------------------------------------------------- matrice Extend */

const extendLignes = EXTEND_SELECTIONNES.map((id) => {
  const fiche = fiches.get(id);
  const pick = selectionById.get(id);
  exiger(Boolean(fiche), `Extend ${id}: fiche absente`);
  exiger(Boolean(pick) && pick.category === 'video-editing', `Extend ${id}: absent de video-editing`);
  if (!fiche) return null;
  const capacite = preuvesCapacites.get(id);
  exiger(Boolean(capacite), `Extend ${id}: preuve de capacité absente`);
  exiger(capacite?.extension_kind === 'continuation', `Extend ${id}: type de capacité inattendu`);
  exiger((capacite?.video_fields ?? []).includes('video_url'), `Extend ${id}: video_url absent de la preuve`);
  const description = fiche.params.find((param) => param.key === 'video_url')?.description ?? '';
  const mb = description.match(/under\s+([0-9]+)\s*MB/i);
  const secondes = description.match(/under\s+([0-9]+)\s*(seconds|second|s)\b/i);
  const mimes = /\bMP4\b/i.test(description) && /\bMOV\b/i.test(description) ? 'video/mp4;video/quicktime' : '';
  const duree = fiche.duration;
  const min = duree?.kind === 'range' ? duree.min : Math.min(...(duree?.options ?? [Infinity]));
  const max = duree?.kind === 'range' ? duree.max : Math.max(...(duree?.options ?? [-Infinity]));
  const extension5Valide = Number.isFinite(min) && Number.isFinite(max) && 5 >= min && 5 <= max;
  exiger(extension5Valide, `Extend ${id}: 5 s hors bornes (${min}–${max})`);
  const prix = muapiById.get(id);
  const grille = grilleById.get(id);
  const rows = devisParModele.get(id) ?? [];
  const couts = rows.map((row) => [Number(row.cout_min_usd), Number(row.cout_max_usd)]).filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b));
  const mesure = mesuresEtendues.get(id);
  const compatible = 'oui';
  const conditions = [
    'source pilote : seedance-pro-t2v-fast 5 s, 480p, MP4 attendu',
    mb ? `taille réelle < ${mb[1]} Mo à confirmer sur le fichier généré` : '',
    secondes ? `durée source ${secondes[1]} s : 5 s < ${secondes[1]} s` : '',
    mimes ? 'source MP4 ou MOV requise' : '',
    'extension 5 s dans les bornes',
  ].filter(Boolean).join(' ; ');
  return {
    model_id: id,
    nom: fiche.name,
    jeu_pilote: id === 'flux-3-video-extend' ? 'oui' : 'non',
    preuve_capacite: capacite?.source ?? '',
    observe_le: capacite?.observe_le ?? '',
    extension_kind: capacite?.extension_kind ?? '',
    video_fields: (capacite?.video_fields ?? []).join(';'),
    prompt_field: capacite?.prompt_field ?? '',
    duration_field: capacite?.duration_field ?? '',
    last_frame_fields: (capacite?.last_frame_fields ?? []).join(';'),
    duree_min_s: String(min),
    duree_max_s: String(max),
    duree_defaut_s: String(duree?.default ?? ''),
    duree_options: duree?.kind === 'select' ? (duree.options ?? []).join(';') : '',
    source_contraintes_fiche: description,
    source_max_mo: mb ? mb[1] : '',
    source_max_s: secondes ? secondes[1] : '',
    source_mimes: mimes,
    compatible_source_pilote: compatible,
    conditions_pilote: conditions,
    prix_public_usd: prix ? arrondi(Number(prix.prix_usd)) : 'non publié',
    grille_credits: grille?.credits ?? '',
    devis_lignes: String(rows.length),
    cout_devis_min_usd: couts.length ? arrondi(Math.min(...couts.map((c) => c[0]))) : '',
    cout_devis_max_usd: couts.length ? arrondi(Math.max(...couts.map((c) => c[1]))) : '',
    mesure_existante_usd: mesure ? `${mesure.min_usd}–${mesure.max_usd}` : '',
    sortie_statique: (fiche.outputs ?? []).length ? fiche.outputs.join(';') : 'VIDE',
    note: [
      (fiche.outputs ?? []).length === 0 ? 'Sortie statique vide : déclaration de sortie à vérifier avant activation.' : '',
      !prix ? 'Coût absent de l’instantané : plan de mesure requis avant devis.' : '',
      id === 'flux-3-video-extend' ? 'Seul Extend du lot pilote ; source < 50 Mo, < 15 s ; format non contraint par la fiche.' : '',
    ].filter(Boolean).join(' '),
  };
}).filter(Boolean);

const extendSansPreuve = EXTEND_SELECTIONNES.filter((id) => !preuvesCapacites.has(id));
exiger(extendSansPreuve.length === 0, `preuves Extend manquantes : ${extendSansPreuve.join(', ')}`);
exiger(extendLignes.filter((ligne) => ligne.jeu_pilote === 'oui').length === 1, 'un seul Extend doit être dans le lot pilote');

/* ------------------------------------------------------ totaux attendus */

const totalMin = modelsLot.reduce((somme, m) => somme + (m.devis_attendu?.credits_min ?? 0), 0);
const totalMax = modelsLot.reduce((somme, m) => somme + (m.devis_attendu?.credits_max ?? 0), 0);
const coutMin = arrondi(modelsLot.reduce((somme, m) => somme + (m.devis_attendu?.cout_min_usd ?? 0), 0));
const coutMax = arrondi(modelsLot.reduce((somme, m) => somme + (m.devis_attendu?.cout_max_usd ?? 0), 0));

/* --------------------------------------------------------------- fichiers */

const lot = {
  phase: '3.5',
  date_preparation: DATE_PREPARATION,
  base_commit: BASE_COMMIT,
  statut: 'prepare_non_verifie',
  avertissement: LISEZ_MOI,
  restrictions: [
    'aucun déploiement', 'aucune migration appliquée', 'aucune génération fournisseur payante',
    'aucun débit de crédits', 'aucune fusion', 'aucune valeur de secret dans les livrables',
  ],
  hypothese_source_video: {
    modele: 'seedance-pro-t2v-fast', duree_s: 5, resolution: '480p', aspect_ratio: '16:9',
    mime_attendu: 'video/mp4', limite_flux3_octets: 50 * 1024 * 1024,
    limite_flux3_duree_s: 15,
  },
  couverture: {
    modele_count: modelsLot.length,
    categories_couvertes: [...categoriesCouvertes].sort(),
    categories_attendues: categoriesAttendues,
    extend_dans_le_lot: ['flux-3-video-extend'],
  },
  totaux_attendus: {
    credits_min: totalMin, credits_max: totalMax,
    cout_usd_min: coutMin, cout_usd_max: coutMax,
    base: 'devis-complets-863-modeles.csv (instantané 2026-12-07) ; le devis serveur fait foi',
    note: 'Somme des 15 configurations uniques du lot, hors renouvellement ou test supplémentaire.',
  },
  modeles: modelsLot,
  couts_manquants: manquantsLignes,
  devis_video_incomplets: VIDEO_SANS_DEVIS.map((id) => ({
    model_id: id,
    categorie: selectionById.get(id)?.category ?? '',
    devis_lignes: (devisParModele.get(id) ?? []).length,
    configurations_plan: planLignes.filter((ligne) => ligne.model_id === id).length,
    mesure_existante_usd: mesuresEtendues.has(id) ? `${mesuresEtendues.get(id).min_usd}–${mesuresEtendues.get(id).max_usd}` : 'aucune',
    correction_preparee: CORRECTIONS[id],
  })),
  extend: {
    source: 'livrables/N-extension-capabilities-2026-12-09.sql',
    preuves: extendLignes.length,
    matrice: extendLignes,
  },
  plan_mesure_couts: planLignes,
};

const matriceParametres = csv(
  [
    'ordre', 'model_id', 'nom', 'categorie', 'categorie_fournisseur', 'role', 'parametres_requis',
    'parametres_optionnels', 'parametres_detail', 'duree_type', 'duree_min_s', 'duree_max_s',
    'duree_defaut_s', 'duree_options', 'entrees_media', 'sortie_fiche', 'contraintes',
    'config_test_json', 'devis_attendu_usd_min', 'devis_attendu_usd_max', 'credits_attendus_min',
    'credits_attendus_max', 'grille_credits_indicative', 'base_devis', 'alertes',
  ],
  modelsLot.map((m) => {
    const fiche = fiches.get(m.id);
    return {
      ordre: m.ordre, model_id: m.id, nom: m.nom, categorie: m.categorie,
      categorie_fournisseur: m.categorie_fournisseur, role: m.role,
      parametres_requis: m.entrees_requises.join(';'),
      parametres_optionnels: fiche.params.filter((p) => !p.required).map((p) => p.key).join(';'),
      parametres_detail: fiche.params.map(detailParametre).join(' | '),
      duree_type: m.duree.type,
      duree_min_s: m.duree.min_s,
      duree_max_s: m.duree.max_s,
      duree_defaut_s: m.duree.defaut_s,
      duree_options: m.duree.options,
      entrees_media: m.entrees_media.join(';'),
      sortie_fiche: m.sortie_fiche.join(';'),
      contraintes: m.contraintes,
      config_test_json: JSON.stringify(m.config_test),
      devis_attendu_usd_min: m.devis_attendu?.cout_min_usd,
      devis_attendu_usd_max: m.devis_attendu?.cout_max_usd,
      credits_attendus_min: m.devis_attendu?.credits_min,
      credits_attendus_max: m.devis_attendu?.credits_max,
      grille_credits_indicative: m.grille_credits_indicative,
      base_devis: `devis-complets-863-modeles.csv (${m.devis_attendu?.date_devis ?? 'date inconnue'})`,
      alertes: m.alerte_ecart ?? '',
    };
  }),
);

const matriceExtend = csv(
  [
    'model_id', 'nom', 'jeu_pilote', 'preuve_capacite', 'observe_le', 'extension_kind',
    'video_fields', 'prompt_field', 'duration_field', 'last_frame_fields', 'duree_min_s',
    'duree_max_s', 'duree_defaut_s', 'duree_options', 'source_contraintes_fiche', 'source_max_mo',
    'source_max_s', 'source_mimes', 'compatible_source_pilote', 'conditions_pilote',
    'prix_public_usd', 'grille_credits', 'devis_lignes', 'cout_devis_min_usd', 'cout_devis_max_usd',
    'mesure_existante_usd', 'sortie_statique', 'note',
  ],
  extendLignes,
);

const coutsManquants = csv(
  [
    'model_id', 'categorie', 'prix_public_csv', 'grille_credits', 'devis_lignes',
    'mesure_existante_usd', 'source_mesure_existante', 'devis_video_complet', 'sortie_statique',
    'manque', 'configurations_plan', 'correction_preparee', 'statut_mesure',
  ],
  manquantsLignes,
);

const planCsv = csv(
  [
    'model_id', 'categorie', 'type_manque', 'configuration_id', 'configuration_json',
    'parametres_variables', 'couverture', 'source_existante', 'action_attendue', 'statut_mesure',
  ],
  planLignes,
);

const rapportCsv = csv(
  [
    'ordre', 'model_id', 'categorie', 'role', 'dependances', 'config_test_json',
    'sortie_attendue', 'devis_attendu_usd_min', 'devis_attendu_usd_max', 'credits_attendus_min',
    'credits_attendus_max', 'grille_credits_indicative', 'statut_avant', 'verification_attendue_apres',
    'resultat_observe', 'job_id', 'observe_le', 'statut_job_observe', 'cout_reel_usd',
    'credits_reels', 'credits_restaures', 'sortie_observee', 'operational_observe', 'ecart_constate',
    'decision',
  ],
  modelsLot.map((m) => ({
    ordre: m.ordre, model_id: m.id, categorie: m.categorie, role: m.role,
    dependances: m.dependances.map((d) => `${d.champ}←${d.modele_source ?? d.type}`).join(';'),
    config_test_json: JSON.stringify(m.config_test),
    sortie_attendue: m.sortie_attendue,
    devis_attendu_usd_min: m.devis_attendu?.cout_min_usd,
    devis_attendu_usd_max: m.devis_attendu?.cout_max_usd,
    credits_attendus_min: m.devis_attendu?.credits_min,
    credits_attendus_max: m.devis_attendu?.credits_max,
    grille_credits_indicative: m.grille_credits_indicative,
    statut_avant: 'verification ; validation payante requise (PAID_VALIDATION_PENDING attendu, blockers réels à relever)',
    verification_attendue_apres: 'job succeeded + sortie réelle non vide + verified_at empreinte écrite par admin_validation_verify',
    resultat_observe: '', job_id: '', observe_le: '', statut_job_observe: '', cout_reel_usd: '',
    credits_reels: '', credits_restaures: '', sortie_observee: '', operational_observe: '',
    ecart_constate: '', decision: '',
  })),
);

const FICHIERS = [
  ['livrables/pilote-3.5/lot-pilote.json', JSON.stringify(lot, null, 2) + '\n'],
  ['livrables/pilote-3.5/matrice-parametres.csv', matriceParametres],
  ['livrables/pilote-3.5/matrice-extend.csv', matriceExtend],
  ['livrables/pilote-3.5/couts-manquants.csv', coutsManquants],
  ['livrables/pilote-3.5/plan-mesure-couts.csv', planCsv],
  ['livrables/pilote-3.5/rapport-resultats-attendu.csv', rapportCsv],
];

/* ---------------------------------------------------------------- exécution */

const modeEcriture = process.argv.includes('--ecrire');

if (ERREURS.length) {
  console.error('✗ Validation du lot pilote en échec :');
  for (const erreur of ERREURS) console.error(`  - ${erreur}`);
  process.exit(1);
}

if (modeEcriture) {
  mkdirSync(OUT, { recursive: true });
  for (const [chemin, contenu] of FICHIERS) writeFileSync(join(ROOT, chemin), contenu);
  console.log(`✓ ${FICHIERS.length} livrable(s) écrit(s) dans livrables/pilote-3.5/`);
} else {
  let ecarts = 0;
  for (const [chemin, contenu] of FICHIERS) {
    if (!existsSync(join(ROOT, chemin))) { console.error(`✗ absent : ${chemin}`); ecarts += 1; continue; }
    if (read(chemin) !== contenu) { console.error(`✗ divergent : ${chemin}`); ecarts += 1; }
  }
  if (ecarts) {
    console.error(`${ecarts} livrable(s) absent(s) ou divergent(s) : relancer --ecrire.`);
    process.exit(1);
  }
  console.log(`✓ ${FICHIERS.length} livrable(s) vérifié(s) dans livrables/pilote-3.5/`);
}

console.log(JSON.stringify({
  mode: modeEcriture ? 'ecriture' : 'verification',
  modeles: modelsLot.length,
  categories: categoriesCouvertes.size,
  credits_attendus: `${totalMin}–${totalMax}`,
  cout_attendu_usd: `${coutMin}–${coutMax}`,
  couts_manquants: manquantsLignes.length,
  devis_video_incomplets: VIDEO_SANS_DEVIS.length,
  plan_configurations: planLignes.length,
  extend_preuves: extendLignes.length,
  aucun_appel_reseau: true,
  aucune_generation: true,
  aucun_debit: true,
}, null, 2));
