// Validation navigateur réelle — Lot 4 : Centre de pilotage sur données
// réelles + lecture agent des modules bg2.
//
// Parcours exercé dans le vrai navigateur, magasin mocké (aucune écriture sur
// le projet Supabase réel) :
//   1. Business Intelligence (/app/business/bi) : CA 30 j calculé depuis les
//      factures seedées (150 000 XOF attendus), encaissements, dépenses
//      payées, delta vs période précédente (+50 %), graphique en barres
//      interactif au survol/clic ;
//   2. Briefing quotidien : créance en retard seedée → priorité agent
//      critique avec son montant en jeu, compteur du jour cohérent ;
//   3. Agent IA : question sur la tournée du jour (donnée seedée en
//      bg2_tour_visits) → réponse affichée (la lecture scopée réelle par
//      l'outil natif est prouvée par le test handler du Lot 4).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-agent-lot4.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-agent-lot4');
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

// --- Magasin stateful : périodes semées pour des KPI attendus exactement ---
const store = new Map();
const poser = (category, records) => store.set(category, records);
const liste = (category) => structuredClone(store.get(category) ?? []);
const ligne = (productId, description, quantity, unitPrice, i) => ({ id: `l${i}-${productId}`, productId, description, quantity, unitPrice, discountPct: 0, taxPct: 0 });
const facture = (id, numero, decalageJours, lignes) => rec(id, {
  number: numero, contactId: 'c1', orderId: '', quoteId: '', status: 'envoyee',
  issuedAt: isoJour(decalageJours), dueDate: isoJour(Math.max(0, decalageJours - 3)), terms: '', notes: '',
  currency: 'XOF', lines: lignes, receivableId: '', createdAt: isoDateTime(decalageJours), updatedAt: isoDateTime(decalageJours),
}, 'bg_module_sales_invoices');

poser('bg_module_crm_contacts', [
  rec('c1', {
    firstName: 'Aïcha', lastName: 'Diarra', company: '', jobTitle: '', phone: '+22370000000', whatsapp: '+22370000000',
    email: 'aicha@exemple.ml', address: '', city: 'Bamako', country: 'Mali', source: 'Validation', type: 'client',
    tags: [], notes: '', owner: 'Fatou', lastContactAt: isoJour(2), nextAction: '', nextActionAt: '',
    status: 'actif', createdAt: isoDateTime(60), updatedAt: isoDateTime(1),
  }, 'bg_module_crm_contacts'),
]);
poser('bg_module_catalog_products', [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 25000, cost: 18000, unit: 'sac', active: true, trackStock: true, initialStock: 40, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
]);
// CA 30 derniers jours attendu : 100 000 (il y a 5 j) + 50 000 (il y a 20 j) = 150 000.
// Période précédente (même durée) : 100 000 (il y a 40 j) → delta +50 %.
poser('bg_module_sales_invoices', [
  facture('f-recent-1', 'F-VAL-101', 5, [ligne('p1', 'Riz parfumé 25 kg', 4, 25000, 0)]),
  facture('f-recent-2', 'F-VAL-102', 20, [ligne('p1', 'Riz parfumé 25 kg', 2, 25000, 1)]),
  facture('f-prec', 'F-VAL-103', 40, [ligne('p1', 'Riz parfumé 25 kg', 4, 25000, 2)]),
  facture('f-ancienne', 'F-VAL-104', 200, [ligne('p1', 'Riz parfumé 25 kg', 40, 25000, 3)]),
]);
poser('bg_module_receivable_payments', [
  rec('pay1', { receivableId: 'r-hors-briefing', amount: 80000, paidAt: isoJour(3), method: 'mobile_money', reference: 'OM-1', note: '', author: 'Fatou', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(3) }, 'bg_module_receivable_payments'),
]);
poser('bg_module_cash_expenses', [
  rec('exp1', { label: 'Carburant tournée', amount: 15000, status: 'payee', paidAt: isoJour(2), incurredAt: isoJour(2), category: 'Transport', method: 'especes', note: '', createdAt: isoDateTime(2) }, 'bg_module_cash_expenses'),
]);
poser('bg_module_receivables', [
  rec('r1', { reference: 'F-2026-110', contactId: 'c1', description: 'Riz 25 kg × 4', initialAmount: 111000, issuedAt: isoJour(20), dueDate: isoJour(17), terms: '', status: 'en_retard', notes: '', owner: 'Fatou', createdAt: isoDateTime(20), updatedAt: isoDateTime(1) }, 'bg_module_receivables'),
]);
poser('bg2_tour_visits', [
  rec('v1', { contact: 'Aïcha Diarra', zone: 'Bamako', statut: 'planifiee', date: isoJour(0), notes: 'Réassort riz' }, 'bg2_tour_visits'),
]);
for (const categorie of [
  'bg_module_crm_opportunities', 'bg_module_crm_tasks', 'bg_module_crm_activities', 'bg_module_crm_segments',
  'bg_module_stock_movements', 'bg_module_sales_orders', 'bg_module_sales_quotes', 'bg_module_receivable_reminders',
  'bg_module_payment_promises', 'bg_module_marketing_campaigns', 'bg_module_suppliers', 'bg_module_purchase_orders',
  'bg_module_goods_receipts', 'bg_module_receivable_disputes', 'bg_module_automation_runs', 'bg_module_storefront_requests',
  'bg2_appointments', 'bg2_referrals', 'bg2_incoming_requests', 'bg2_production_days', 'bg2_cash_closings',
  'bg2_proofs', 'bg2_vehicle_logs', 'bg2_payment_schedules', 'bg2_social_posts', 'bg2_message_templates',
  'bg2_document_events', 'bg2_competitors', 'bg2_competitor_signals', 'bg2_competitor_reference',
  'bg2_compliance_profile', 'bg2_compliance_obligations', 'bg2_compliance_actions',
]) poser(categorie, []);

let compteurIds = 0;
const nouvelId = (category) => `val-${category.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${++compteurIds}`;
let dernierEnvoi = null;
let conversationCreee = false;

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
    return ok({ conversations: conversationCreee ? [{ id: 'conv-lot4', title: 'Validation Lot 4', updated_at: maintenant() }] : [] });
  }
  if (action === 'conversations.create') { conversationCreee = true; return ok({ conversationId: 'conv-lot4' }); }
  if (action === 'messages.send') {
    dernierEnvoi = corps;
    return ok({ ok: true, providerAvailable: true, provider: { key: 'fournisseur-test', model: 'modele-test' }, toolProposals: [] });
  }
  if (action === 'messages.list') {
    if (!dernierEnvoi) return ok({ messages: [] });
    return ok({
      messages: [
        { id: 'm-user', author_role: 'user', content: dernierEnvoi.content ?? '', created_at: maintenant() },
        { id: 'm-assistant', author_role: 'assistant', content: 'Votre tournée du jour comporte 1 visite : Aïcha Diarra à Bamako (réassort riz), planifiée.', created_at: maintenant() },
      ],
    });
  }
  if (action === 'tools.list') return ok({ tools: [] });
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

// --- 1) Business Intelligence ---
await page.goto(`${BASE}/app/business/bi`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('BI : titre pilotage réel', await attendreTexte('Business Intelligence', 30000));
check('BI : CA 30 j = 150 000 XOF (factures seedées)', await attendreTexte('150 000', 30000));
check('BI : encaissements = 80 000', await attendreTexte('80 000', 10000));
check('BI : dépenses payées = 15 000', await attendreTexte('15 000', 10000));
check('BI : delta vs période préc. +50 %', await attendreTexte('+50 %', 10000));
check('BI : meilleur produit = Riz parfumé 25 kg', await attendreTexte('Riz parfumé 25 kg', 10000));
const barres = page.locator('svg g[tabindex="0"]');
const nbBarres = await barres.count().catch(() => 0);
check('BI : graphique en barres interactif présent', nbBarres >= 20, `${nbBarres} barres`);
if (nbBarres > 0) {
  // Survol/clic d'une barre non nulle (CA du jour -5 j = 100 000) : le détail
  // doit apparaître dans le SVG (texte de survol).
  const barre100k = page.locator('svg g[aria-label*="100000"]');
  const existe100k = await barre100k.count().catch(() => 0);
  const labelsBarres = await page.evaluate(() => [...document.querySelectorAll('svg g[aria-label]')].map((g) => g.getAttribute('aria-label')));
  if (existe100k > 0) {
    // Le survol vise le rectangle peint (le centre du <g> tombe dans
    // l'espace entre les deux barres et ne déclenche aucun événement).
    const rect100k = barre100k.first().locator('rect').first();
    await rect100k.hover({ timeout: 5000 }).catch(() => {});
    await page.waitForTimeout(400);
    await rect100k.click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForTimeout(600);
  const texteSurvol = await page.evaluate(() => [...document.querySelectorAll('svg text')].map((t) => t.textContent ?? '').join(' | '));
  check('BI : détail de barre au clic (100 000)', /100\s?000/.test(texteSurvol), `barre100k=${existe100k} labels=${labelsBarres.filter((l) => l && l.includes('100000')).join(';')} svgTexts=${texteSurvol.slice(0, 120)}`);
}
await capture('01-business-intelligence.png');

// --- 2) Briefing quotidien ---
await page.goto(`${BASE}/app/business/briefing`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('Briefing : titre du jour', await attendreTexte('Briefing du', 30000));
check('Briefing : panneau priorités de l’agent', await attendreTexte('Priorités de l’agent', 15000));
check('Briefing : créance en retard = 111 000 en jeu', await attendreTexte('111 000', 15000));
check('Briefing : grille du jour (créances en retard)', await attendreTexte('Créances en retard', 10000));
await capture('02-briefing-quotidien.png');

// --- 3) Agent : question tournée (module bg2 seedé) ---
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await page.getByPlaceholder(/Demandez à votre agent/).fill('Quelles sont mes visites de tournée aujourd’hui ?');
await page.getByRole('button', { name: /^envoyer$/i }).click();
check('Agent : réponse tournée du jour affichée', await attendreTexte('Aïcha Diarra à Bamako', 30000));
await capture('03-agent-tournee.png');

// --- Mobile (BI) ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/bi`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('Business Intelligence', 30000).catch(() => {});
await capture('04-bi-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-agent-lot4.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
}, null, 2));
console.log(`\nBILAN LOT4 : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
