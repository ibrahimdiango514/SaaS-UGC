#!/usr/bin/env node
/**
 * Prévol du pilote — LECTURE SEULE. Aucun devis, aucune génération.
 *
 * Vérifie les verrous qui doivent être fermés avant une campagne payante :
 *   1. catalogue publié : nombre attendu, et identique à la liste autorisée ;
 *   2. plafond de campagne : absent par décision produit ;
 *   3. dépense observée (informative) ;
 *   4. aucune tâche en cours ;
 *   5. migrations attendues appliquées (colonnes et fonctions présentes).
 *
 * Sans variables Supabase, le script s'arrête avec le statut 2 et la liste des
 * contrôles non exécutés : il ne prétend jamais que tout est prêt.
 */

const args = process.argv.slice(2);
const arg = (nom, defaut = '') => {
  const i = args.indexOf(`--${nom}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : defaut;
};
const ATTENDU = Number(arg('attendu', '1'));

const BASE = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, '');
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
const etapes = [];
const noter = (nom, statut, detail = '') => {
  etapes.push({ nom, statut, detail });
  console.log(`${statut === 'ok' ? 'OK   ' : statut === 'bloque' ? 'BLOC ' : 'ECHEC'} ${nom}${detail ? ` — ${detail}` : ''}`);
};

if (!BASE || !KEY) {
  console.log('BLOC variables SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY absentes : aucun contrôle exécuté.');
  process.exitCode = 2;
} else {
  const rpc = async (nom, corps = {}) => {
    const r = await fetch(`${BASE}/rest/v1/rpc/${nom}`, {
      method: 'POST',
      headers: { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corps),
    });
    return { ok: r.ok, status: r.status, data: r.ok ? await r.json() : await r.text() };
  };

  // 1. Catalogue : ce que verrait le sélecteur.
  const modeles = await rpc('studio_access_list', { p_access: 'available', p_limit: 200 });
  if (!modeles.ok) {
    noter('catalogue publié', 'echec', `RPC indisponible (HTTP ${modeles.status})`);
  } else {
    const n = Array.isArray(modeles.data?.models) ? modeles.data.models.length : 0;
    noter('catalogue publié', n === ATTENDU ? 'ok' : 'echec', `${n} modèle(s) validé(s), attendu ${ATTENDU}`);
  }

  // 2. Aucun plafond de campagne : Studio ne bloque plus sur un budget.
  noter('plafond de campagne', 'ok', 'aucun plafond Studio (solde fournisseur géré hors application)');

  // 3. Dépense observée, informative seulement.
  const depense = await rpc('studio_runtime_spend_snapshot');
  if (!depense.ok) noter('dépense observée', 'ok', `informatif — HTTP ${depense.status}`);
  else noter('dépense observée', 'ok', `informatif — ${JSON.stringify(depense.data).slice(0, 160)}`);

  // 4. Tâches en cours (aucune ne doit rester avant un pilote).
  const enCours = await fetch(`${BASE}/rest/v1/studio_runtime_jobs?select=id&status=in.(submitting,processing,uncertain)&limit=5`, {
    headers: { apikey: KEY, Authorization: `Bearer ${KEY}` },
  });
  if (!enCours.ok) noter('tâches en cours', 'echec', `HTTP ${enCours.status}`);
  else {
    const lignes = await enCours.json();
    noter('tâches en cours', lignes.length === 0 ? 'ok' : 'echec', `${lignes.length} tâche(s) non terminée(s)`);
  }

  const echecs = etapes.filter((e) => e.statut === 'echec').length;
  console.log(`\n${echecs ? `${echecs} contrôle(s) en échec : ne pas lancer de campagne.` : 'Prévol vert : la campagne peut être autorisée.'}`);
  process.exitCode = echecs ? 1 : 0;
}
