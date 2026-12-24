#!/usr/bin/env node
/**
 * SORAHNEX Studio — Phase 3.5 : aide à la validation administrateur authentifiée.
 *
 * Par défaut (`--plan`), ce script est HORS LIGNE : il affiche l'ordre du lot
 * pilote et les commandes prévues. Aucun appel réseau, aucune dépense.
 *
 * Modes réels (à n'utiliser qu'après autorisation explicite, jamais en préparation) :
 *   --estimer --modele <provider_model_id> --params '<json>' --confirmer-estimation
 *       → admin_validation_candidates + admin_validation_estimate
 *         (estimation fournisseur + ligne de devis ; AUCUNE génération, AUCUN crédit)
 *   --demarrer --quote-id <uuid> --confirmer-depense
 *       → admin_validation_start (RÉSERVE DES CRÉDITS) puis admin_validation_result
 *         (sondage jusqu'au statut terminal ; la vérification n'est écrite par le
 *          serveur qu'après un succès réel avec sortie non vide)
 *
 * Variables attendues (noms seulement, aucune valeur n'est affichée) :
 *   SUPABASE_URL, SUPABASE_ANON_KEY, SORAHNEX_ADMIN_JWT
 *
 * Ce script n'imprime jamais le jeton, les en-têtes, ni les URL signées.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (nom) => args.includes(nom);
const valeur = (nom, defaut = '') => {
  const index = args.indexOf(nom);
  return index >= 0 && args[index + 1] ? args[index + 1] : defaut;
};

const lot = JSON.parse(readFileSync(join(ROOT, 'livrables/pilote-3.5/lot-pilote.json'), 'utf8'));
const modeleArg = valeur('--modele');
const paramsBrut = valeur('--params');
const quoteId = valeur('--quote-id');
const essais = Math.max(1, Number(valeur('--essais', '90')) || 90);
const intervalle = Math.max(1000, Number(valeur('--intervalle', '5000')) || 5000);

function stop(message, code = 1) {
  console.error(`✗ ${message}`);
  process.exit(code);
}

function resumeLot() {
  console.log('Lot pilote Phase 3.5 — ordre d’exécution conseillé (préparation, non vérifié) :');
  for (const m of lot.modeles) {
    const deps = m.dependances.length ? ` | dépend de : ${m.dependances.map((d) => `${d.champ}←${d.modele_source ?? d.type}`).join(', ')}` : '';
    console.log(`${String(m.ordre).padStart(2, ' ')}. ${m.id} [${m.categorie}] — crédits attendus ${m.devis_attendu.credits_min}${m.devis_attendu.credits_max !== m.devis_attendu.credits_min ? `–${m.devis_attendu.credits_max}` : ''}${deps}`);
  }
  console.log(`Total attendu : ${lot.totaux_attendus.credits_min}–${lot.totaux_attendus.credits_max} crédits (instantanés ; devis serveur autorité).`);
  console.log('\nVariables à fournir dans l’environnement (jamais en argument) : SUPABASE_URL, SUPABASE_ANON_KEY, SORAHNEX_ADMIN_JWT');
  console.log('Prérequis : migrations et bundle déployés dans un environnement contrôlé, compte administrateur avec crédits, MUAPI_API_KEY côté Edge.');
  console.log('\nExemples de modes réels (après autorisation explicite uniquement) :');
  console.log("  node scripts/pilote-3.5-admin.mjs --estimer --modele gemini-3-5-flash --params '{\"prompt\":\"Bonjour\"}' --confirmer-estimation");
  console.log('  node scripts/pilote-3.5-admin.mjs --demarrer --quote-id <uuid> --confirmer-depense');
  console.log('  node scripts/studio-runtime-validation.mjs --model <provider_model_id> --prompt "..." --params \'{...}\'   # répétition à blanc');
}

if (!flag('--estimer') && !flag('--demarrer')) {
  resumeLot();
  process.exit(0);
}

const BASE = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
const ANON = process.env.SUPABASE_ANON_KEY ?? '';
const JWT = process.env.SORAHNEX_ADMIN_JWT ?? '';
if (!BASE || !ANON || !JWT) stop('SUPABASE_URL, SUPABASE_ANON_KEY et SORAHNEX_ADMIN_JWT sont requis (aucune valeur affichée).');

let params = null;
if (flag('--estimer')) {
  if (!modeleArg) stop('--modele <provider_model_id> est requis pour --estimer.');
  if (!lot.modeles.some((m) => m.id === modeleArg)) stop(`${modeleArg} n’appartient pas au lot pilote.`);
  if (!paramsBrut) stop('--params \'<json>\' est requis pour --estimer (remplacer les exemples du lot par vos références storage:// réelles).');
  try { params = JSON.parse(paramsBrut); } catch { stop('--params doit être un objet JSON.'); }
  if (!params || typeof params !== 'object' || Array.isArray(params)) stop('--params doit être un objet JSON.');
}

const endpoint = `${BASE}/functions/v1/studio-runtime`;

async function appel(action, corps = {}) {
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: ANON, Authorization: `Bearer ${JWT}` },
      body: JSON.stringify({ ...corps, action }),
      signal: AbortSignal.timeout(45000),
    });
  } catch (erreur) {
    throw new Error(`réseau indisponible (${erreur instanceof Error ? erreur.name : 'erreur'})`);
  }
  const texte = await res.text();
  let donnees = null;
  try { donnees = texte ? JSON.parse(texte) : null; } catch { donnees = null; }
  if (!res.ok) {
    const code = donnees?.error?.code ?? `HTTP_${res.status}`;
    const message = String(donnees?.error?.message ?? 'Requête refusée.').slice(0, 180);
    throw new Error(`${code}: ${message}`);
  }
  return donnees;
}

const dormir = (ms) => new Promise((suite) => setTimeout(suite, ms));

async function estimer() {
  if (!flag('--confirmer-estimation')) {
    stop('Ajouter --confirmer-estimation : l’estimation crée une ligne de devis administrateur (aucun débit de crédit, aucune génération).');
  }
  const liste = await appel('admin_validation_candidates', { limit: 200 });
  const candidat = (liste?.models ?? []).find((m) => m.provider_model_id === modeleArg);
  if (!candidat) stop(`${modeleArg} absent des candidats de validation (intégration non préparée ou accès non confirmé).`);
  console.log(`Candidat : ${candidat.provider_model_id} (${candidat.model_id}) — validé : ${candidat.verified ? 'oui' : 'non'}`);
  const estimation = await appel('admin_validation_estimate', { model_id: candidat.model_id, params, refresh: true });
  console.log(JSON.stringify({
    quote_id: estimation.quote_id,
    provider_model_id: candidat.provider_model_id,
    cost_usd: estimation.cost_usd,
    credits: estimation.credits,
    expires_at: estimation.expires_at,
    pricing: estimation.pricing ? { cost_usd: estimation.pricing.cost_usd, credits: estimation.pricing.credits, margin_target: estimation.pricing.margin_target, target_met: estimation.pricing.target_met } : null,
    cache: estimation.cache ?? null,
    avertissement: 'Aucune génération, aucun débit de crédit. Le démarrage exige --demarrer --quote-id <uuid> --confirmer-depense.',
  }, null, 2));
}

async function demarrer() {
  if (!quoteId) stop('--quote-id <uuid> est requis pour --demarrer.');
  if (!flag('--confirmer-depense')) stop('Ajouter --confirmer-depense : le démarrage réserve des crédits (capture au succès, restitution en cas d’échec) et lance une génération fournisseur payante.');
  const lance = await appel('admin_validation_start', { quote_id: quoteId, request_key: crypto.randomUUID(), confirm: true });
  console.log(`Tâche ${lance.job_id} acceptée — crédits réservés : ${lance.credits} — coût estimé : ${lance.cost_usd} USD`);
  let dernier = '';
  let etat = null;
  for (let tentative = 1; tentative <= essais; tentative += 1) {
    etat = await appel('admin_validation_result', { job_id: lance.job_id });
    if (etat.status !== dernier) {
      console.log(`Statut : ${etat.status}`);
      dernier = etat.status;
    }
    if (['succeeded', 'failed', 'cancelled', 'expired'].includes(etat.status)) break;
    await dormir(intervalle);
  }
  console.log(JSON.stringify({
    job_id: lance.job_id,
    statut: etat?.status ?? 'inconnu',
    credits: etat?.credits ?? lance.credits,
    cout_reel_usd: etat?.actual_usd ?? null,
    code_erreur: etat?.error_code ?? null,
    verification: etat?.verified ? {
      verified_at: etat.verified.verified_at,
      enabled: etat.verified.enabled,
      outputs: etat.verified.outputs,
      actual_usd: etat.verified.actual_usd,
    } : null,
    confirme: 'Vérifier dans la bibliothèque la sortie réelle, son MIME, sa taille et sa durée ; consigner dans rapport-resultats-attendu.csv.',
  }, null, 2));
  if (etat?.status !== 'succeeded') process.exitCode = 1;
}

try {
  if (flag('--estimer')) await estimer();
  else await demarrer();
} catch (erreur) {
  stop(erreur instanceof Error ? erreur.message : 'échec');
}
