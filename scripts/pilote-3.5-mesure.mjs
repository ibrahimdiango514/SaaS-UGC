#!/usr/bin/env node
/**
 * SORAHNEX Studio — Phase 3.5 : mesure des coûts manquants par `estimate-cost`.
 *
 * Par défaut (ou avec `--plan`), ce script est HORS LIGNE : il lit
 * `livrables/pilote-3.5/plan-mesure-couts.csv` et affiche les requêtes prévues.
 * Aucun appel réseau, aucune clé, aucune génération, aucun crédit.
 *
 * Le mode réseau exige explicitement `--confirmer-mesure` ET une autorisation
 * écrite préalable. Il appelle uniquement l'endpoint public `estimate-cost`
 * (même usage que `preuves/devis-complets-863-modeles.csv`), sans génération.
 * Il n'utilise AUCUNE variable secrète : aucune clé n'est lue ni journalisée.
 * Une réponse contenant un identifiant de génération, un solde ou un en-tête
 * de coût facturé arrête le lot.
 *
 * Usage :
 *   node scripts/pilote-3.5-mesure.mjs --plan
 *   node scripts/pilote-3.5-mesure.mjs --confirmer-mesure [--sortie preuves/mesures-pilote-3.5.json]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PLAN = join(ROOT, 'livrables/pilote-3.5/plan-mesure-couts.csv');
const MUAPI = 'https://api.muapi.ai';

const MARGE = 0.5;
const USD_XOF = 620;
const VALEUR_CREDIT_XOF = 100;
const COUT_TRAITEMENT_USD = 0;

const args = process.argv.slice(2);
const flag = (nom) => args.includes(nom);
const valeur = (nom, defaut = '') => {
  const index = args.indexOf(nom);
  return index >= 0 && args[index + 1] ? args[index + 1] : defaut;
};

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

function lirePlan() {
  const lignes = readFileSync(PLAN, 'utf8').split(/\r?\n/).filter((ligne) => ligne.trim() !== '');
  const entete = decouper(lignes.shift() ?? '');
  return lignes.map((ligne) => {
    const cellules = decouper(ligne);
    const row = Object.fromEntries(entete.map((colonne, index) => [colonne, cellules[index] ?? '']));
    return { ...row, config: JSON.parse(row.configuration_json) };
  });
}

function creditsPour(coutUsd) {
  if (!Number.isFinite(coutUsd) || coutUsd <= 0) return null;
  const prixXof = ((coutUsd + COUT_TRAITEMENT_USD) * USD_XOF) / (1 - MARGE);
  return Math.max(1, Math.ceil(Math.round((prixXof / VALEUR_CREDIT_XOF) * 1e6) / 1e6 - 1e-9));
}

const ENTETES_INTERDITS = /^(x-muapi-cost|cost-usd|x-cost|x-account|x-credits|x-balance|request-id|x-request-id|job-id|x-job-id)$/i;
const CLES_INTERDITES = ['request_id', 'job_id', 'prediction_id', 'balance', 'credits_charged', 'cost_charged'];
const CLES_COUT = ['cost', 'cost_usd', 'estimated_cost', 'estimate_cost', 'price', 'total_cost', 'amount_usd', 'usd'];

function coutDe(reponse) {
  const racine = reponse && typeof reponse === 'object' && reponse.data && typeof reponse.data === 'object' ? reponse.data : reponse;
  if (!racine || typeof racine !== 'object') return { cout: null, devise: '' };
  let cout = null;
  for (const cle of CLES_COUT) {
    if (racine[cle] !== undefined && racine[cle] !== null && racine[cle] !== '') {
      const n = Number(racine[cle]);
      if (Number.isFinite(n)) { cout = n; break; }
    }
  }
  const devise = String(racine.currency ?? racine.cost_currency ?? '').toUpperCase();
  return { cout, devise };
}

function innocuite(reponse, entetes) {
  const entetesInterdits = [...entetes.keys()].filter((nom) => ENTETES_INTERDITS.test(nom));
  const clesInterdites = reponse && typeof reponse === 'object'
    ? CLES_INTERDITES.filter((cle) => Object.prototype.hasOwnProperty.call(reponse, cle))
    : [];
  return { entetesInterdits, clesInterdites };
}

const plan = lirePlan();

if (plan.length === 0) {
  console.error('✗ plan vide : relancer node scripts/pilote-3.5.mjs --ecrire');
  process.exit(1);
}

if (!flag('--confirmer-mesure')) {
  console.log('Mode HORS LIGNE. Aucun appel réseau, aucune génération, aucun crédit.');
  console.log(`${plan.length} configuration(s) prévue(s) pour ${new Set(plan.map((row) => row.model_id)).size} modèle(s) :`);
  for (const row of plan) {
    console.log(`- ${row.model_id} / ${row.configuration_id} [${row.type_manque}] ${row.configuration_json}`);
  }
  console.log('\nPour exécuter les estimations (après autorisation explicite) :');
  console.log('  node scripts/pilote-3.5-mesure.mjs --confirmer-mesure --sortie preuves/mesures-pilote-3.5.json');
  process.exit(0);
}

const sortie = valeur('--sortie', '');
const resultats = [];
let arret = null;

async function estimation(row) {
  const url = `${MUAPI}/api/v1/models/${encodeURIComponent(row.model_id)}/estimate-cost`;
  let reponse;
  try {
    reponse = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(row.config),
      redirect: 'error',
      signal: AbortSignal.timeout(30000),
    });
  } catch (erreur) {
    return { statut: 'echec', http: 0, erreur: erreur instanceof Error ? erreur.message.slice(0, 180) : 'réseau', cout_usd: null, devise: '', credits: null };
  }
  const texte = await reponse.text();
  let donnees = null;
  try { donnees = texte ? JSON.parse(texte) : null; } catch { donnees = null; }
  const controle = innocuite(donnees, reponse.headers);
  if (controle.entetesInterdits.length || controle.clesInterdites.length) {
    arret = `réponse suspecte pour ${row.model_id}/${row.configuration_id} (en-têtes: ${controle.entetesInterdits.join(',') || '—'} ; clés: ${controle.clesInterdites.join(',') || '—'})`;
    return { statut: 'arret_innocuite', http: reponse.status, erreur: 'réponse contenant un marqueur de génération ou de débit', cout_usd: null, devise: '', credits: null };
  }
  if (!reponse.ok || !donnees) {
    return { statut: 'echec', http: reponse.status, erreur: reponse.ok ? 'réponse non JSON' : 'estimation refusée', cout_usd: null, devise: '', credits: null };
  }
  const { cout, devise } = coutDe(donnees);
  if (cout === null || cout <= 0 || devise !== 'USD') {
    return { statut: 'echec', http: reponse.status, erreur: `coût USD absent ou invalide (devise=${devise || 'absente'})`, cout_usd: null, devise, credits: null };
  }
  return { statut: 'mesure_ok', http: reponse.status, erreur: '', cout_usd: Math.round(cout * 1e6) / 1e6, devise, credits: creditsPour(cout) };
}

for (const row of plan) {
  if (arret) break;
  const mesure = await estimation(row);
  resultats.push({
    model_id: row.model_id,
    configuration_id: row.configuration_id,
    configuration: row.config,
    ...mesure,
  });
  console.log(`- ${row.model_id}/${row.configuration_id}: ${mesure.statut}${mesure.cout_usd !== null ? ` — ${mesure.cout_usd} USD, ${mesure.credits} crédit(s)` : ` — ${mesure.erreur}`}`);
  await new Promise((suite) => setTimeout(suite, 300));
}

const rapport = {
  phase: '3.5',
  mode: 'estimation_fournisseur',
  endpoint: '/api/v1/models/{id}/estimate-cost',
  aucune_generation: true,
  aucun_debit_credit: true,
  aucune_cle_lue: true,
  mesure_le: new Date().toISOString(),
  arret_innocuite: arret,
  resultats,
};

if (sortie) {
  const cible = isAbsolute(sortie) ? sortie : join(ROOT, sortie);
  writeFileSync(cible, JSON.stringify(rapport, null, 2) + '\n');
  console.log(`Rapport écrit : ${relative(ROOT, cible)}`);
}
if (arret) {
  console.error(`✗ Lot arrêté : ${arret}`);
  process.exit(1);
}
const ok = resultats.filter((row) => row.statut === 'mesure_ok').length;
console.log(`${ok}/${resultats.length} estimation(s) reçue(s). Aucune génération, aucun crédit.`);
process.exit(ok === resultats.length ? 0 : 2);
