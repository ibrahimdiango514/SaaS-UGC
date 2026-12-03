#!/usr/bin/env node
/**
 * Export complet du catalogue MuAPI avec les prix, en CSV.
 *
 * Source : `GET https://api.muapi.ai/api/v1/models` — endpoint PUBLIC, sans
 * clé, sans génération, sans crédit consommé. Aucune valeur n'est inventée :
 * un `cost` absent ou non numérique devient « non publié ».
 *
 * Colonnes : modele, categorie, prix_usd, devise, tarification_dynamique,
 *            lecture_utc
 *
 * Usage :
 *   node scripts/export-muapi-modeles.mjs [--sortie chemin.csv]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://api.muapi.ai';
const SORTIE = (() => {
  const index = process.argv.indexOf('--sortie');
  const brut = index >= 0 ? process.argv[index + 1] : 'preuves/muapi-modeles-prix-usd.csv';
  return join(ROOT, brut ?? 'preuves/muapi-modeles-prix-usd.csv');
})();

async function getJson(url, attempts = 5) {
  let dernier = '';
  for (let essai = 0; essai < attempts; essai += 1) {
    try {
      const res = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (error) {
      dernier = String(error?.message ?? error);
      await new Promise((resolve) => setTimeout(resolve, 500 * (essai + 1)));
    }
  }
  throw new Error(`${url}: ${dernier}`);
}

function cellule(valeur) {
  const texte = String(valeur ?? '');
  return /[",\n]/.test(texte) ? `"${texte.replaceAll('"', '""')}"` : texte;
}

function prixNumerique(cost) {
  if (typeof cost === 'number' && Number.isFinite(cost)) return cost;
  if (typeof cost === 'string' && cost.trim() !== '' && Number.isFinite(Number(cost))) return Number(cost);
  return null;
}

function mediane(valeurs) {
  if (!valeurs.length) return null;
  const tri = [...valeurs].sort((a, b) => a - b);
  const milieu = Math.floor(tri.length / 2);
  return tri.length % 2 ? tri[milieu] : (tri[milieu - 1] + tri[milieu]) / 2;
}

function arrondi(valeur) {
  return valeur === null ? null : Math.round(valeur * 10000) / 10000;
}

const listing = await getJson(`${BASE}/api/v1/models`);
const modeles = Array.isArray(listing.models) ? listing.models : [];
if (!modeles.length) {
  console.error('✗ listing vide : aucune écriture.');
  process.exit(1);
}

const lecture = new Date().toISOString();
const lignes = modeles
  .map((modele) => {
    const prix = prixNumerique(modele.cost);
    return {
      modele: String(modele.name ?? ''),
      categorie: String(modele.category ?? ''),
      prix,
      devise: prix === null ? '' : String(modele.cost_currency ?? 'USD'),
      dynamique: modele.dynamic_pricing === true,
    };
  })
  .sort((a, b) => a.categorie.localeCompare(b.categorie, 'fr') || a.modele.localeCompare(b.modele, 'fr'));

const entete = ['modele', 'categorie', 'prix_usd', 'devise', 'tarification_dynamique', 'lecture_utc'];
const contenu = [
  entete.join(','),
  ...lignes.map((ligne) => [
    cellule(ligne.modele),
    cellule(ligne.categorie),
    ligne.prix === null ? 'non publié' : ligne.prix.toFixed(4),
    cellule(ligne.devise),
    ligne.dynamique ? 'oui' : 'non',
    lecture,
  ].join(',')),
].join('\n');

mkdirSync(dirname(SORTIE), { recursive: true });
writeFileSync(SORTIE, `${contenu}\n`);

const parCategorie = new Map();
for (const ligne of lignes) {
  const entree = parCategorie.get(ligne.categorie) ?? { total: 0, prix: [], sansPrix: 0, dynamiques: 0 };
  entree.total += 1;
  if (ligne.prix === null) entree.sansPrix += 1;
  else entree.prix.push(ligne.prix);
  if (ligne.dynamique) entree.dynamiques += 1;
  parCategorie.set(ligne.categorie, entree);
}

const categories = [...parCategorie.entries()]
  .map(([categorie, entree]) => ({
    categorie,
    total: entree.total,
    publies: entree.prix.length,
    sans_prix: entree.sansPrix,
    dynamiques: entree.dynamiques,
    min: arrondi(entree.prix.length ? Math.min(...entree.prix) : null),
    mediane: arrondi(mediane(entree.prix)),
    max: arrondi(entree.prix.length ? Math.max(...entree.prix) : null),
  }))
  .sort((a, b) => b.total - a.total || a.categorie.localeCompare(b.categorie, 'fr'));

const totalListing = Number(listing.total ?? modeles.length);
console.log(JSON.stringify({
  lecture_utc: lecture,
  total_api: totalListing,
  lignes_csv: lignes.length,
  total_egal: totalListing === lignes.length,
  sans_prix: lignes.filter((ligne) => ligne.prix === null).length,
  dynamiques: lignes.filter((ligne) => ligne.dynamique).length,
  categories,
  fichier: relative(ROOT, SORTIE),
}, null, 2));
