#!/usr/bin/env node
/**
 * Grille de crédits Studio — marge de 60 %.
 *
 * Source : `preuves/muapi-modeles-prix-usd.csv` (prix publics MuAPI, aucune
 * clé, aucune génération). Aucune valeur n'est inventée : un prix absent ou
 * non numérique reste « Prix non publié » et ne reçoit aucun crédit.
 *
 * Formule demandée le 2026-12-03 :
 *   coût par crédit USD = (1 − 0,60) × 100 ÷ 620
 *   crédits = plafond( (coût USD + 0,01) ÷ coût par crédit USD )
 *   minimum 1 crédit.
 *
 * Usage :
 *   node scripts/grille-credits-marge60.mjs [--entree chemin.csv] [--sortie chemin.csv]
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const arg = (nom, defaut) => {
  const index = process.argv.indexOf(nom);
  return index >= 0 ? (process.argv[index + 1] ?? defaut) : defaut;
};
const ENTREE = join(ROOT, arg('--entree', 'preuves/muapi-modeles-prix-usd.csv'));
const SORTIE = join(ROOT, arg('--sortie', 'preuves/grille-credits-modeles-marge60.csv'));

const MARGE = 0.6;                 // 60 % de marge cible
const VALEUR_CREDIT_XOF = 100;     // 100 FCFA le crédit, partout
const USD_XOF = 620;               // change de référence de la grille
const COUT_TRAITEMENT_USD = 0.01;  // traitement fixe par opération
const COUT_PAR_CREDIT_USD = ((1 - MARGE) * VALEUR_CREDIT_XOF) / USD_XOF; // 0,0645161290…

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

/** Prix publié : nombre fini strictement positif. Tout le reste = non publié. */
function prixPublie(valeur) {
  if (typeof valeur !== 'string' || valeur.trim() === '') return null;
  const nombre = Number(valeur);
  return Number.isFinite(nombre) && nombre > 0 ? nombre : null;
}

/** Plafond stable (évite 6,000000000000001 → 7). */
function plafondStable(valeur) {
  return Math.ceil(Math.round(valeur * 1e6) / 1e6);
}

function creditsPour(prixUsd) {
  const credits = plafondStable((prixUsd + COUT_TRAITEMENT_USD) / COUT_PAR_CREDIT_USD);
  return Math.max(1, credits);
}

if (!existsSync(ENTREE)) {
  console.error(`✗ entrée absente : ${relative(ROOT, ENTREE)}`);
  process.exit(1);
}

const lignes = readFileSync(ENTREE, 'utf8')
  .split(/\r?\n/)
  .filter((ligne) => ligne.trim() !== '');
const entete = decouper(lignes[0] ?? '');
const indexModele = entete.indexOf('modele');
const indexCategorie = entete.indexOf('categorie');
const indexPrix = entete.indexOf('prix_usd');
const indexLecture = entete.indexOf('lecture_utc');
if (indexModele < 0 || indexCategorie < 0 || indexPrix < 0) {
  console.error('✗ colonnes modele/categorie/prix_usd absentes.');
  process.exit(1);
}

const lecture = indexLecture >= 0 ? (decouper(lignes[1])[indexLecture] ?? '') : '';
const rangees = lignes.slice(1).map((ligne) => {
  const cellules = decouper(ligne);
  const prix = prixPublie(cellules[indexPrix] ?? '');
  return {
    modele: cellules[indexModele] ?? '',
    categorie: cellules[indexCategorie] ?? '',
    prix,
    prixTexte: prix === null ? '' : prix.toFixed(4),
    publie: prix !== null,
    credits: prix === null ? null : creditsPour(prix),
  };
});

const colonnes = [
  'modele', 'categorie', 'prix_usd', 'prix_publie', 'cout_par_credit_usd',
  'credits', 'marge_cible_pct', 'valeur_credit_xof', 'usd_xof', 'lecture_utc', 'regle',
];
const contenu = [
  colonnes.join(','),
  ...rangees.map((rangee) => [
    cellule(rangee.modele),
    cellule(rangee.categorie),
    rangee.publie ? rangee.prixTexte : '',
    rangee.publie ? 'oui' : 'non',
    COUT_PAR_CREDIT_USD.toFixed(10),
    rangee.credits === null ? '' : String(rangee.credits),
    String(Math.round(MARGE * 100)),
    String(VALEUR_CREDIT_XOF),
    String(USD_XOF),
    lecture,
    'credits = plafond((prix_usd + 0,01) / ((1 - 0,60) * 100 / 620)), minimum 1',
  ].join(',')),
].join('\n');

mkdirSync(dirname(SORTIE), { recursive: true });
writeFileSync(SORTIE, `${contenu}\n`);

const publies = rangees.filter((rangee) => rangee.publie);
const credits = publies.map((rangee) => rangee.credits);
const total = credits.reduce((somme, valeur) => somme + valeur, 0);
console.log(JSON.stringify({
  entree: relative(ROOT, ENTREE),
  sortie: relative(ROOT, SORTIE),
  lignes: rangees.length,
  prix_publies: publies.length,
  prix_non_publies: rangees.length - publies.length,
  cout_par_credit_usd: COUT_PAR_CREDIT_USD,
  marge_cible_pct: Math.round(MARGE * 100),
  credits_min: credits.length ? Math.min(...credits) : null,
  credits_max: credits.length ? Math.max(...credits) : null,
  credits_moyen: credits.length ? Math.round((total / credits.length) * 100) / 100 : null,
  exemples: ['seed-audio-1.5-stem-separation', 'heygen-avatar-6']
    .map((modele) => rangees.find((rangee) => rangee.modele === modele))
    .filter(Boolean)
    .map((rangee) => ({ modele: rangee.modele, prix_usd: rangee.prix, credits: rangee.credits })),
}, null, 2));
