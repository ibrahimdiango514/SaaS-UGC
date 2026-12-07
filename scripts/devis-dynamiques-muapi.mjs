#!/usr/bin/env node
/**
 * Tarification dynamique MuAPI — régime, durées réelles, devis réels.
 *
 * Corrige le compte de l'étape 1 et prépare la tarification à la seconde :
 *
 *   1. Inventaire des 863 modèles à tarification dynamique :
 *        - régime « par seconde » quand la fiche déclare un champ de durée ;
 *        - régime « forfait » quand aucun champ de durée n'est facturé
 *          (seules la résolution, la qualité ou le nombre d'images varient) ;
 *        - régime « forfait sans paramètre » quand aucun champ de prix n'est
 *          déclaré du tout.
 *      La durée minimale, maximale et le pas sont LUS dans la fiche MuAPI,
 *      jamais supposés (aucun 30 s codé en dur).
 *
 *   2. Échantillon de 20 modèles : devis réels sur
 *        POST https://api.muapi.ai/api/v1/models/{nom}/estimate-cost
 *      aux bornes de durée et à une durée intermédiaire, pour chaque
 *      résolution acceptée. Aucune génération n'est lancée.
 *
 * Aucun secret n'est requis : l'endpoint de devis est public (documenté
 * « Estimating is free and generates nothing »). Aucune clé n'est lue, écrite
 * ni journalisée par ce script. Aucune valeur n'est écrite en base.
 *
 * Formule de crédits (identique à la grille validée à 60 %) :
 *   coût par crédit USD = (1 − 0,60) × 100 ÷ 620 = 0,0645161290…
 *   crédits = plafond((coût USD + 0,01) ÷ coût par crédit USD), minimum 1.
 *
 * Usage :
 *   node scripts/devis-dynamiques-muapi.mjs --inventaire
 *   node scripts/devis-dynamiques-muapi.mjs --echantillon
 *   node scripts/devis-dynamiques-muapi.mjs --verifier
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MUAPI = 'https://api.muapi.ai';

const FICHIER_CREDITS = join(ROOT, 'preuves/credits-modeles-marge60.csv');
const FICHIER_CATALOGUE = join(ROOT, 'public/catalogue/sorahnex-studio.json');

const SORTIE_REGIME = join(ROOT, 'preuves/dynamiques-regime-modeles.csv');
const SORTIE_RESUME = join(ROOT, 'preuves/dynamiques-durees-resume.csv');
const SORTIE_SOUS_30 = join(ROOT, 'preuves/dynamiques-max-sous-30s.csv');
const SORTIE_DEVIS = join(ROOT, 'preuves/devis-echantillon-20.csv');
const SORTIE_DEVIS_MODELES = join(ROOT, 'preuves/devis-echantillon-20-modeles.csv');

const MARGE = 0.6;
const VALEUR_CREDIT_XOF = 100;
const USD_XOF = 620;
const FRAIS_FIXES_USD = 0.01;
const COUT_PAR_CREDIT_USD = ((1 - MARGE) * VALEUR_CREDIT_XOF) / USD_XOF;

const INVENTAIRE = process.argv.includes('--inventaire');
const ECHANTILLON = process.argv.includes('--echantillon');
const VERIFIER = process.argv.includes('--verifier');

/* ------------------------------------------------------------------ outils */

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

function lireCsv(chemin) {
  if (!existsSync(chemin)) {
    console.error(`✗ fichier absent : ${relative(ROOT, chemin)}`);
    process.exit(1);
  }
  const lignes = readFileSync(chemin, 'utf8').split(/\r?\n/).filter((ligne) => ligne.trim() !== '');
  const entete = decouper(lignes[0] ?? '');
  return lignes.slice(1).map((ligne) => {
    const cellules = decouper(ligne);
    return Object.fromEntries(entete.map((colonne, index) => [colonne, cellules[index] ?? '']));
  });
}

function ecrireCsv(chemin, colonnes, rangees) {
  const contenu = [colonnes.join(','), ...rangees.map((rangee) => colonnes.map((colonne) => cellule(rangee[colonne])).join(','))].join('\n');
  writeFileSync(chemin, `${contenu}\n`);
  console.log(`✓ ${relative(ROOT, chemin)} — ${rangees.length} ligne(s)`);
}

const plafond = (valeur) => Math.ceil(valeur - 1e-9);

/** Crédits d'une génération : frais fixes de 0,01 USD inclus (grille validée). */
function creditsGeneration(coutUsd) {
  return Math.max(1, plafond((coutUsd + FRAIS_FIXES_USD) / COUT_PAR_CREDIT_USD));
}

/** Crédits du seul coût, sans frais fixes (base du « crédit par seconde »). */
function creditsCoutPur(coutUsd) {
  return Math.max(1, plafond(coutUsd / COUT_PAR_CREDIT_USD));
}

const arrondi = (valeur, decimales = 6) => Math.round(valeur * 10 ** decimales) / 10 ** decimales;
const nombre = (valeur) => (valeur === null || valeur === undefined || Number.isNaN(valeur) ? '' : String(arrondi(valeur, 6)));

async function requete(url, options = {}, essais = 3) {
  let derniere = null;
  for (let essai = 1; essai <= essais; essai += 1) {
    try {
      const reponse = await fetch(url, { ...options, signal: AbortSignal.timeout(25000) });
      const texte = await reponse.text();
      let donnees = null;
      try { donnees = texte ? JSON.parse(texte) : null; } catch { donnees = null; }
      if (reponse.ok) return { ok: true, status: reponse.status, donnees, texte };
      derniere = { ok: false, status: reponse.status, donnees, texte };
      if (reponse.status !== 429 && reponse.status < 500) return derniere;
      await new Promise((suite) => setTimeout(suite, 600 * essai));
    } catch (erreur) {
      derniere = { ok: false, status: 0, donnees: null, texte: erreur instanceof Error ? erreur.message : String(erreur) };
      await new Promise((suite) => setTimeout(suite, 600 * essai));
    }
  }
  return derniere;
}

/* ------------------------------------------------------------- fiche MuAPI */

/** Normalise un champ de schéma MuAPI (min/max, minValue/maxValue, enum). */
function lireChamp(propriete) {
  if (!propriete || typeof propriete !== 'object') return null;
  const options = Array.isArray(propriete.enum) ? propriete.enum.map((valeur) => String(valeur)) : [];
  const min = propriete.minValue ?? propriete.minimum ?? propriete.min ?? null;
  const max = propriete.maxValue ?? propriete.maximum ?? propriete.max ?? null;
  const pas = propriete.step ?? propriete.multipleOf ?? null;
  const type = options.length ? 'liste' : (min !== null && max !== null ? 'plage' : 'libre');
  return { options, min, max, pas, type, defaut: propriete.default ?? null };
}

/** Durée : lue dans la fiche live, sinon dans la fiche en cache. Jamais supposée. */
function specDuree(live, cachee) {
  const direct = lireChamp(live?.input_schema?.schemas?.input_data?.properties?.duration);
  if (direct && (direct.type === 'plage' || direct.options.length >= 2)) return { ...direct, source: 'fiche live' };
  if (cachee?.duration) {
    const d = cachee.duration;
    const options = Array.isArray(d.options) ? d.options.map((valeur) => String(valeur)) : [];
    const min = d.min ?? null;
    const max = d.max ?? null;
    return {
      options, min, max, pas: d.step ?? null, defaut: d.default ?? null,
      type: options.length ? 'liste' : (min !== null && max !== null ? 'plage' : 'libre'),
      source: 'catalogue du 2026-12-03',
    };
  }
  if (direct) return { ...direct, source: 'fiche live' };
  return null;
}

function specResolution(live, cachee) {
  const props = live?.input_schema?.schemas?.input_data?.properties ?? {};
  for (const cle of ['resolution', 'quality']) {
    const champ = lireChamp(props[cle]);
    if (champ && champ.options.length) return { champ: cle, options: champ.options };
  }
  if (cachee) {
    for (const cle of ['resolution', 'quality']) {
      const parametre = (cachee.params ?? []).find((p) => p.key === cle);
      const options = (parametre?.options ?? []).map((valeur) => String(valeur));
      if (options.length) return { champ: cle, options };
    }
  }
  return { champ: '', options: [] };
}

function dureesADevider(spec) {
  if (!spec) return [];
  if (spec.type === 'liste') {
    const options = [...new Set(spec.options.map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
    if (options.length <= 1) return options;
    if (options.length === 2) return options;
    const milieu = options[Math.floor(options.length / 2)];
    return [...new Set([options[0], milieu, options[options.length - 1]])].sort((a, b) => a - b);
  }
  const min = Number(spec.min);
  const max = Number(spec.max);
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  const pas = Number(spec.pas);
  const milieuBrut = min + (max - min) / 2;
  const milieu = Number.isFinite(pas) && pas > 0
    ? Math.min(max, min + Math.round((milieuBrut - min) / pas) * pas)
    : Math.round(milieuBrut);
  return [...new Set([min, milieu, max])].sort((a, b) => a - b);
}

/** Charge utile de devis : valeurs facturées + médias factices (jamais générés). */
function chargeDevis(live, duree, resolution) {
  const requis = live?.required_fields ?? [];
  const corps = { prompt: 'a cat walking in the rain, cinematic' };
  for (const champ of requis) {
    const cle = String(champ).toLowerCase();
    if (cle === 'prompt') continue;
    if (cle.includes('audio')) corps[champ] = 'https://example.com/placeholder.mp3';
    else if (cle.includes('video')) corps[champ] = 'https://example.com/placeholder.mp4';
    else if (cle.includes('images') || cle === 'images_list') corps[champ] = ['https://example.com/placeholder.jpg'];
    else if (cle.includes('image')) corps[champ] = 'https://example.com/placeholder.jpg';
  }
  if (duree !== null && duree !== undefined) corps.duration = duree;
  if (resolution) corps.resolution = resolution;
  return corps;
}

async function devis(nom, corps) {
  const reponse = await requete(`${MUAPI}/api/v1/models/${encodeURIComponent(nom)}/estimate-cost`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(corps),
  });
  const donnees = reponse.donnees ?? {};
  const cout = Number(donnees.cost ?? donnees.cost_usd ?? donnees.estimated_cost);
  return {
    ok: reponse.ok && Number.isFinite(cout) && cout > 0,
    status: reponse.status,
    cout: Number.isFinite(cout) ? cout : null,
    devise: donnees.currency ?? '',
    erreur: reponse.ok ? (Number.isFinite(cout) ? '' : 'coût absent') : JSON.stringify(donnees?.detail ?? reponse.texte ?? '').slice(0, 160),
  };
}

/** Valeur par défaut d'un champ de schéma, utilisée seulement pour débloquer un devis. */
function valeurParDefaut(propriete) {
  if (!propriete) return undefined;
  if (propriete.default !== undefined && propriete.default !== null) return propriete.default;
  if (Array.isArray(propriete.enum) && propriete.enum.length) return propriete.enum[0];
  const type = String(propriete.type ?? '').toLowerCase();
  if (type === 'boolean' || type === 'bool') return false;
  if (propriete.minValue !== undefined) return propriete.minValue;
  if (propriete.minimum !== undefined) return propriete.minimum;
  if (type === 'int' || type === 'integer' || type === 'number' || type === 'float') return 1;
  return undefined;
}

/**
 * Devis avec réparation : MuAPI exige que TOUS les champs qui pèsent sur le prix
 * soient présents (`COST_CALC_FAILED` nomme le champ manquant). On complète ce
 * champ avec la valeur par défaut de la fiche, jamais avec une valeur inventée.
 */
async function devisComplet(nom, corps, live) {
  let charge = { ...corps };
  const completes = [];
  for (let essai = 0; essai < 4; essai += 1) {
    const resultat = await devis(nom, charge);
    if (resultat.ok) return { ...resultat, charge, completes };
    const manquant = /'([a-zA-Z0-9_]+)'/.exec(resultat.erreur)?.[1];
    if (!manquant || Object.prototype.hasOwnProperty.call(charge, manquant)) return { ...resultat, charge, completes };
    const propriete = live?.input_schema?.schemas?.input_data?.properties?.[manquant];
    const valeur = valeurParDefaut(propriete);
    if (valeur === undefined) return { ...resultat, charge, completes };
    charge = { ...charge, [manquant]: valeur };
    completes.push(`${manquant}=${JSON.stringify(valeur)}`);
  }
  return { ok: false, status: 0, cout: null, devise: '', erreur: 'réparation épuisée', charge, completes };
}

/* --------------------------------------------------------------- inventaire */

function chargerEntrees() {
  const credits = lireCsv(FICHIER_CREDITS);
  const fiches = new Map(JSON.parse(readFileSync(FICHIER_CATALOGUE, 'utf8')).models.map((modele) => [modele.id, modele]));
  return { credits, fiches };
}

async function inventaire() {
  const { credits, fiches } = chargerEntrees();
  const dynamiques = credits.filter((rangee) => rangee.tarification_dynamique === 'oui');
  if (dynamiques.length !== 863) {
    console.error(`✗ 863 modèles dynamiques attendus, ${dynamiques.length} lus`);
    process.exit(1);
  }

  const liste = await requete(`${MUAPI}/api/v1/models`);
  if (!liste.ok) {
    console.error(`✗ catalogue MuAPI illisible (HTTP ${liste.status})`);
    process.exit(1);
  }
  const live = new Map((liste.donnees?.models ?? []).map((modele) => [modele.name, modele]));
  console.log(`· catalogue live MuAPI : ${live.size} modèles, ${(liste.donnees?.models ?? []).filter((m) => m.dynamic_pricing).length} dynamiques`);

  const rangees = [];
  const absentsLive = [];
  for (const rangee of dynamiques) {
    const fiche = fiches.get(rangee.modele) ?? null;
    const modeleLive = live.get(rangee.modele) ?? null;
    if (!modeleLive) absentsLive.push(rangee.modele);

    const duree = specDuree(modeleLive, fiche);
    const resolution = specResolution(modeleLive, fiche);
    // Extension de vidéo : nom « …-extend » dans une catégorie vidéo, ou champ
    // d'extension explicite. Les options texte (`prompt_extend`) sont exclues.
    const extension = (/extend/i.test(rangee.modele) && /video/i.test(rangee.categorie))
      || (fiche?.params ?? []).some((parametre) => /^extend(_times)?$/i.test(parametre.key));
    const champsPrix = (rangee.champs_de_prix ?? '').split(';').map((champ) => champ.trim()).filter(Boolean);

    let regime = 'forfait sans paramètre';
    if (duree) regime = 'par seconde';
    else if (champsPrix.length) regime = 'forfait';

    rangees.push({
      modele: rangee.modele,
      nom: rangee.nom,
      categorie: rangee.categorie,
      regime,
      champ_duree: duree ? 'duration' : '',
      type_duree: duree?.type ?? '',
      duree_min_s: duree?.type === 'liste' ? Math.min(...duree.options.map(Number)) : (duree?.min ?? ''),
      duree_max_s: duree?.type === 'liste' ? Math.max(...duree.options.map(Number)) : (duree?.max ?? ''),
      pas_s: duree?.pas ?? '',
      durees_proposees: duree?.type === 'liste' ? duree.options.join(' ; ') : '',
      champ_resolution: resolution.champ,
      resolutions: resolution.options.join(' ; '),
      extension: extension ? 'oui' : 'non',
      champs_de_prix: champsPrix.join('; '),
      prix_base_usd: rangee.prix_base_usd,
      credits_par_generation: rangee.credits_par_generation,
      statut_credits: rangee.statut_credits,
      source_duree: duree?.source ?? '',
      note: duree
        ? 'Durée lue dans la fiche MuAPI ; coût par seconde à établir par devis (échantillon de 20 en cours).'
        : champsPrix.length
          ? `Aucun champ de durée facturé (${champsPrix.join(', ')}) : crédit forfaitaire, pas de crédit par seconde.`
          : 'Aucun champ de prix déclaré dans la fiche : crédit forfaitaire de base, pas de crédit par seconde.',
    });
  }

  rangees.sort((a, b) => a.categorie.localeCompare(b.categorie, 'fr') || a.modele.localeCompare(b.modele, 'fr'));

  ecrireCsv(SORTIE_REGIME, [
    'modele', 'nom', 'categorie', 'regime', 'champ_duree', 'type_duree', 'duree_min_s', 'duree_max_s', 'pas_s',
    'durees_proposees', 'champ_resolution', 'resolutions', 'extension', 'champs_de_prix', 'prix_base_usd',
    'credits_par_generation', 'statut_credits', 'source_duree', 'note',
  ], rangees);

  const parSeconde = rangees.filter((rangee) => rangee.regime === 'par seconde');
  const forfait = rangees.filter((rangee) => rangee.regime === 'forfait');
  const sansParametre = rangees.filter((rangee) => rangee.regime === 'forfait sans paramètre');
  const plage = parSeconde.filter((rangee) => rangee.type_duree === 'plage');
  const listeDurees = parSeconde.filter((rangee) => rangee.type_duree === 'liste');
  const max30 = parSeconde.filter((rangee) => Number(rangee.duree_max_s) >= 30);
  const sous30 = parSeconde.filter((rangee) => Number(rangee.duree_max_s) < 30);

  ecrireCsv(SORTIE_SOUS_30, [
    'modele', 'categorie', 'type_duree', 'duree_min_s', 'duree_max_s', 'pas_s', 'durees_proposees',
  ], sous30.map((rangee) => ({ ...rangee })));

  const categories = [...new Set(rangees.map((rangee) => rangee.categorie))].sort((a, b) => a.localeCompare(b, 'fr'));
  const resume = categories.map((categorie) => {
    const groupe = rangees.filter((rangee) => rangee.categorie === categorie);
    return resumeLigne(categorie, groupe);
  });
  resume.push(resumeLigne('TOTAL', rangees));
  ecrireCsv(SORTIE_RESUME, Object.keys(resume[0]), resume);

  console.log('\nInventaire (863 modèles dynamiques)');
  console.log(`  par seconde (durée facturée) : ${parSeconde.length}  (plage ${plage.length}, liste ${listeDurees.length})`);
  console.log(`  forfait (résolution/qualité seulement) : ${forfait.length}`);
  console.log(`  forfait sans paramètre déclaré : ${sansParametre.length}`);
  console.log(`  durée max ≥ 30 s : ${max30.length} · durée max < 30 s : ${sous30.length}`);
  console.log(`  modèles absents du catalogue live : ${absentsLive.length}`);

  return { rangees };
}

function resumeLigne(categorie, groupe) {
  const seconde = groupe.filter((rangee) => rangee.regime === 'par seconde');
  const maxs = seconde.map((rangee) => Number(rangee.duree_max_s)).filter(Number.isFinite);
  return {
    categorie,
    modeles_dynamiques: groupe.length,
    par_seconde: seconde.length,
    forfait: groupe.filter((rangee) => rangee.regime === 'forfait').length,
    forfait_sans_parametre: groupe.filter((rangee) => rangee.regime === 'forfait sans paramètre').length,
    duree_max_30_et_plus: seconde.filter((rangee) => Number(rangee.duree_max_s) >= 30).length,
    duree_max_sous_30: seconde.filter((rangee) => Number(rangee.duree_max_s) < 30).length,
    duree_min_min: maxs.length ? Math.min(...seconde.map((rangee) => Number(rangee.duree_min_s)).filter(Number.isFinite)) : '',
    duree_max_max: maxs.length ? Math.max(...maxs) : '',
  };
}

/* -------------------------------------------------------------- échantillon */

const CIBLES = [
  ['Text to Video', 7],
  ['Image to Video', 8],
  ['Video to Video', 3],
  ['Text to Audio', 1],
  ['Audio to Video', 1],
];

async function echantillon() {
  const { credits, fiches } = chargerEntrees();
  const dynamiques = new Map(credits.filter((rangee) => rangee.tarification_dynamique === 'oui').map((rangee) => [rangee.modele, rangee]));

  const liste = await requete(`${MUAPI}/api/v1/models`);
  if (!liste.ok) {
    console.error(`✗ catalogue MuAPI illisible (HTTP ${liste.status})`);
    process.exit(1);
  }
  const live = new Map((liste.donnees?.models ?? []).map((modele) => [modele.name, modele]));

  const candidats = [];
  for (const [modele, rangee] of dynamiques) {
    const modeleLive = live.get(modele);
    if (!modeleLive || !modeleLive.dynamic_pricing || modeleLive.is_coming_soon) continue;
    const duree = specDuree(modeleLive, fiches.get(modele));
    if (!duree || dureesADevider(duree).length === 0) continue;
    const resolution = specResolution(modeleLive, fiches.get(modele));
    candidats.push({ modele, rangee, fiche: fiches.get(modele), live: modeleLive, duree, resolution });
  }

  const famillesUtilisees = new Set();
  const signatures = new Set();
  const selection = [];
  for (const [categorie, cible] of CIBLES) {
    const bassin = candidats
      .filter((candidat) => candidat.rangee.categorie === categorie)
      .map((candidat) => {
        const signature = `${candidat.resolution.options.join('/')}|${candidat.duree.type}|${candidat.duree.max ?? Math.max(...candidat.duree.options.map(Number))}`;
        const score = (famillesUtilisees.has(candidat.fiche?.family ?? candidat.modele) ? 0 : 4)
          + (signatures.has(signature) ? 0 : 3)
          + (candidat.duree.type === 'liste' ? 1 : 0)
          + (candidat.resolution.options.length >= 3 ? 1 : 0);
        return { candidat, signature, score };
      })
      .sort((a, b) => b.score - a.score || a.candidat.modele.localeCompare(b.candidat.modele, 'fr'));

    for (const entree of bassin) {
      if (selection.filter((choix) => choix.rangee.categorie === categorie).length >= cible) break;
      if (selection.some((choix) => choix.modele === entree.candidat.modele)) continue;
      selection.push(entree.candidat);
      famillesUtilisees.add(entree.candidat.fiche?.family ?? entree.candidat.modele);
      signatures.add(entree.signature);
    }
  }

  if (selection.length !== 20) {
    console.warn(`⚠ échantillon incomplet : ${selection.length} modèles retenus sur 20`);
  }

  const points = [];
  const parModele = [];
  for (const [index, choix] of selection.entries()) {
    // Fiche complète (schéma d'entrée) : la liste du catalogue ne porte que les noms de champs.
    const fiche = await requete(`${MUAPI}/api/v1/models/${encodeURIComponent(choix.modele)}`);
    if (fiche.ok && fiche.donnees) {
      choix.live = fiche.donnees;
      choix.duree = specDuree(choix.live, choix.fiche) ?? choix.duree;
      choix.resolution = specResolution(choix.live, choix.fiche);
    }
    const durees = dureesADevider(choix.duree);
    const resolutions = choix.resolution.options.length
      ? (choix.resolution.options.length <= 3
        ? choix.resolution.options
        : [choix.resolution.options[0], choix.resolution.options[Math.floor(choix.resolution.options.length / 2)], choix.resolution.options[choix.resolution.options.length - 1]])
      : [''];

    console.log(`· [${index + 1}/${selection.length}] ${choix.modele} — durées ${durees.join('/')} · résolutions ${resolutions.map((valeur) => valeur || '—').join('/')}`);

    for (const resolution of resolutions) {
      const mesures = [];
      for (const duree of durees) {
        const corps = chargeDevis(choix.live, duree, resolution);
        const resultat = await devisComplet(choix.modele, corps, choix.live);
        mesures.push({ duree, ...resultat });
        points.push({
          modele: choix.modele,
          categorie: choix.rangee.categorie,
          famille: choix.fiche?.family ?? '',
          champ_resolution: choix.resolution.champ,
          resolution,
          duree_s: duree,
          cout_usd: resultat.cout === null ? '' : resultat.cout,
          devise: resultat.devise,
          http: resultat.status,
          statut: resultat.ok ? 'devis reçu' : 'devis indisponible',
          erreur: resultat.erreur,
          champs_completes: (resultat.completes ?? []).join('; '),
          requete: JSON.stringify(resultat.charge ?? corps),
          lecture_utc: new Date().toISOString(),
        });
        await new Promise((suite) => setTimeout(suite, 120));
      }

      const valides = mesures.filter((mesure) => mesure.ok);
      let lineaire = '';
      let coutParSeconde = null;
      let ecartMilieu = null;
      let ecartPourcent = null;
      if (valides.length >= 2) {
        const premiere = valides[0];
        const derniere = valides[valides.length - 1];
        const pente = (derniere.cout - premiere.cout) / (derniere.duree - premiere.duree);
        if (valides.length >= 3) {
          const milieu = valides[Math.floor(valides.length / 2)];
          const attendu = premiere.cout + pente * (milieu.duree - premiere.duree);
          ecartMilieu = milieu.cout - attendu;
          ecartPourcent = attendu === 0 ? null : (100 * (milieu.cout - attendu)) / attendu;
          // Tolérance : demi-centime absolu (arrondi du fournisseur) + 0,5 % relatif.
          lineaire = Math.abs(ecartMilieu) <= 0.005 + 0.005 * Math.abs(attendu) ? 'oui' : 'non';
        } else {
          lineaire = 'non vérifiée (2 points)';
        }
        coutParSeconde = pente;
      }

      const dureeMax = valides.length ? Math.max(...valides.map((mesure) => mesure.duree)) : null;
      const mesureMax = valides.find((mesure) => mesure.duree === dureeMax) ?? null;
      const dureeMin = valides.length ? Math.min(...valides.map((mesure) => mesure.duree)) : null;

      parModele.push({
        modele: choix.modele,
        categorie: choix.rangee.categorie,
        famille: choix.fiche?.family ?? '',
        type_duree: choix.duree.type,
        duree_min_s: dureeMin ?? '',
        duree_max_s: dureeMax ?? '',
        pas_s: choix.duree.pas ?? '',
        durees_proposees: choix.duree.type === 'liste' ? choix.duree.options.join(' ; ') : '',
        champ_resolution: choix.resolution.champ,
        resolution,
        points_devis: valides.length,
        cout_min_usd: valides.length ? Math.min(...valides.map((mesure) => mesure.cout)) : '',
        cout_max_usd: valides.length ? Math.max(...valides.map((mesure) => mesure.cout)) : '',
        lineaire,
        ecart_milieu_usd: ecartMilieu === null ? '' : arrondi(ecartMilieu, 6),
        ecart_milieu_pct: ecartPourcent === null ? '' : arrondi(ecartPourcent, 3),
        cout_par_seconde_usd: coutParSeconde === null ? '' : arrondi(coutParSeconde, 6),
        credits_par_seconde_cout_pur: coutParSeconde === null ? '' : creditsCoutPur(coutParSeconde),
        credits_par_seconde_avec_frais: coutParSeconde === null ? '' : creditsGeneration(coutParSeconde),
        credits_generation_duree_min: valides.length && dureeMin !== null
          ? creditsGeneration(valides.find((mesure) => mesure.duree === dureeMin).cout) : '',
        credits_generation_duree_max: mesureMax ? creditsGeneration(mesureMax.cout) : '',
        note: valides.length === durees.length
          ? ''
          : `Devis partiel : ${valides.length}/${durees.length} point(s) exploitable(s).`,
        lecture_utc: new Date().toISOString(),
      });
    }
  }

  ecrireCsv(SORTIE_DEVIS, [
    'modele', 'categorie', 'famille', 'champ_resolution', 'resolution', 'duree_s', 'cout_usd', 'devise',
    'http', 'statut', 'erreur', 'champs_completes', 'requete', 'lecture_utc',
  ], points);
  ecrireCsv(SORTIE_DEVIS_MODELES, [
    'modele', 'categorie', 'famille', 'type_duree', 'duree_min_s', 'duree_max_s', 'pas_s', 'durees_proposees',
    'champ_resolution', 'resolution', 'points_devis', 'cout_min_usd', 'cout_max_usd', 'lineaire',
    'ecart_milieu_usd', 'ecart_milieu_pct', 'cout_par_seconde_usd',
    'credits_par_seconde_cout_pur', 'credits_par_seconde_avec_frais',
    'credits_generation_duree_min', 'credits_generation_duree_max', 'note', 'lecture_utc',
  ], parModele);

  const recus = points.filter((point) => point.statut === 'devis reçu');
  const nonLineaires = parModele.filter((ligne) => ligne.lineaire === 'non');
  console.log(`\nÉchantillon : ${selection.length} modèles, ${points.length} devis demandés, ${recus.length} reçus, ${points.length - recus.length} indisponibles`);
  console.log(`Relations non linéaires : ${nonLineaires.length}`);
  for (const ligne of nonLineaires) console.log(`  - ${ligne.modele} (${ligne.resolution}) : tableau de crédits conservé, aucune interpolation`);
}

/* ---------------------------------------------------------------- vérifier */

function verifier() {
  const problemes = [];
  const regime = lireCsv(SORTIE_REGIME);
  const resume = lireCsv(SORTIE_RESUME);
  const devisModeles = lireCsv(SORTIE_DEVIS_MODELES);

  if (regime.length !== 863) problemes.push(`${SORTIE_REGIME} : 863 lignes attendues, ${regime.length} trouvées`);

  const parSeconde = regime.filter((ligne) => ligne.regime === 'par seconde');
  for (const ligne of parSeconde) {
    const min = Number(ligne.duree_min_s);
    const max = Number(ligne.duree_max_s);
    if (!Number.isFinite(min) || !Number.isFinite(max)) problemes.push(`${ligne.modele} : bornes de durée illisibles`);
    else if (max < min) problemes.push(`${ligne.modele} : durée max < durée min`);
    else if (max === 30 && ligne.source_duree === '') problemes.push(`${ligne.modele} : source de durée absente`);
  }
  for (const ligne of regime.filter((l) => l.regime === 'forfait' || l.regime === 'forfait sans paramètre')) {
    if (ligne.champ_duree) problemes.push(`${ligne.modele} : régime forfait avec champ de durée`);
  }

  const total = resume.find((ligne) => ligne.categorie === 'TOTAL');
  const somme = (colonne) => resume
    .filter((ligne) => ligne.categorie !== 'TOTAL')
    .reduce((cumul, ligne) => cumul + Number(ligne[colonne]), 0);
  for (const colonne of ['modeles_dynamiques', 'par_seconde', 'forfait', 'forfait_sans_parametre', 'duree_max_30_et_plus', 'duree_max_sous_30']) {
    if (Number(total?.[colonne]) !== somme(colonne)) {
      problemes.push(`résumé : ${colonne} total ${total?.[colonne]} ≠ somme ${somme(colonne)}`);
    }
  }
  if (somme('par_seconde') !== parSeconde.length) problemes.push('résumé : total par seconde incohérent');

  for (const ligne of devisModeles) {
    if (ligne.credits_generation_duree_max === '') continue;
    const cout = Number(ligne.cout_max_usd);
    const attendu = creditsGeneration(cout);
    if (Number(ligne.credits_generation_duree_max) !== attendu) {
      problemes.push(`${ligne.modele} (${ligne.resolution}) : crédits max ${ligne.credits_generation_duree_max} ≠ calcul ${attendu}`);
    }
    if (ligne.lineaire === 'oui' && ligne.cout_par_seconde_usd === '') {
      problemes.push(`${ligne.modele} (${ligne.resolution}) : linéaire sans coût par seconde`);
    }
  }

  if (problemes.length) {
    console.error('✗ incohérences détectées :');
    for (const probleme of problemes.slice(0, 20)) console.error(`  - ${probleme}`);
    process.exit(1);
  }
  console.log(`✓ contrôles OK — ${regime.length} modèles dynamiques, ${parSeconde.length} tarifables à la seconde, ${devisModeles.length} lignes de devis`);
}

/* ------------------------------------------------------------------- main */

if (INVENTAIRE) await inventaire();
if (ECHANTILLON) await echantillon();
if (VERIFIER) verifier();
if (!INVENTAIRE && !ECHANTILLON && !VERIFIER) {
  console.log('Usage : node scripts/devis-dynamiques-muapi.mjs --inventaire | --echantillon | --verifier');
}
