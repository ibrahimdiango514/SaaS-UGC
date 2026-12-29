// Validation navigateur réelle — Sorties de stock à l'émission de facture.
//
// Parcours exercé dans le vrai navigateur : un devis est créé avec un produit
// du catalogue réellement suivi en stock (20 sacs) → envoyé → accepté →
// commande → facture → émission. L'émission doit créer la sortie de stock
// correspondante (magasin `movements` vérifié) sans doublon possible. Un
// second parcours avec un produit en stock insuffisant (1 disponible, 5
// vendus) doit émettre la créance, signaler explicitement la rupture dans
// l'historique et dans le détail, et ne créer AUCUN mouvement pour ce produit.
// Aucune écriture ne touche le projet Supabase réel (magasin mocké).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-stock-emission.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-stock-emission');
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

// --- Magasin stateful ---
const store = new Map();
const poser = (category, records) => store.set(category, records);
const liste = (category) => structuredClone(store.get(category) ?? []);

const contact = (id, firstName, lastName) => rec(id, {
  firstName, lastName, company: '', jobTitle: '', phone: '+22370000000', whatsapp: '+22370000000',
  email: '', address: '', city: 'Bamako', country: 'Mali', source: 'Validation', type: 'client',
  tags: [], notes: '', owner: 'Fatou', lastContactAt: isoJour(2), nextAction: '', nextActionAt: '',
  status: 'actif', createdAt: isoDateTime(60), updatedAt: isoDateTime(1),
}, 'bg_module_crm_contacts');

poser('bg_module_crm_contacts', [contact('c1', 'Aïcha', 'Diarra')]);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', []);
poser('bg_module_catalog_products', [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 18500, cost: 14200, unit: 'sac', active: true, trackStock: true, initialStock: 20, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
  rec('p2', { name: 'Huile de tournesol 5 L', sku: 'HUI-5', category: 'Épicerie', kind: 'produit', description: '', price: 12000, cost: 9000, unit: 'bidon', active: true, trackStock: true, initialStock: 1, lowStockThreshold: 2, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
]);
poser('bg_module_stock_movements', []);
poser('bg_module_sales_quotes', []);
poser('bg_module_sales_orders', []);
poser('bg_module_sales_invoices', []);
poser('bg_module_receivables', []);
poser('bg_module_receivable_payments', []);
poser('bg_module_receivable_reminders', []);
poser('bg_module_cash_expenses', []);
poser('bg2_payment_schedules', []);
poser('bg2_document_events', []);
poser('bg2_document_shares', []);

let compteurIds = 0;
const nouvelId = (category) => `val-${category.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${++compteurIds}`;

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
      if (ligne) { ligne.data = structuredClone(corps.data ?? {}); ligne.updated_at = maintenant(); }
      return ok({ updated: Boolean(ligne) });
    }
    if (corps.op === 'delete') {
      store.set(category, records.filter((r) => r.id !== corps.recordId));
      return ok({ deleted: true });
    }
    return ok({});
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
const MAIN = '[data-testid="business-grow-2"] main';
async function texteMain() {
  return normaliser(await page.locator(MAIN).innerText({ timeout: 3000 }).catch(() => ''));
}
async function attendreTexte(texteAttendu, delai = 45000) {
  const debut = Date.now();
  const cible = normaliser(texteAttendu);
  while (Date.now() - debut < delai) {
    if ((await texteMain()).includes(cible)) return true;
    await page.waitForTimeout(350);
  }
  return false;
}
async function contient(texteAttendu) {
  return (await texteMain()).includes(normaliser(texteAttendu));
}
async function capture(nom) {
  await page.screenshot({ path: path.join(OUT, nom), fullPage: false }).catch(() => {});
}
const evenementsTexte = () => (store.get('bg2_document_events') ?? []).map((e) => String(e.data.detail ?? '')).join(' | ');
const sortiesMagasin = () => (store.get('bg_module_stock_movements') ?? [])
  .filter((m) => m.data.type === 'sortie')
  .map((m) => ({ productId: m.data.productId, quantity: m.data.quantity, orderId: m.data.orderId, reference: m.data.reference }));

async function parcoursFacture(produitId, quantite, etiquette) {
  const formulaire = page.locator('form').first();
  await formulaire.locator('select').first().selectOption('c1');
  await formulaire.getByLabel('Produit du catalogue').first().selectOption(produitId);
  await formulaire.getByPlaceholder('Qté').fill(String(quantite));
  await page.getByRole('button', { name: /Créer le devis/ }).click();
  await attendreTexte('DEV-', 30000).catch(() => {});
  await page.waitForTimeout(800);
  await page.getByRole('button', { name: /Marquer envoyé/ }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: /Marquer accepté/ }).click();
  await page.waitForTimeout(1000);
  await page.getByRole('button', { name: /Convertir en commande/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /Créer la facture/ }).click();
  await page.waitForTimeout(1200);
  await page.getByRole('button', { name: /Émettre la facture/ }).click();
  await page.waitForTimeout(1800);
  return etiquette;
}

// --- Parcours 1 : stock suffisant, la sortie est créée ---
await page.goto(`${BASE}/app/business/documents`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Devis & factures ouvert', await attendreTexte('Devis & factures'));
await parcoursFacture('p1', 2, 'riz');
check('facture émise : confirmation affichée', await attendreTexte('Facture émise'));
const sorties1 = sortiesMagasin();
check('magasin : 1 sortie de stock réelle pour le riz (qté 2)', sorties1.length === 1 && sorties1[0].productId === 'p1' && Number(sorties1[0].quantity) === 2, JSON.stringify(sorties1));
check('historique : sortie de stock mentionnée à l’émission', evenementsTexte().includes('Sorties de stock enregistrées'));
check('détail : aucune alerte de rupture pour le riz', !(await contient('Stock non sorti pour')));
await capture('01-emission-avec-sortie-stock.png');

// --- Parcours 2 : stock insuffisant, alerte explicite, aucun mouvement inventé ---
await page.getByRole('tab', { name: /devis/i }).click();
await page.waitForTimeout(800);
await parcoursFacture('p2', 5, 'huile');
check('rupture signalée dans le détail après émission', await attendreTexte('Stock non sorti pour'));
check('historique : insuffisance mentionnée', evenementsTexte().includes('Attention stock insuffisant'));
const sorties2 = sortiesMagasin();
check('magasin : toujours 1 seule sortie (aucune pour l’huile)', sorties2.length === 1 && sorties2[0].productId === 'p1', JSON.stringify(sorties2));
check('magasin : aucune quantité négative inventée', sorties2.every((m) => Number(m.quantity) > 0));
await capture('02-emission-avec-rupture.png');

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/documents`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('Devis & factures', 30000).catch(() => {});
await capture('03-documents-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-stock-emission.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau, sortiesMagasin: sorties2,
}, null, 2));
console.log(`\nBILAN STOCK-ÉMISSION : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
