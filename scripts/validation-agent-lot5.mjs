// Validation navigateur réelle — Lot 5 : journal de tâches durable et interruption.
//
// Parcours exercé dans le vrai navigateur, magasin mocké (aucune écriture sur
// le projet Supabase réel) :
//   1. panneau « Tâches et exécutions » alimenté par tools.list : lecture
//      exécutée (étape persistée), proposition en attente, lecture en échec
//      avec son erreur affichée ;
//   2. interruption : refus armé en deux temps → tools.resolve rejected
//      capturé, badge « Refusée » après rechargement du journal ;
//   3. rechargement de page : le journal persiste (relu du serveur mocké).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-agent-lot5.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-agent-lot5');
mkdirSync(OUT, { recursive: true });

const isoDateTime = (offset, heure = '09:30') => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return d.toISOString();
};
const maintenant = () => new Date().toISOString();
const rec = (id, data, category) => ({
  id, category, data: structuredClone(data),
  created_at: isoDateTime(5), updated_at: isoDateTime(1), user_id: 'u-demo', workspace_id: 'ws-demo',
});

// --- Magasin stateful minimal ---
const store = new Map();
for (const categorie of [
  'bg_module_crm_contacts', 'bg_module_crm_opportunities', 'bg_module_crm_tasks',
  'bg_module_catalog_products', 'bg_module_stock_movements', 'bg_module_sales_invoices',
  'bg_module_sales_quotes', 'bg_module_sales_orders', 'bg_module_receivables',
  'bg_module_receivable_payments', 'bg_module_receivable_reminders', 'bg_module_cash_expenses',
  'bg2_payment_schedules', 'bg2_competitors', 'bg2_competitor_signals',
  'bg2_compliance_obligations', 'bg2_compliance_actions', 'bg2_tour_visits',
]) store.set(categorie, []);
const liste = (category) => structuredClone(store.get(category) ?? []);

let compteurIds = 0;
const nouvelId = (category) => `val-${category.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${++compteurIds}`;
let dernierEnvoi = null;
let derniereResolution = null;
let conversationCreee = false;

// Journal de tâches côté mock : les étapes persistent entre les rechargements.
let executions = [
  {
    id: 'exec-lecture-ok', conversation_id: 'conv-lot5', request_id: 'req-1',
    tool_name: 'lire_enregistrements', risk_level: 'read_only', status: 'executed',
    input_args: { summary: 'Lecture bg2_tour_visits effectuée par l’agent', categorie: 'bg2_tour_visits' },
    output_result: { outil: 'lire_enregistrements' }, error_message: null,
    created_at: isoDateTime(0, '10:00'),
  },
  {
    id: 'exec-pending', conversation_id: 'conv-lot5', request_id: 'req-1',
    tool_name: 'propose_business_action', risk_level: 'write_requires_approval', status: 'pending_approval',
    input_args: { summary: 'Créer un devis pour Aïcha Diarra', outil: 'creer_devis' },
    output_result: {}, error_message: null, created_at: isoDateTime(0, '10:01'),
  },
  {
    id: 'exec-failed', conversation_id: 'conv-lot5', request_id: 'req-2',
    tool_name: 'lire_enregistrements', risk_level: 'read_only', status: 'failed',
    input_args: { summary: 'Lecture bg_module_sales_invoices en échec', erreur: 'délai dépassé' },
    output_result: {}, error_message: 'Lecture impossible (lire_enregistrements) : délai dépassé.',
    created_at: isoDateTime(0, '09:58'),
  },
];

const SESSION_USER = {
  id: 'u-demo', aud: 'authenticated', role: 'authenticated', email: 'aminata@traoredistribution.ml',
  email_confirmed_at: isoDateTime(30), phone: '', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Aminata Traoré' }, created_at: isoDateTime(400), updated_at: isoDateTime(1),
};
const SESSION = { access_token: 'demo-access-token', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'demo-refresh-token', user: SESSION_USER };

const browser = await pwChromium.launch({ executablePath: await sparticuz.executablePath(), args: [...sparticuz.args, '--no-sandbox', '--log-level=3'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const page = await context.newPage();
const consoleErrors = [];
page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => consoleErrors.push(`pageerror: ${String(e).slice(0, 300)}`));
await page.addInitScript((session) => { localStorage.setItem('reelora.auth.v1', JSON.stringify(session)); }, SESSION);

const json = async (route, body, status = 200) => {
  await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
};
await page.route('**/rest/v1/**', async (route) => {
  const url = route.request().url();
  const objet = (route.request().headers().accept ?? '').includes('vnd.pgrst.object');
  if (url.includes('/rpc/reelora_bootstrap')) return json(route, { user_id: 'u-demo', workspace_id: 'ws-demo', plan: 'pro', credits: 500, is_admin: false });
  if (url.includes('/rpc/reelora_quota_status')) return json(route, { credits: 500, credits_used: 34, subscription_credits: 500, bonus_credits: 0, monthly_allowance: 500, period_used: 34, studio_ugc_untouched: true, domain: 'business_grow' });
  if (url.includes('ugc_profiles')) {
    const profil = { user_id: 'u-demo', display_name: 'Aminata Traoré', email: 'aminata@traoredistribution.ml', country_code: 'ML', preferred_language: 'fr' };
    return json(route, objet ? profil : [profil]);
  }
  if (url.includes('ugc_workspaces')) {
    const ws = [{ id: 'ws-demo', name: 'Traoré Distribution', country_code: 'ML', default_language: 'fr', owner_user_id: 'u-demo', owner_id: 'u-demo', created_at: isoDateTime(400) }];
    return json(route, objet ? ws[0] : ws);
  }
  return json(route, objet ? {} : []);
});
await page.route('**/auth/v1/**', async (route) => json(route, SESSION));

const repondreEdge = async (route) => {
  let corps = {};
  try { corps = JSON.parse(route.request().postData() ?? '{}'); } catch { /* GET */ }
  const action = String(corps.action ?? '').replace(/^v3\./, '');
  const ok = (data) => json(route, { data });
  if (action === 'modules.records') {
    const category = String(corps.category ?? '');
    const records = store.get(category) ?? [];
    if (corps.op === 'list') { store.set(category, records); return ok({ records: liste(category) }); }
    if (corps.op === 'create') {
      const id = nouvelId(category);
      records.push({ id, category, data: structuredClone(corps.data ?? {}), created_at: maintenant(), updated_at: maintenant(), user_id: 'u-demo', workspace_id: 'ws-demo' });
      store.set(category, records);
      return ok({ recordId: id });
    }
    if (corps.op === 'update') {
      const ligne = records.find((r) => r.id === corps.recordId);
      if (ligne) { ligne.data = { ...ligne.data, ...structuredClone(corps.data ?? {}) }; ligne.updated_at = maintenant(); }
      return ok({ updated: Boolean(ligne) });
    }
    if (corps.op === 'delete') {
      store.set(category, records.filter((r) => r.id !== corps.recordId));
      return ok({ deleted: true });
    }
    return ok({});
  }
  if (action === 'conversations.list') {
    return ok({ conversations: conversationCreee ? [{ id: 'conv-lot5', title: 'Validation Lot 5', updated_at: maintenant() }] : [] });
  }
  if (action === 'conversations.create') { conversationCreee = true; return ok({ conversationId: 'conv-lot5' }); }
  if (action === 'messages.send') {
    dernierEnvoi = corps;
    return ok({ ok: true, providerAvailable: true, provider: { key: 'fournisseur-test', model: 'modele-test' }, toolProposals: [] });
  }
  if (action === 'messages.list') {
    if (!dernierEnvoi) return ok({ messages: [] });
    return ok({
      messages: [
        { id: 'm-user', author_role: 'user', content: dernierEnvoi.content ?? '', created_at: maintenant() },
        { id: 'm-assistant', author_role: 'assistant', content: 'Voici vos tournées : 1 visite planifiée à Bamako.', created_at: maintenant() },
      ],
    });
  }
  if (action === 'tools.list') return ok({ tools: executions });
  if (action === 'tools.resolve') {
    derniereResolution = corps;
    const execution = executions.find((e) => e.id === corps.executionId);
    if (execution && corps.decision === 'rejected') execution.status = 'rejected';
    return ok({ resolved: true });
  }
  if (action === 'agent.journal') {
    if (corps.op === 'list') return ok({ entries: [] });
    return ok({ updated: true });
  }
  return ok({ records: [], conversations: [], messages: [], providers: [], models: [], remoteModels: {}, roles: [], preferences: [], requests: [], tools: [], connections: [], entries: [], reports: [], memories: [], ok: true });
};
await page.route('**/functions/v1/business-grow**', repondreEdge);
await page.route('**/.netlify/functions/business-grow**', repondreEdge);
await page.route('**/api/business-grow**', repondreEdge);
await page.route('**/storage/v1/**', async (route) => json(route, []));

// --- Rapports et aides ---
const resultats = [];
const check = (nom, condition, detail = '') => {
  const ok = Boolean(condition);
  resultats.push({ nom, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${nom}${detail ? ` — ${detail}` : ''}`);
};
const normaliser = (s) => (s ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr');
async function attendreTexte(texteAttendu, delai = 45000) {
  const debut = Date.now();
  const cible = normaliser(texteAttendu);
  while (Date.now() - debut < delai) {
    const corpsPage = normaliser(await page.locator('body').innerText({ timeout: 3000 }).catch(() => ''));
    if (corpsPage.includes(cible)) return true;
    await page.waitForTimeout(300);
  }
  return false;
}
async function capture(nom) {
  await page.screenshot({ path: path.join(OUT, nom), fullPage: false }).catch(() => {});
}

// --- Parcours ---
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Agent IA ouvert', await page.getByPlaceholder(/Demandez à votre agent/).count().then((n) => n > 0));

// Créer/sélectionner la conversation (le panneau est scopé conversation).
await page.getByPlaceholder(/Demandez à votre agent/).fill('Quelles sont mes tournées du jour ?');
await page.getByRole('button', { name: /^envoyer$/i }).click();
check('panneau « Tâches et exécutions » visible', await attendreTexte('Tâches et exécutions de l’agent', 30000));
check('étape de lecture persistée affichée (bg2_tour_visits)', await attendreTexte('Lecture bg2_tour_visits effectuée', 15000));
check('statut « Exécutée » de la lecture', await attendreTexte('Exécutée', 10000));
check('proposition en attente visible', await attendreTexte('En attente de validation', 10000));
check('erreur de la lecture échouée affichée', await attendreTexte('Lecture impossible (lire_enregistrements) : délai dépassé.', 10000));
await capture('01-journal-taches.png');

// Interruption en deux temps.
await page.getByRole('button', { name: /Refuser \(interrompre\)/ }).click();
check('armement de confirmation du refus', await attendreTexte('Confirmer le refus', 10000));
await page.getByRole('button', { name: /Confirmer le refus/ }).click();
for (let tentative = 0; tentative < 30 && !derniereResolution; tentative += 1) await page.waitForTimeout(300);
check('refus enregistré côté serveur (tools.resolve)', derniereResolution?.decision === 'rejected' && derniereResolution?.executionId === 'exec-pending', JSON.stringify(derniereResolution));
check('badge « Refusée » après rechargement du journal', await attendreTexte('Refusée', 15000));
await capture('02-apres-refus.png');

// Le journal persiste après rechargement complet de la page.
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
const titreConv = page.getByText('Validation Lot 5').first();
if (await titreConv.count().catch(() => 0)) await titreConv.click().catch(() => {});
check('journal relu après rechargement (historique persistant)', await attendreTexte('Lecture bg2_tour_visits effectuée', 30000));
check('refus toujours visible après rechargement', await attendreTexte('Refusée', 15000));

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await page.getByPlaceholder(/Demandez à votre agent/).waitFor({ timeout: 30000 }).catch(() => {});
await capture('03-agent-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-agent-lot5.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
  derniereResolution,
}, null, 2));
console.log(`\nBILAN LOT5 : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
