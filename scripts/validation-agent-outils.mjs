// Validation navigateur réelle — Lot 1 : boucle d'outils côté interface.
//
// Parcours exercé dans le vrai navigateur, magasin mocké (aucune écriture sur
// le projet Supabase réel) : conversation avec fournisseur disponible
// (messages.send renvoie des propositions d'outils comme le ferait la boucle
// native serveur) → carte « Progression de la tâche » pendant l'envoi →
// réponse relue → panneau « Exécutions d'outils » alimenté par tools.list
// avec statuts réels → pièce jointe photo compressée et transmise au modèle
// vision (payload capturé), fichier non-image rejeté explicitement.
// Le repli local reste couvert par validation-agent-ia.mjs (non-régression).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-agent-outils.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-agent-outils');
mkdirSync(OUT, { recursive: true });

const isoJour = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
};
const isoDateTime = (offset, heure = '09:30') => `${isoJour(offset)}T${heure}:00Z`;
const maintenant = () => new Date().toISOString();
const rec = (id, data, category) => ({
  id, category, data: structuredClone(data),
  created_at: isoDateTime(5), updated_at: isoDateTime(1), user_id: 'u-demo', workspace_id: 'ws-demo',
});

// --- Magasin stateful minimal ---
const store = new Map();
const poser = (category, records) => store.set(category, records);
const liste = (category) => structuredClone(store.get(category) ?? []);
poser('bg_module_crm_contacts', [
  rec('c1', {
    firstName: 'Aïcha', lastName: 'Diarra', company: '', jobTitle: '', phone: '+22370000000', whatsapp: '+22370000000',
    email: 'aicha@exemple.ml', address: '', city: 'Bamako', country: 'Mali', source: 'Validation', type: 'client',
    tags: [], notes: '', owner: 'Fatou', lastContactAt: isoJour(2), nextAction: '', nextActionAt: '',
    status: 'actif', createdAt: isoDateTime(60), updatedAt: isoDateTime(1),
  }, 'bg_module_crm_contacts'),
]);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', []);
poser('bg_module_catalog_products', []);
poser('bg_module_stock_movements', []);
poser('bg_module_sales_invoices', []);
poser('bg_module_receivables', []);
poser('bg_module_receivable_payments', []);
poser('bg_module_receivable_reminders', []);
poser('bg_module_cash_expenses', []);
poser('bg2_payment_schedules', []);
poser('bg2_competitors', []);
poser('bg2_competitor_signals', []);
poser('bg2_compliance_obligations', []);
poser('bg2_compliance_actions', []);

let compteurIds = 0;
const nouvelId = (category) => `val-${category.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${++compteurIds}`;

// Preuves capturées côté mock
let dernierEnvoi = null;
let conversationCreee = false;

const EXECUTIONS = [
  {
    id: 'exec-1', conversation_id: 'conv-outils', request_id: 'req-1', tool_name: 'propose_business_action',
    risk_level: 'write_requires_approval', status: 'pending_approval', input_args: { outil: 'creer_devis' },
    output_result: {}, error_message: null, created_at: isoDateTime(0),
  },
  {
    id: 'exec-0', conversation_id: 'conv-outils', request_id: 'req-0', tool_name: 'propose_memory_save',
    risk_level: 'write_requires_approval', status: 'executed', input_args: {},
    output_result: {}, error_message: null, created_at: isoDateTime(1),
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
  if (url.includes('/rpc/reelora_bootstrap')) return json(route, { user_id: 'u-demo', workspace_id: 'ws-demo', plan: 'pro', credits: 120, is_admin: false });
  if (url.includes('/rpc/reelora_quota_status')) return json(route, { credits: 120, credits_used: 34, subscription_credits: 500, bonus_credits: 0, monthly_allowance: 500, period_used: 34, studio_ugc_untouched: true, domain: 'business_grow' });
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
    return ok({ conversations: conversationCreee ? [{ id: 'conv-outils', title: 'Validation outils', updated_at: maintenant() }] : [] });
  }
  if (action === 'conversations.create') { conversationCreee = true; return ok({ conversationId: 'conv-outils' }); }
  if (action === 'messages.send') {
    dernierEnvoi = corps;
    return ok({
      ok: true, providerAvailable: true,
      provider: { key: 'fournisseur-test', model: 'modele-test' },
      toolProposals: [{
        id: 'exec-1', toolName: 'propose_business_action', riskLevel: 'write_requires_approval',
        summary: 'Créer un devis pour Aïcha Diarra',
        arguments: { outil: 'creer_devis', resume: 'Créer un devis pour Aïcha Diarra', donnees: { contactId: 'c1' }, categorie: 'bg_module_sales_quotes', execute: false },
      }],
    });
  }
  if (action === 'messages.list') {
    if (!dernierEnvoi) return ok({ messages: [] });
    return ok({
      messages: [
        { id: 'm-user', author_role: 'user', content: dernierEnvoi.content ?? '', created_at: maintenant() },
        { id: 'm-assistant', author_role: 'assistant', content: 'J’ai lu vos données : Aïcha Diarra est votre cliente. Je vous propose de créer un devis — validez la carte ci-dessous si vous êtes d’accord.', created_at: maintenant() },
      ],
    });
  }
  if (action === 'tools.list') return ok({ tools: EXECUTIONS });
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
check('bouton photo présent', await page.getByRole('button', { name: /joindre une photo/i }).count().then((n) => n > 0));

// Fichier non-image rejeté explicitement.
const cheminTxt = path.join(tmpdir(), 'validation-note.txt');
writeFileSync(cheminTxt, 'Ceci n’est pas une image.');
await page.locator('input[type="file"][accept^="image"]').setInputFiles(cheminTxt);
await page.waitForTimeout(600);
check('fichier non-image rejeté avec message explicite', await attendreTexte('n’est pas une image', 8000));

// Photo réelle (PNG 1×1) : aperçu puis envoi avec image transmise.
const cheminPng = path.join(tmpdir(), 'validation-photo.png');
writeFileSync(cheminPng, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64'));
await page.locator('input[type="file"][accept^="image"]').setInputFiles(cheminPng);
let apercuVisible = 0;
for (let tentative = 0; tentative < 25 && apercuVisible === 0; tentative += 1) {
  apercuVisible = await page.locator('img[alt="validation-photo.png"]').count();
  if (apercuVisible > 0) break;
  await page.waitForTimeout(300);
}
check('aperçu de la photo jointe affiché', apercuVisible > 0);

await page.getByPlaceholder(/Demandez à votre agent/).fill('Que sais-tu de ma cliente Aïcha ? Voici sa photo.');
const envoiPromise = page.getByRole('button', { name: /^envoyer$/i }).click();
const progressionVue = await attendreTexte('Progression de la tâche', 10000);
check('carte « Progression de la tâche » visible pendant l’envoi', progressionVue);
await capture('01-progression-tache.png');
await envoiPromise;

check('réponse de l’agent relue et affichée', await attendreTexte('Aïcha Diarra est votre cliente', 30000));
check('payload : 1 image transmise au modèle (JPEG compressé)', Array.isArray(dernierEnvoi?.images) && dernierEnvoi.images.length === 1 && dernierEnvoi.images[0].mimeType === 'image/jpeg' && dernierEnvoi.images[0].dataBase64?.length > 20, JSON.stringify(dernierEnvoi?.images?.map((i) => i.mimeType)));
check('carte de proposition en attente de validation', await attendreTexte("Action préparée par l'agent"));
check('panneau « Tâches et exécutions » alimenté par tools.list', await attendreTexte('Tâches et exécutions de l’agent', 20000));
check('statuts réels affichés (en attente + exécutée)', (await attendreTexte('En attente de validation', 8000)) && (await attendreTexte('Exécutée', 8000)));
await capture('02-executions-et-proposition.png');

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
writeFileSync(path.join(OUT, 'rapport-validation-agent-outils.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
  imagesTransmises: dernierEnvoi?.images?.map((i) => ({ mimeType: i.mimeType, longueurBase64: i.dataBase64?.length })) ?? [],
}, null, 2));
console.log(`\nBILAN AGENT-OUTILS : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
