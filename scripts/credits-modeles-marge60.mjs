#!/usr/bin/env node
/**
 * Crédits par génération — grille à 60 % — ÉTAPE 1.
 *
 * Entrées (lecture seule, aucune valeur inventée) :
 *   1. `preuves/muapi-modeles-prix-usd.csv`
 *        prix publics en USD des 878 modèles + indicateur de tarification
 *        dynamique + horodatage de lecture.
 *   2. `artifacts/catalogue-modeles/modele-studio-prix-usd.csv`
 *        recensement MuAPI : nom lisible et champs déclarés qui font varier le
 *        prix (`parametres_de_prix`). Sert UNIQUEMENT à nommer le paramètre.
 *   3. `preuves/grille-credits-modeles-marge60.csv`
 *        grille à 60 % déjà validée : sert de contrôle, jamais de source
 *        silencieuse. Toute divergence fait échouer le script.
 *
 * Formule (identique à `scripts/grille-credits-marge60.mjs`) :
 *   coût par crédit USD = (1 − 0,60) × 100 ÷ 620 = 0,0645161290…
 *   crédits = plafond((prix USD + 0,01) ÷ coût par crédit USD), minimum 1.
 *
 * Un prix absent, nul ou non numérique reste « Prix non publié » : aucun
 * crédit, aucune estimation. Aucun coût par seconde n'est déduit : les modèles
 * à tarification dynamique portent le statut « à confirmer ».
 *
 * Usage :
 *   node scripts/credits-modeles-marge60.mjs [--verifier]
 *     --verifier : n'écrit rien, contrôle seulement la cohérence des fichiers.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERIFIER = process.argv.includes('--verifier');

const FICHIER_PRIX = join(ROOT, 'preuves/muapi-modeles-prix-usd.csv');
const FICHIER_CATALOGUE = join(ROOT, 'artifacts/catalogue-modeles/modele-studio-prix-usd.csv');
const FICHIER_GRILLE = join(ROOT, 'preuves/grille-credits-modeles-marge60.csv');
const FICHIER_STUDIO = join(ROOT, 'public/catalogue/sorahnex-studio.json');
const SORTIE_MODELES = join(ROOT, 'preuves/credits-modeles-marge60.csv');
const SORTIE_CATEGORIES = join(ROOT, 'preuves/credits-categories-marge60.csv');

const MARGE = 0.6;
const VALEUR_CREDIT_XOF = 100;
const USD_XOF = 620;
const COUT_TRAITEMENT_USD = 0.01;
const COUT_PAR_CREDIT_USD = ((1 - MARGE) * VALEUR_CREDIT_XOF) / USD_XOF;

const REGLE = 'credits = plafond((prix_usd + 0,01) / ((1 - 0,60) * 100 / 620)), minimum 1';

/** CSV simple : séparateur virgule, guillemets doublés. */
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

function cellule(valeur) {
  const texte = String(valeur ?? '');
  return /[",\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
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

/** Prix publié : nombre fini strictement positif. Tout le reste = non publié. */
function prixPublie(valeur) {
  if (typeof valeur !== 'string' || valeur.trim() === '') return null;
  const nombre = Number(valeur);
  return Number.isFinite(nombre) && nombre > 0 ? nombre : null;
}

function plafondStable(valeur) {
  return Math.ceil(Math.round(valeur * 1e6) / 1e6);
}

function creditsPour(prixUsd) {
  return Math.max(1, plafondStable((prixUsd + COUT_TRAITEMENT_USD) / COUT_PAR_CREDIT_USD));
}

/** Libellés lisibles des champs déclarés qui font varier le prix. */
const LIBELLES_PARAMETRES = {
  duration: 'durée',
  duration_seconds: 'durée',
  length: 'durée',
  frame_duration_ms: 'durée d’une image',
  resolution: 'résolution',
  output_resolution: 'résolution',
  quality: 'qualité',
  geometry_quality: 'qualité de géométrie',
  texture_quality: 'qualité de texture',
  num_images: 'nombre d’images',
  image_count: 'nombre d’images',
  frame_count: 'nombre d’images',
  num_results: 'nombre de résultats',
  count: 'quantité',
  batch_size: 'taille de lot',
  height: 'hauteur',
  width: 'largeur',
  size: 'taille',
};

const libelleParametre = (champ) => LIBELLES_PARAMETRES[champ] ?? champ;

function mediane(valeurs) {
  if (valeurs.length === 0) return null;
  const triees = [...valeurs].sort((a, b) => a - b);
  const milieu = Math.floor(triees.length / 2);
  return triees.length % 2 === 1 ? triees[milieu] : (triees[milieu - 1] + triees[milieu]) / 2;
}

function formatNombre(valeur) {
  if (valeur === null || valeur === undefined) return '';
  return Number.isInteger(valeur) ? String(valeur) : String(Math.round(valeur * 100) / 100);
}

const prix = lireCsv(FICHIER_PRIX);
const catalogue = new Map(lireCsv(FICHIER_CATALOGUE).map((rangee) => [rangee.modele_id, rangee]));
const grille = new Map(lireCsv(FICHIER_GRILLE).map((rangee) => [rangee.modele, rangee]));
// Fiche publique du catalogue : sert uniquement à savoir si un champ de durée est facturé.
const fiches = new Map(JSON.parse(readFileSync(FICHIER_STUDIO, 'utf8')).models.map((modele) => [modele.id, modele]));

const anomalies = [];
if (prix.length !== 878) anomalies.push(`878 modèles attendus, ${prix.length} lus`);
const modelesVus = new Set();
if (catalogue.size !== prix.length) anomalies.push(`catalogue ${catalogue.size} lignes pour ${prix.length} prix`);

const rangees = prix.map((rangee) => {
  const modele = rangee.modele;
  if (modelesVus.has(modele)) anomalies.push(`doublon de modèle : ${modele}`);
  modelesVus.add(modele);

  const meta = catalogue.get(modele);
  if (!meta) anomalies.push(`modèle absent du recensement catalogue : ${modele}`);

  const montant = prixPublie(rangee.prix_usd);
  const dynamique = rangee.tarification_dynamique === 'oui';
  const champsBruts = (meta?.parametres_de_prix ?? '').split(';').map((champ) => champ.trim()).filter(Boolean);
  const champs = champsBruts.filter((champ) => champ !== 'aucun champ de prix déclaré');

  const credits = montant === null ? null : creditsPour(montant);
  const statut = montant === null ? 'aucun crédit' : dynamique ? 'à confirmer' : 'ferme';
  const duree = fiches.get(modele)?.duration ?? null;
  const regime = montant === null
    ? 'aucun crédit'
    : !dynamique
      ? 'ferme'
      : duree
        ? 'par seconde'
        : 'forfait';

  const reference = grille.get(modele);
  if (!reference) anomalies.push(`modèle absent de la grille validée : ${modele}`);
  else {
    const creditsGrille = reference.credits === '' ? null : Number(reference.credits);
    if (creditsGrille !== credits) {
      anomalies.push(`crédits divergents pour ${modele} : calcul ${credits}, grille ${reference.credits || 'aucun'}`);
    }
  }

  return {
    modele,
    nom: meta?.nom ?? '',
    categorie: rangee.categorie,
    montant,
    prixBase: montant === null ? '' : montant.toFixed(4),
    publie: montant !== null,
    dynamique,
    champs,
    parametre: !dynamique
      ? 'aucun (prix fixe)'
      : champs.length
        ? champs.map(libelleParametre).join(' ; ')
        : 'non déclaré — à confirmer',
    credits,
    statut,
    regime,
    note: montant === null
      ? 'Prix non publié : aucun crédit calculé.'
      : !dynamique
        ? 'Prix fixe publié : crédits fermes.'
        : regime === 'par seconde'
          ? 'Prix publié retenu comme base ; la fiche déclare une durée facturée : crédits par seconde à établir par devis fournisseur (échantillon de 20).'
          : 'Prix publié retenu comme base ; aucun champ de durée facturé : crédit forfaitaire par génération, pas de crédit par seconde.',
    lecture: rangee.lecture_utc ?? '',
  };
});

if (anomalies.length) {
  console.error('✗ incohérences détectées :');
  for (const anomalie of anomalies.slice(0, 20)) console.error(`  - ${anomalie}`);
  if (anomalies.length > 20) console.error(`  … ${anomalies.length - 20} autre(s)`);
  process.exit(1);
}

rangees.sort((a, b) => a.categorie.localeCompare(b.categorie, 'fr') || a.modele.localeCompare(b.modele, 'fr'));

const colonnesModeles = [
  'modele', 'nom', 'categorie', 'prix_base_usd', 'prix_publie', 'tarification_dynamique',
  'parametre_variation', 'champs_de_prix', 'regime_credits', 'cout_par_credit_usd', 'credits_par_generation',
  'statut_credits', 'marge_cible_pct', 'valeur_credit_xof', 'usd_xof', 'lecture_utc', 'regle', 'note',
];

const contenuModeles = [
  colonnesModeles.join(','),
  ...rangees.map((rangee) => [
    cellule(rangee.modele),
    cellule(rangee.nom),
    cellule(rangee.categorie),
    rangee.prixBase,
    rangee.publie ? 'oui' : 'non',
    rangee.dynamique ? 'oui' : 'non',
    cellule(rangee.parametre),
    cellule(rangee.champs.join('; ')),
    cellule(rangee.regime),
    COUT_PAR_CREDIT_USD.toFixed(10),
    rangee.credits === null ? '' : String(rangee.credits),
    cellule(rangee.statut),
    String(Math.round(MARGE * 100)),
    String(VALEUR_CREDIT_XOF),
    String(USD_XOF),
    rangee.lecture,
    REGLE,
    cellule(rangee.note),
  ].join(',')),
].join('\n');

const parCategorie = new Map();
for (const rangee of rangees) {
  if (!parCategorie.has(rangee.categorie)) parCategorie.set(rangee.categorie, []);
  parCategorie.get(rangee.categorie).push(rangee);
}

function resume(groupe) {
  const publies = groupe.filter((rangee) => rangee.publie);
  const credits = publies.map((rangee) => rangee.credits);
  return {
    nombre_modeles: groupe.length,
    prix_publies: publies.length,
    prix_non_publies: groupe.length - publies.length,
    tarification_dynamique: groupe.filter((rangee) => rangee.dynamique).length,
    prix_fixe: groupe.filter((rangee) => !rangee.dynamique).length,
    credits_min: credits.length ? Math.min(...credits) : null,
    credits_mediane: mediane(credits),
    credits_max: credits.length ? Math.max(...credits) : null,
    credits_total: credits.reduce((somme, valeur) => somme + valeur, 0),
  };
}

const colonnesCategories = [
  'categorie', 'nombre_modeles', 'prix_publies', 'prix_non_publies', 'tarification_dynamique',
  'prix_fixe', 'credits_min', 'credits_mediane', 'credits_max', 'credits_total',
];

const lignesCategories = [...parCategorie.entries()]
  .sort(([a], [b]) => a.localeCompare(b, 'fr'))
  .map(([categorie, groupe]) => {
    const stats = resume(groupe);
    return [
      cellule(categorie), stats.nombre_modeles, stats.prix_publies, stats.prix_non_publies,
      stats.tarification_dynamique, stats.prix_fixe, formatNombre(stats.credits_min),
      formatNombre(stats.credits_mediane), formatNombre(stats.credits_max), stats.credits_total,
    ].join(',');
  });

const total = resume(rangees);
lignesCategories.push([
  'TOTAL', total.nombre_modeles, total.prix_publies, total.prix_non_publies,
  total.tarification_dynamique, total.prix_fixe, formatNombre(total.credits_min),
  formatNombre(total.credits_mediane), formatNombre(total.credits_max), total.credits_total,
].join(','));

if (!VERIFIER) {
  writeFileSync(SORTIE_MODELES, `${contenuModeles}\n`);
  writeFileSync(SORTIE_CATEGORIES, `${[colonnesCategories.join(','), ...lignesCategories].join('\n')}\n`);
}

console.log(JSON.stringify({
  modele: 'grille 60 %, crédits par génération',
  fichiers: {
    modeles: relative(ROOT, SORTIE_MODELES),
    categories: relative(ROOT, SORTIE_CATEGORIES),
  },
  ecriture: VERIFIER ? 'aucune (--verifier)' : 'écrite',
  lignes: rangees.length,
  prix_publies: total.prix_publies,
  prix_non_publies: total.prix_non_publies,
  tarification_dynamique: total.tarification_dynamique,
  prix_fixe: total.prix_fixe,
  credits_min: total.credits_min,
  credits_mediane: total.credits_mediane,
  credits_max: total.credits_max,
  categories: parCategorie.size,
  controle_grille_validee: 'crédits identiques sur les 878 modèles',
  cout_par_credit_usd: COUT_PAR_CREDIT_USD,
}, null, 2));
