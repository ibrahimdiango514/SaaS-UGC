#!/usr/bin/env node
/**
 * SORAHNEX Studio — validation de bout en bout d'une génération réelle.
 *
 * Ce script DÉPENSE DE L'ARGENT. Il refuse donc de s'exécuter sans :
 *   --confirm-spend
 * et sans les variables :
 *   SUPABASE_URL, SUPABASE_ANON_KEY, SORAHNEX_USER_JWT
 *
 * Il ne déploie rien, ne modifie aucune configuration et n'imprime jamais le
 * jeton. Il enchaîne exactement le parcours client :
 *   models → quote → start → status (sondage) → history (résultat)
 *
 * Usage :
 *   node scripts/studio-runtime-validation.mjs --model <provider_model_id> \
 *     --prompt "..." [--params '{"duration":5}'] [--confirm-spend]
 *
 * Sans `--confirm-spend`, le script affiche le modèle, le devis prévu et
 * s'arrête avant la réservation : c'est le mode « répétition à blanc ».
 */

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name, fallback = '') => {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
};

const modelId = value('--model');
const prompt = value('--prompt', 'Un plan fixe sur un produit posé sur une table');
const extra = value('--params', '{}');
const confirmSpend = flag('--confirm-spend');

const SUPABASE_URL = process.env.SUPABASE_URL ?? '';
const ANON_KEY = process.env.SUPABASE_ANON_KEY ?? '';
const JWT = process.env.SORAHNEX_USER_JWT ?? '';

function stop(message, code = 1) {
  console.error(`✗ ${message}`);
  process.exit(code);
}

if (!modelId) stop('--model <provider_model_id> est requis.');
if (!SUPABASE_URL || !ANON_KEY) stop('SUPABASE_URL et SUPABASE_ANON_KEY sont requis.');
if (!JWT) stop('SORAHNEX_USER_JWT est requis (jeton utilisateur réel, jamais journalisé).');
let params;
try { params = { ...JSON.parse(extra), prompt }; } catch { stop('--params doit être un objet JSON.'); }

const endpoint = `${SUPABASE_URL.replace(/\/$/, '')}/functions/v1/studio-runtime`;

async function call(action, body = {}) {
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: ANON_KEY,
      Authorization: `Bearer ${JWT}`,
    },
    body: JSON.stringify({ ...body, action }),
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const code = data?.error?.code ?? `HTTP_${res.status}`;
    const message = data?.error?.message ?? 'Requête refusée.';
    throw Object.assign(new Error(`${code}: ${message}`), { code, status: res.status });
  }
  return data;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const page = await call('models', { query: modelId });
  const model = (page.items ?? []).find((item) => item.model_id === modelId);
  if (!model) stop(`Modèle introuvable dans le catalogue : ${modelId}`);
  console.log(`Modèle : ${model.display_name} (${model.model_id})`);
  console.log(`Crédits : ${model.credits ?? '—'} · opérationnel : ${model.operational}`);
  if (!model.operational) {
    console.log(`Blocages : ${(model.blockers ?? []).join(', ')}`);
    stop('Le serveur refuse ce modèle : aucune génération ne sera tentée.', 2);
  }

  let quote;
  try {
    quote = await call('quote', { model_id: modelId, params });
  } catch (error) {
    stop(`Devis refusé — ${error.message}. Aucun crédit n'a été réservé.`);
  }
  console.log(`Devis : ${quote.credits} crédits · solde ${quote.balance} · expire ${quote.expires_at}`);
  if (quote.balance < quote.credits) stop('Solde insuffisant : aucune génération lancée.', 2);

  if (!confirmSpend) {
    console.log('Mode répétition : aucun crédit réservé. Relancez avec --confirm-spend pour générer.');
    return;
  }

  const requestKey = crypto.randomUUID();
  const started = await call('start', { quote_id: quote.quote_id, request_key: requestKey });
  console.log(`Réservé : tâche ${started.job_id}`);
  let state = { status: 'accepted' };
  for (let attempt = 0; attempt < 60; attempt += 1) {
    await sleep(4000);
    state = await call('status', { job_id: started.job_id });
    console.log(`Statut : ${state.status}`);
    if (['succeeded', 'failed', 'cancelled', 'expired'].includes(state.status)) break;
  }
  const history = await call('history', {});
  const job = (history.jobs ?? []).find((entry) => entry.id === started.job_id);
  console.log(JSON.stringify({
    job_id: started.job_id,
    status: state.status ?? job?.status,
    credits: job?.credits ?? quote.credits,
    outputs: (job?.outputs ?? []).map((output) => ({ kind: output.kind, mime: output.mime, signed: Boolean(output.url) })),
  }, null, 2));
  if (state.status !== 'succeeded') {
    stop('La génération n’a pas réussi. Vérifiez la restitution des crédits dans l’historique.', 3);
  }
}

main().catch((error) => stop(error.message ?? String(error)));
