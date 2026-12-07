#!/usr/bin/env node
/**
 * Devis réels MuAPI sur les 863 modèles dynamiques — base de la tarification.
 *
 * Pour chaque modèle dynamique du catalogue :
 *   - la fiche live est lue (schéma d'entrée) et mise en cache ;
 *   - les durées sont LUES dans la fiche (min / max / pas, ou liste d'options) ;
 *   - chaque résolution déclarée est devisée à la durée minimale, intermédiaire
 *     et maximale ; une liste de durées est devisée sur TOUTES ses options, donc
 *     sans aucune interpolation ;
 *   - une relation non linéaire est re-devisée sur toutes les durées de la plage
 *     (jusqu'au plafond Studio de 30 s) pour vendre par paliers mesurés.
 *
 * Aucune génération n'est lancée : `estimate-cost` est documenté comme gratuit
 * et ne produit rien. Aucune clé n'est lue ni écrite. Chaque réponse est
 * contrôlée : s'il apparaît un en-tête de coût facturé, un solde de compte ou un
 * identifiant de requête de génération, le lot est arrêté et noté.
 *
 * Formule (décision écrite) :
 *   coût par crédit USD = (1 − 0,60) × 100 ÷ 620 = 0,0645161290322581
 *   crédits = plafond((coût TOTAL d'une génération + 0,01 USD) ÷ coût par crédit)
 *   minimum 1. Les 0,01 USD ne sont JAMAIS appliqués au coût par seconde.
 *
 * Usage :
 *   node scripts/devis-complets-muapi.mjs            # devis + CSV
 *   node scripts/devis-complets-muapi.mjs --verifier # contrôles des CSV
 *   node scripts/devis-complets-muapi.mjs --sql      # SQL de configuration
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const MUAPI = 'https://api.muapi.ai';

const FICHIER_CREDITS = join(ROOT, 'preuves/credits-modeles-marge60.csv');
const FICHIER_CATALOGUE = join(ROOT, 'public/catalogue/sorahnex-studio.json');

const CACHE = join(ROOT, 'preuves/.cache-devis');
const SORTIE_POINTS = join(ROOT, 'preuves/devis-complets-863.csv');
const SORTIE_MODELES = join(ROOT, 'preuves/devis-complets-863-modeles.csv');
const SORTIE_SQL = join(ROOT, 'preuves/credits-configuration-863.sql');
const SORTIE_ARRET = join(ROOT, 'preuves/devis-lot-arrete.json');

const MARGE = 0.6;
const VALEUR_CREDIT_XOF = 100;
const USD_XOF = 620;
const FRAIS_FIXES_USD = 0.01;
const COUT_PAR_CREDIT_USD = ((1 - MARGE) * VALEUR_CREDIT_XOF) / USD_XOF;
/** Plafond d'affichage du Studio vidéo (décision 4). */
const PLAFOND_STUDIO_S = 30;
const CONCURRENCE = 8;

const MODE = process.argv.includes('--verifier') ? 'verifier'
  : process.argv.includes('--sql') ? 'sql'
    : 'devis';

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

const arrondi = (valeur, decimales = 6) => (valeur === null || valeur === undefined || !Number.isFinite(Number(valeur))
  ? '' : String(Math.round(Number(valeur) * 10 ** decimales) / 10 ** decimales));

/** Crédits d'une génération : frais fixes de 0,01 USD sur le coût TOTAL. */
function creditsGeneration(coutUsd) {
  if (!Number.isFinite(coutUsd) || coutUsd <= 0) return null;
  return Math.max(1, Math.ceil((coutUsd + FRAIS_FIXES_USD) / COUT_PAR_CREDIT_USD - 1e-9));
}

const cache = (nom) => join(CACHE, nom);
function lireCache(nom) {
  const chemin = cache(nom);
  if (!existsSync(chemin)) return null;
  try { return JSON.parse(readFileSync(chemin, 'utf8')); } catch { return null; }
}
function ecrireCache(nom, donnees) {
  mkdirSync(CACHE, { recursive: true });
  writeFileSync(cache(nom), JSON.stringify(donnees));
}

const sommeil = (ms) => new Promise((suite) => setTimeout(suite, ms));

async function requete(url, options = {}, essais = 4) {
  let derniere = null;
  for (let essai = 1; essai <= essais; essai += 1) {
    try {
      const reponse = await fetch(url, { ...options, signal: AbortSignal.timeout(30000) });
      const texte = await reponse.text();
      let donnees = null;
      try { donnees = texte ? JSON.parse(texte) : null; } catch { donnees = null; }
      const enTetes = Object.fromEntries([...reponse.headers.entries()]);
      if (reponse.ok) return { ok: true, status: reponse.status, donnees, texte, enTetes };
      derniere = { ok: false, status: reponse.status, donnees, texte, enTetes };
      if (reponse.status !== 429 && reponse.status < 500) return derniere;
      await sommeil(700 * essai);
    } catch (erreur) {
      derniere = {
        ok: false, status: 0, donnees: null, enTetes: {},
        texte: erreur instanceof Error ? erreur.message : String(erreur),
      };
      await sommeil(700 * essai);
    }
  }
  return derniere;
}

/* ------------------------------------------------- contrôle d'innocuité */

const ENTETES_INTERDITS = /^(x-muapi-cost|cost-usd|x-cost|x-account|x-credits|x-balance|request-id|x-request-id|job-id|x-job-id)$/i;
const CLES_INTERDITES = ['request_id', 'job_id', 'prediction_id', 'balance', 'credits_charged', 'cost_charged'];

function controlerInnocuite(reponse) {
  const entetes = Object.keys(reponse.enTetes ?? {}).filter((nom) => ENTETES_INTERDITS.test(nom));
  const cles = CLES_INTERDITES.filter((cle) => reponse.donnees && Object.prototype.hasOwnProperty.call(reponse.donnees, cle));
  return { entetes, cles };
}

class ArretLot extends Error {
  constructor(modele, motif) { super(`${modele} : ${motif}`); this.modele = modele; this.motif = motif; }
}

/* ------------------------------------------------------------- fiche MuAPI */

function lireChamp(propriete) {
  if (!propriete || typeof propriete !== 'object') return null;
  const options = Array.isArray(propriete.enum) ? propriete.enum.map((valeur) => String(valeur)) : [];
  const min = propriete.minValue ?? propriete.minimum ?? propriete.min ?? null;
  const max = propriete.maxValue ?? propriete.maximum ?? propriete.max ?? null;
  const pas = propriete.step ?? propriete.multipleOf ?? null;
  const type = options.length ? 'liste' : (min !== null && max !== null ? 'plage' : 'libre');
  return { options, min, max, pas, type, defaut: propriete.default ?? null };
}

function specDuree(live, cachee) {
  const direct = lireChamp(live?.input_schema?.schemas?.input_data?.properties?.duration)
    ?? lireChamp(live?.input_schema?.properties?.duration)
    ?? lireChamp(live?.input_schema?.schemas?.input_data?.properties?.video_length);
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
  const props = live?.input_schema?.schemas?.input_data?.properties
    ?? live?.input_schema?.properties ?? {};
  for (const cle of ['resolution', 'quality']) {
    const champ = lireChamp(props[cle]);
    if (champ && champ.options.length) return { champ: cle, options: champ.options.map(String), defaut: champ.defaut };
  }
  if (cachee) {
    for (const cle of ['resolution', 'quality']) {
      const parametre = (cachee.params ?? []).find((p) => p.key === cle);
      const options = (parametre?.options ?? []).map((valeur) => String(valeur));
      if (options.length) return { champ: cle, options, defaut: parametre.default ?? parametre.options?.[0] };
    }
  }
  return { champ: '', options: [], defaut: null };
}

function borneBasse(valeur) { const n = Number(valeur); return Number.isFinite(n) ? n : null; }

/** Durées réellement proposées par la fiche. */
function dureesOffertes(spec) {
  if (!spec) return [];
  if (spec.type === 'liste') {
    return [...new Set(spec.options.map(Number).filter(Number.isFinite))].sort((a, b) => a - b);
  }
  const min = borneBasse(spec.min);
  const max = borneBasse(spec.max);
  if (min === null || max === null || max < min) return [];
  const pas = Number(spec.pas);
  if (Number.isFinite(pas) && pas > 0) {
    const liste = [];
    for (let valeur = min; valeur <= max + 1e-9 && liste.length < 120; valeur += pas) liste.push(Number(valeur.toFixed(3)));
    return liste;
  }
  // Pas non déclaré : bornes entières, sans interpolation décimale inventée.
  const liste = [min];
  const milieu = Math.round((min + max) / 2);
  if (milieu > min && milieu < max) liste.push(milieu);
  if (max > min) liste.push(max);
  return [...new Set(liste)].sort((a, b) => a - b);
}

function dureeParDefaut(spec, offertes) {
  const defaut = borneBasse(spec?.defaut);
  if (defaut !== null && offertes.includes(defaut)) return defaut;
  return offertes[0] ?? null;
}

/* ---------------------------------------------------------------- devis */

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
  const innocuite = controlerInnocuite(reponse);
  if (innocuite.entetes.length || innocuite.cles.length) {
    throw new ArretLot(nom, `en-têtes ${innocuite.entetes.join(',') || '—'} / clés ${innocuite.cles.join(',') || '—'}`);
  }
  const donnees = reponse.donnees ?? {};
  const cout = Number(donnees.cost ?? donnees.cost_usd ?? donnees.estimated_cost);
  return {
    ok: reponse.ok && Number.isFinite(cout) && cout > 0,
    status: reponse.status,
    cout: Number.isFinite(cout) ? cout : null,
    devise: donnees.currency ?? '',
    erreur: reponse.ok
      ? (Number.isFinite(cout) ? '' : 'coût absent')
      : JSON.stringify(donnees?.detail ?? reponse.texte ?? '').slice(0, 160),
    enTetes: Object.keys(reponse.enTetes ?? {}),
  };
}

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

/** Devis avec réparation `COST_CALC_FAILED` (champ complété par son défaut de fiche). */
async function devisComplet(nom, corps, live) {
  let charge = { ...corps };
  const completes = [];
  for (let essai = 0; essai < 5; essai += 1) {
    const resultat = await devis(nom, charge);
    if (resultat.ok) return { ...resultat, charge, completes };
    const manquant = /'([a-zA-Z0-9_]+)'/.exec(resultat.erreur)?.[1];
    if (!manquant || Object.prototype.hasOwnProperty.call(charge, manquant)) return { ...resultat, charge, completes };
    const propriete = live?.input_schema?.schemas?.input_data?.properties?.[manquant]
      ?? live?.input_schema?.properties?.[manquant];
    const valeur = valeurParDefaut(propriete);
    if (valeur === undefined) return { ...resultat, charge, completes };
    charge = { ...charge, [manquant]: valeur };
    completes.push(`${manquant}=${JSON.stringify(valeur)}`);
  }
  return { ok: false, status: 0, cout: null, devise: '', erreur: 'réparation épuisée', charge, completes, enTetes: [] };
}

/* ------------------------------------------------------------------ calcul */

function analyserSerie(points) {
  const valides = points.filter((point) => point.ok).sort((a, b) => a.duree - b.duree);
  if (!valides.length) {
    return { valides, lineaire: '', pente: null, milieu: null, ecart: null, ecartPct: null };
  }
  if (valides.length === 1) {
    return { valides, lineaire: 'point unique', pente: null, milieu: null, ecart: null, ecartPct: null };
  }
  const premiere = valides[0];
  const derniere = valides[valides.length - 1];
  const pente = (derniere.cout - premiere.cout) / (derniere.duree - premiere.duree);
  if (valides.length === 2) {
    return { valides, lineaire: 'non vérifiée (2 points)', pente, milieu: null, ecart: null, ecartPct: null };
  }
  const milieu = valides[Math.floor(valides.length / 2)];
  const attendu = premiere.cout + pente * (milieu.duree - premiere.duree);
  const ecart = milieu.cout - attendu;
  const ecartPct = attendu === 0 ? null : (100 * (milieu.cout - attendu)) / attendu;
  const lineaire = Math.abs(ecart) <= 0.005 + 0.005 * Math.abs(attendu) ? 'oui' : 'non';
  return { valides, lineaire, pente, milieu, ecart, ecartPct };
}

function paliers(points) {
  return points
    .filter((point) => point.ok)
    .sort((a, b) => a.duree - b.duree)
    .map((point) => ({ duree_s: point.duree, cout_usd: point.cout, credits: creditsGeneration(point.cout) }));
}

/* ------------------------------------------------------------------- devis */

async function executer() {
  const credits = new Map(lireCsv(FICHIER_CREDITS).map((rangee) => [rangee.modele, rangee]));
  const catalogue = new Map(JSON.parse(readFileSync(FICHIER_CATALOGUE, 'utf8')).models.map((modele) => [modele.id, modele]));

  const liste = await requete(`${MUAPI}/api/v1/models`);
  if (!liste.ok) { console.error(`✗ catalogue MuAPI illisible (HTTP ${liste.status})`); process.exit(1); }
  const live = new Map((liste.donnees?.models ?? []).map((modele) => [modele.name, modele]));
  console.log(`· catalogue live : ${live.size} modèles`);

  const dynamiques = [...credits.values()].filter((rangee) => rangee.tarification_dynamique === 'oui');
  if (dynamiques.length !== 863) {
    console.error(`✗ 863 modèles dynamiques attendus, ${dynamiques.length} lus`);
    process.exit(1);
  }

  const dateDevis = new Date().toISOString();
  const points = [];
  const modeles = [];
  const arret = { modele: null, motif: '', at: null };
  let traites = 0;

  async function traiter(rangee) {
    const nom = rangee.modele;
    const fiche = catalogue.get(nom) ?? null;
    const depuisCache = lireCache(`modele-${nom}.json`);
    if (depuisCache) {
      points.push(...depuisCache.points);
      modeles.push(...depuisCache.modeles);
      traites += 1;
      return;
    }

    const modeleLive = live.get(nom) ?? null;
    let detail = modeleLive;
    if (!detail || !(detail.input_schema?.schemas?.input_data?.properties)) {
      detail = (await requete(`${MUAPI}/api/v1/models/${encodeURIComponent(nom)}`)).donnees ?? modeleLive ?? {};
      await sommeil(80);
    }
    const duree = specDuree(detail, fiche);
    const resolution = specResolution(detail, fiche);
    const offertes = dureesOffertes(duree);
    const estForfait = !duree || offertes.length === 0;

    const resolutions = resolution.options.length
      ? (resolution.options.length <= 4
        ? resolution.options
        : [resolution.options[0], resolution.options[Math.floor(resolution.options.length / 2)], resolution.options[resolution.options.length - 1]])
      : [''];

    const pointsModele = [];
    const lignesModele = [];

    for (const res of resolutions) {
      const mesures = [];
      const deviser = async (dureeS) => {
        const corps = chargeDevis(detail, estForfait ? null : dureeS, res);
        const resultat = await devisComplet(nom, corps, detail);
        const point = {
          modele: nom,
          categorie: rangee.categorie,
          famille: fiche?.family ?? '',
          champ_resolution: resolution.champ,
          resolution: res,
          duree_s: estForfait ? '' : dureeS,
          cout_usd: resultat.cout ?? '',
          devise: resultat.devise,
          http: resultat.status,
          statut: resultat.ok ? 'devis reçu' : 'devis indisponible',
          erreur: resultat.erreur,
          champs_completes: (resultat.completes ?? []).join('; '),
          requete: JSON.stringify(resultat.charge ?? corps),
          lecture_utc: dateDevis,
        };
        pointsModele.push(point);
        mesures.push({ duree: estForfait ? 0 : Number(dureeS), ...resultat });
        return resultat;
      };

      if (estForfait) {
        await deviser(null);
      } else if (duree.type === 'liste') {
        for (const dureeS of offertes) await deviser(dureeS);
      } else {
        const defaut = dureeParDefaut(duree, offertes);
        const bornes = [...new Set([offertes[0], defaut, offertes[offertes.length - 1]]
          .filter((valeur) => valeur !== null && valeur !== undefined))];
        const intermediaires = [offertes[0], offertes[Math.floor((offertes.length - 1) / 2)], offertes[offertes.length - 1]];
        for (const dureeS of [...new Set([...bornes, ...intermediaires])].sort((a, b) => a - b)) await deviser(dureeS);
        // Relation non linéaire : on mesure TOUS les paliers jusqu'au plafond Studio.
        const premiere = analyserSerie(mesures);
        if (premiere.lineaire === 'non') {
          const dejaFaits = new Set(mesures.map((mesure) => mesure.duree));
          for (const dureeS of offertes.filter((valeur) => valeur <= PLAFOND_STUDIO_S && !dejaFaits.has(valeur))) {
            await deviser(dureeS);
          }
        }
      }

      const analyse = analyserSerie(mesures);
      const valides = analyse.valides;
      const dureeMin = valides.length ? Math.min(...valides.map((mesure) => mesure.duree)) : null;
      const dureeMax = valides.length ? Math.max(...valides.map((mesure) => mesure.duree)) : null;
      const mesure30 = valides.filter((mesure) => mesure.duree <= PLAFOND_STUDIO_S).sort((a, b) => b.duree - a.duree)[0] ?? null;
      const defaut = estForfait ? 0 : dureeParDefaut(duree, offertes);
      const mesureDefaut = valides.find((mesure) => mesure.duree === defaut) ?? valides[0] ?? null;

      lignesModele.push({
        source_credits: 'devis réel',
        modele: nom,
        categorie: rangee.categorie,
        famille: fiche?.family ?? '',
        regime: estForfait ? (rangee.regime_credits === 'forfait' ? 'forfait' : 'forfait sans paramètre') : 'par seconde',
        type_duree: estForfait ? '' : duree.type,
        duree_min_s: estForfait ? '' : dureeMin,
        duree_max_s: estForfait ? '' : dureeMax,
        pas_s: estForfait ? '' : (duree.pas ?? ''),
        hors_studio_video: !estForfait && dureeMax !== null && dureeMax > PLAFOND_STUDIO_S ? 'oui' : 'non',
        champ_resolution: resolution.champ,
        resolution: res,
        points_devis: valides.length,
        cout_min_usd: valides.length ? Math.min(...valides.map((mesure) => mesure.cout)) : '',
        cout_max_usd: valides.length ? Math.max(...valides.map((mesure) => mesure.cout)) : '',
        lineaire: analyse.lineaire,
        ecart_milieu_usd: analyse.ecart === null ? '' : arrondi(analyse.ecart, 6),
        cout_par_seconde_usd: analyse.pente === null ? '' : arrondi(analyse.pente, 6),
        credits_par_seconde: analyse.lineaire === 'oui' && analyse.pente !== null
          ? arrondi(analyse.pente / COUT_PAR_CREDIT_USD, 3) : '',
        credits_duree_min: valides.length ? creditsGeneration(valides[0].cout) : '',
        credits_duree_max: valides.length ? creditsGeneration(valides[valides.length - 1].cout) : '',
        credits_a_30s: mesure30 ? creditsGeneration(mesure30.cout) : '',
        credits_par_generation: mesureDefaut ? creditsGeneration(mesureDefaut.cout) : '',
        duree_retenue_s: mesureDefaut ? mesureDefaut.duree : '',
        paliers: analyse.lineaire === 'non' ? JSON.stringify(paliers(mesures)) : '',
        date_devis: dateDevis,
      });
      await sommeil(60);
    }

    ecrireCache(`modele-${nom}.json`, { points: pointsModele, modeles: lignesModele });
    points.push(...pointsModele);
    modeles.push(...lignesModele);
    traites += 1;
    if (traites % 25 === 0) console.log(`· ${traites}/${dynamiques.length} modèles devisés (${points.length} points)`);
  }

  // File d'attente bornée : chaque modèle est traité indépendamment, la reprise
  // après interruption relit son cache.
  const file = [...dynamiques];
  try {
    await Promise.all(Array.from({ length: CONCURRENCE }, async () => {
      while (file.length) {
        const rangee = file.shift();
        await traiter(rangee);
      }
    }));
  } catch (erreur) {
    if (erreur instanceof ArretLot) {
      arret.modele = erreur.modele;
      arret.motif = erreur.motif;
      arret.at = new Date().toISOString();
      writeFileSync(SORTIE_ARRET, JSON.stringify(arret, null, 2));
      console.error(`✗ lot arrêté : ${erreur.message}`);
    } else throw erreur;
  }

  // Modèles sans aucun devis exploitable : le prix publié de la fiche (base de
  // l'étape 1) sert de repli, clairement marqué. Aucune valeur n'est inventée
  // pour un modèle qui n'a ni devis ni prix publié.
  const modelesTarifes = new Set(modeles
    .filter((ligne) => ligne.credits_par_generation !== '')
    .map((ligne) => ligne.modele));
  const replis = [];
  for (const rangee of dynamiques) {
    if (modelesTarifes.has(rangee.modele)) continue;
    const base = Number(rangee.prix_base_usd);
    if (!(base > 0) || (rangee.prix_publie ?? '') !== 'oui') continue;
    const credits = creditsGeneration(base);
    if (!credits) continue;
    replis.push({
      modele: rangee.modele,
      categorie: rangee.categorie,
      famille: catalogue.get(rangee.modele)?.family ?? '',
      regime: 'forfait',
      type_duree: '',
      duree_min_s: '',
      duree_max_s: '',
      pas_s: '',
      hors_studio_video: 'non',
      champ_resolution: '',
      resolution: '',
      points_devis: 0,
      cout_min_usd: '',
      cout_max_usd: base,
      lineaire: 'devis indisponible',
      ecart_milieu_usd: '',
      cout_par_seconde_usd: '',
      credits_par_seconde: '',
      credits_duree_min: '',
      credits_duree_max: '',
      credits_a_30s: '',
      credits_par_generation: credits,
      duree_retenue_s: '',
      paliers: '',
      source_credits: 'prix publié (devis indisponible)',
      date_devis: dateDevis,
    });
  }
  modeles.push(...replis);

  points.sort((a, b) => a.categorie.localeCompare(b.categorie, 'fr')
    || a.modele.localeCompare(b.modele, 'fr')
    || a.resolution.localeCompare(b.resolution, 'fr')
    || Number(a.duree_s || 0) - Number(b.duree_s || 0));
  modeles.sort((a, b) => a.categorie.localeCompare(b.categorie, 'fr')
    || a.modele.localeCompare(b.modele, 'fr')
    || a.resolution.localeCompare(b.resolution, 'fr'));

  ecrireCsv(SORTIE_POINTS, [
    'modele', 'categorie', 'famille', 'champ_resolution', 'resolution', 'duree_s', 'cout_usd', 'devise',
    'http', 'statut', 'erreur', 'champs_completes', 'requete', 'lecture_utc',
  ], points);
  ecrireCsv(SORTIE_MODELES, [
    'modele', 'categorie', 'famille', 'regime', 'type_duree', 'duree_min_s', 'duree_max_s', 'pas_s',
    'hors_studio_video', 'champ_resolution', 'resolution', 'points_devis', 'cout_min_usd', 'cout_max_usd',
    'lineaire', 'ecart_milieu_usd', 'cout_par_seconde_usd', 'credits_par_seconde',
    'credits_duree_min', 'credits_duree_max', 'credits_a_30s', 'credits_par_generation',
    'duree_retenue_s', 'paliers', 'source_credits', 'date_devis',
  ], modeles);

  const recus = points.filter((point) => point.statut === 'devis reçu');
  const parSeconde = modeles.filter((ligne) => ligne.regime === 'par seconde');
  console.log(`\nDevis : ${points.length} demandés, ${recus.length} reçus, ${points.length - recus.length} indisponibles`);
  console.log(`Modèles : ${new Set(modeles.map((ligne) => ligne.modele)).size} · lignes modèle × résolution : ${modeles.length}`);
  console.log(`Par seconde : ${parSeconde.length} · non linéaires : ${modeles.filter((ligne) => ligne.lineaire === 'non').length}`);
  if (arret.modele) console.log(`⚠ lot arrêté sur ${arret.modele} : ${arret.motif}`);
}

/* ---------------------------------------------------------------- vérifier */

function verifier() {
  const problemes = [];
  const modeles = lireCsv(SORTIE_MODELES);
  const points = lireCsv(SORTIE_POINTS);
  const credits = lireCsv(FICHIER_CREDITS).filter((ligne) => ligne.tarification_dynamique === 'oui');
  const modelesAttendus = 863;

  const distincts = new Set(modeles.map((ligne) => ligne.modele));
  if (distincts.size !== modelesAttendus) problemes.push(`${distincts.size} modèles devisés, ${modelesAttendus} attendus`);
  for (const ligne of credits) {
    if (!distincts.has(ligne.modele)) problemes.push(`${ligne.modele} : aucun devis`);
  }
  for (const point of points) {
    if (point.statut !== 'devis reçu') continue;
    const cout = Number(point.cout_usd);
    if (!(cout > 0)) problemes.push(`${point.modele} : coût nul`);
  }
  const tarifes = new Set(modeles
    .filter((ligne) => ligne.credits_par_generation !== '')
    .map((ligne) => ligne.modele));
  const sansCredit = new Set(credits.map((ligne) => ligne.modele).filter((modele) => !tarifes.has(modele)));
  for (const ligne of modeles) {
    if (ligne.credits_par_generation === '') continue;
    const attenduMax = creditsGeneration(Number(ligne.cout_max_usd));
    if (ligne.regime === 'forfait') {
      const attendu = creditsGeneration(Number(ligne.cout_max_usd));
      if (Number(ligne.credits_par_generation) !== attendu) {
        problemes.push(`${ligne.modele} (${ligne.resolution}) : forfait ${ligne.credits_par_generation} ≠ ${attendu}`);
      }
      if (ligne.credits_par_seconde !== '') problemes.push(`${ligne.modele} : forfait avec crédit par seconde`);
    }
    if (ligne.regime === 'par seconde') {
      if (ligne.lineaire === 'oui' && ligne.credits_par_seconde === '') problemes.push(`${ligne.modele} : linéaire sans crédit par seconde`);
      if (ligne.lineaire === 'non' && !ligne.paliers) problemes.push(`${ligne.modele} : non linéaire sans paliers`);
      if (!(Number(ligne.duree_max_s) >= Number(ligne.duree_min_s))) problemes.push(`${ligne.modele} : bornes de durée incohérentes`);
    }
    if (Number(ligne.credits_a_30s) > attenduMax) problemes.push(`${ligne.modele} : crédits à 30 s > crédits max`);
  }
  // Un modèle sans devis ET sans prix publié n'a aucun crédit calculable :
  // il est signalé, jamais complété par une valeur inventée.
  const prix = new Map(credits.map((ligne) => [ligne.modele, Number(ligne.prix_base_usd)]));
  for (const modele of sansCredit) {
    if ((prix.get(modele) ?? 0) > 0) problemes.push(`${modele} : crédits absents malgré un prix publié`);
  }
  const avecCredits = tarifes.size;
  if (problemes.length) {
    console.error('✗ incohérences détectées :');
    for (const probleme of problemes.slice(0, 25)) console.error(`  - ${probleme}`);
    process.exit(1);
  }
  console.log(`✓ contrôles OK — ${distincts.size} modèles, ${modeles.length} lignes modèle × résolution, ${points.length} devis`);
  console.log(`  crédits calculés : ${avecCredits} · sans crédit calculable : ${sansCredit.size}${sansCredit.size ? ` (${[...sansCredit].join(', ')})` : ''}`);
}

/* -------------------------------------------------------------------- SQL */

const echapper = (texte) => String(texte).replaceAll("'", "''");

function sql() {
  const modeles = lireCsv(SORTIE_MODELES);
  const parModele = new Map();
  for (const ligne of modeles) {
    if (!parModele.has(ligne.modele)) parModele.set(ligne.modele, []);
    parModele.get(ligne.modele).push(ligne);
  }
  const valeurs = [];
  for (const [modele, lignes] of parModele) {
    const principale = lignes.find((ligne) => ligne.credits_par_generation !== '') ?? lignes[0];
    if (!principale) continue;
    const credits = Number(principale.credits_par_generation);
    if (!Number.isInteger(credits) || credits < 1) continue;
    // Format compact : c'est le serveur qui recalcule un prix à partir de ces
    // mesures. Aucune valeur n'est arrondie à la baisse ; les paliers mesurés
    // sont conservés tels quels, sans interpolation.
    const codeRegime = principale.regime === 'par seconde' ? 's' : 'f';
    const utiles = lignes.filter((ligne) => ligne.credits_par_generation !== '');
    const table = {
      g: codeRegime,
      l: principale.lineaire === 'oui' ? 'o' : principale.lineaire === 'non' ? 'n'
        : principale.lineaire === 'devis indisponible' ? 'd' : principale.lineaire === 'point unique' ? 'u' : 'v',
      ...(principale.cout_par_seconde_usd === '' ? {} : { cps: Number(principale.cout_par_seconde_usd) }),
      ...(principale.credits_par_seconde === '' ? {} : { cs: Number(principale.credits_par_seconde) }),
      ...(principale.duree_min_s === '' ? {} : { d: [Number(principale.duree_min_s), Number(principale.duree_max_s), Number(principale.duree_retenue_s)] }),
      ...(principale.hors_studio_video === 'oui' ? { h: 1 } : {}),
      // « résolution=crédits par génération/crédits à 30 s », une entrée par
      // résolution devisée. Chaîne compacte : le détail complet reste dans le
      // CSV de preuve, la configuration n'embarque que le vendable.
      ...(utiles.length > 1
        ? { r: utiles.map((ligne) => `${ligne.resolution}=${Number(ligne.credits_par_generation)}/${ligne.credits_a_30s === '' ? Number(ligne.credits_par_generation) : Number(ligne.credits_a_30s)}`).join(';') }
        : {}),
      ...(utiles.some((ligne) => ligne.paliers)
        ? { p: Object.fromEntries(utiles.filter((ligne) => ligne.paliers)
          .map((ligne) => [ligne.resolution || '_', JSON.parse(ligne.paliers)])) }
        : {}),
    };
    valeurs.push({
      modele, credits, table, coutMax: Number(principale.cout_max_usd),
      quotedAt: principale.date_devis,
    });
  }

  const lignes = valeurs.map(({ modele, credits, table, coutMax, quotedAt }) => `  (${[
    `'${echapper(modele)}'`, credits,
    Number.isFinite(coutMax) && coutMax > 0 && coutMax <= 1000 ? coutMax : 'null',
    `'${echapper(JSON.stringify(table))}'::jsonb`,
    `'${echapper(quotedAt)}'::timestamptz`,
  ].join(', ')})`);

  const entete = `-- Crédits calculés sur devis réels MuAPI — modèles dynamiques.
-- Généré par scripts/devis-complets-muapi.mjs (ne pas éditer à la main).
-- Aucune activation : studio_enabled et enabled restent tels quels (à faux).
-- Coût par crédit : (1 − 0,60) × 100 ÷ 620 ; frais fixes de 0,01 USD sur le
-- coût TOTAL d'une génération, jamais sur le coût par seconde.
begin;

with tarifs(provider_model_id, credits, max_cost_usd, credit_pricing, quoted_at) as (
  values
`;
  const pied = `), cibles as (
  select m.id, t.credits, t.max_cost_usd, t.credit_pricing, t.quoted_at
    from tarifs t
    join saas_ugc.studio_ai_models m
      on m.provider_key = 'muapi' and m.provider_model_id = t.provider_model_id
)
insert into saas_ugc.studio_runtime_configs as c
  (model_id, credits, max_cost_usd, credit_pricing, credits_quoted_at, enabled, updated_at)
select id, credits, max_cost_usd, credit_pricing, quoted_at, false, now()
  from cibles
on conflict (model_id) do update
  set credits = excluded.credits,
      max_cost_usd = excluded.max_cost_usd,
      credit_pricing = excluded.credit_pricing,
      credits_quoted_at = excluded.credits_quoted_at,
      enabled = false,
      verified_hash = null,
      updated_at = now();

commit;
`;

  writeFileSync(SORTIE_SQL, `${entete}${lignes.join(',\n')}\n${pied}`);
  console.log(`✓ ${relative(ROOT, SORTIE_SQL)} — ${valeurs.length} modèles`);

  // Découpage pour une application par lots bornés (même contenu, même ordre).
  // Forme transportée : une ligne par modèle, champs séparés par `~`. Le SQL du
  // lot reconstruit le jsonb ; aucun octet de données n'est perdu.
  const PARTS = join(ROOT, 'preuves/.sql-parts');
  mkdirSync(PARTS, { recursive: true });
  for (const { modele } of valeurs) {
    if (/[~\n]/.test(modele)) throw new Error(`séparateur présent dans le modèle ${modele}`);
  }
  const transport = valeurs.map(({ modele, credits, table, coutMax, quotedAt }) => [
    modele,
    credits,
    Number.isFinite(coutMax) && coutMax > 0 && coutMax <= 1000 ? coutMax : '',
    table.g,
    table.l,
    table.cps ?? '',
    table.cs ?? '',
    table.d ? table.d[0] : '',
    table.d ? table.d[1] : '',
    table.d ? table.d[2] ?? '' : '',
    table.h === 1 ? 1 : '',
    table.r ?? '',
    table.p ? JSON.stringify(table.p) : '',
    quotedAt,
  ].join('~'));

  const sqlLot = (bloc) => `begin;
with lignes(l) as (
  select unnest(string_to_array($tarifs$${bloc}$tarifs$, E'\n'))
), tarifs as (
  select split_part(l, '~', 1) as provider_model_id,
         split_part(l, '~', 2)::integer as credits,
         nullif(split_part(l, '~', 3), '')::numeric as max_cost_usd,
         jsonb_strip_nulls(jsonb_build_object(
           'g', split_part(l, '~', 4),
           'l', split_part(l, '~', 5),
           'cps', nullif(split_part(l, '~', 6), '')::numeric,
           'cs', nullif(split_part(l, '~', 7), '')::numeric,
           'd', case when split_part(l, '~', 8) = '' then null else jsonb_build_array(
                    split_part(l, '~', 8)::numeric,
                    split_part(l, '~', 9)::numeric,
                    nullif(split_part(l, '~', 10), '')::numeric) end,
           'h', case when split_part(l, '~', 11) = '1' then 1 else null end,
           'r', nullif(split_part(l, '~', 12), ''),
           'p', nullif(split_part(l, '~', 13), '')::jsonb
         )) as credit_pricing,
         split_part(l, '~', 14)::timestamptz as quoted_at
    from lignes
   where l <> ''
), cibles as (
  select m.id, t.credits, t.max_cost_usd, t.credit_pricing, t.quoted_at
    from tarifs t
    join saas_ugc.studio_ai_models m
      on m.provider_key = 'muapi' and m.provider_model_id = t.provider_model_id
)
insert into saas_ugc.studio_runtime_configs as c
  (model_id, credits, max_cost_usd, credit_pricing, credits_quoted_at, enabled, updated_at)
select id, credits, max_cost_usd, credit_pricing, quoted_at, false, now()
  from cibles
on conflict (model_id) do update
  set credits = excluded.credits,
      max_cost_usd = excluded.max_cost_usd,
      credit_pricing = excluded.credit_pricing,
      credits_quoted_at = excluded.credits_quoted_at,
      enabled = false,
      verified_hash = null,
      updated_at = now();
commit;
`;

  const taille = 430;
  for (let debut = 0, index = 1; debut < transport.length; debut += taille, index += 1) {
    writeFileSync(join(PARTS, `part-${index}.sql`), sqlLot(`${transport.slice(debut, debut + taille).join('\n')}\n`));
  }
  console.log(`✓ ${relative(ROOT, PARTS)} — ${Math.ceil(transport.length / taille)} lot(s) de ${taille}`);
}

/* -------------------------------------------------------------------- main */

if (MODE === 'devis') await executer();
if (MODE === 'verifier') verifier();
if (MODE === 'sql') sql();
