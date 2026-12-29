// Validation navigateur réelle — Priorité 2 : modèles de messages commerciaux.
//
// Parcours exercé : ouverture de la bibliothèque (11 scénarios), choix d'un
// client CRM et d'un devis (variables remplies automatiquement), variables
// manquantes signalées (jamais inventées), copie réelle vérifiée au
// presse-papiers avec mention « rien n'a été envoyé », lien WhatsApp
// pré-rempli (jamais ouvert), variantes SMS/e-mail, création d'un modèle
// personnalisé persisté puis suppression (retour au modèle de base).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-messages.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-messages');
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

const store = new Map();
const poser = (category, records) => store.set(category, records);
const liste = (category) => structuredClone(store.get(category) ?? []);

poser('bg_module_crm_contacts', [
  rec('c2', {
    firstName: 'Moussa', lastName: 'Keïta', company: '', jobTitle: '', phone: '+22366223344',
    whatsapp: '+22366223344', email: 'moussa@exemple.ml', address: '', city: 'Kayes', country: 'Mali',
    source: 'Validation', type: 'client', tags: [], notes: '', owner: 'Fatou',
    lastContactAt: isoJour(2), nextAction: '', nextActionAt: '', status: 'actif',
    createdAt: isoDateTime(60), updatedAt: isoDateTime(1),
  }, 'bg_module_crm_contacts'),
]);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', []);
poser('bg_module_crm_activities', []);
poser('bg_module_catalog_products', [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 18500, cost: 14200, unit: 'sac', active: true, trackStock: true, initialStock: 20, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
]);
poser('bg_module_catalog_movements', []);
poser('bg_module_catalog_suppliers', []);
poser('bg_module_catalog_purchases', []);
poser('bg_module_sales_quotes', [
  rec('q1', {
    number: 'DEV-2026-0001', contactId: 'c2', status: 'envoye', issuedAt: isoJour(3),
    expiresAt: isoJour(-27), terms: '', notes: '', currency: 'XOF',
    lines: [{ id: 'l1', productId: 'p1', description: 'Riz parfumé 25 kg', quantity: 2, unitPrice: 18500, discountPct: 0, taxPct: 0 }],
    orderId: '', createdAt: isoDateTime(3), updatedAt: isoDateTime(1),
  }, 'bg_module_sales_quotes'),
]);
poser('bg_module_sales_orders', []);
poser('bg_module_sales_invoices', [
  rec('f1', {
    number: 'FAC-2026-0001', contactId: 'c2', orderId: '', quoteId: '', status: 'envoyee', issuedAt: isoJour(2),
    dueDate: isoJour(-28), terms: '', notes: '', currency: 'XOF',
    lines: [{ id: 'l1', productId: 'p1', description: 'Riz parfumé 25 kg', quantity: 1, unitPrice: 18500, discountPct: 0, taxPct: 0 }],
    receivableId: '', createdAt: isoDateTime(2), updatedAt: isoDateTime(1),
  }, 'bg_module_sales_invoices'),
]);
poser('bg_module_receivables', []);
poser('bg_module_receivable_payments', []);
poser('bg_module_receivable_reminders', []);
poser('bg_module_receivable_promises', []);
poser('bg_module_receivable_disputes', []);
poser('bg_module_cash_expenses', []);
poser('bg2_payment_schedules', []);
poser('bg2_document_events', []);
poser('bg2_document_shares', []);
poser('bg2_message_templates', []);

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
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: BASE }).catch(() => {});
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
async function capture(nom) {
  await page.screenshot({ path: path.join(OUT, nom), fullPage: false }).catch(() => {});
}

// --- Parcours ---
await page.goto(`${BASE}/app/business/messages`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Modèles de messages ouvert', await attendreTexte('Modèles de messages'));
const onze = ['Premier contact', 'Présentation d’une offre', 'Relance commerciale', 'Relance après devis', 'Confirmation de commande', 'Confirmation de paiement', 'Livraison', 'Fidélisation', 'Réactivation', 'Gestion des objections', 'Recouvrement'];
let nbScenarios = 0;
for (const s of onze) {
  if ((await texteMain()).includes(normaliser(s))) nbScenarios += 1;
}
check('bibliothèque : 11 scénarios visibles', nbScenarios === 11, `${nbScenarios}/11`);
await capture('01-messages-bibliotheque.png');

// Choisir le client puis le scénario « Relance après devis ».
await page.locator('select').first().selectOption('c2');
await page.getByRole('button', { name: /Relance après devis/ }).click();
await page.waitForTimeout(600);
check('variable client remplie depuis le CRM', await attendreTexte('Bonjour Moussa'));
check('variables manquantes signalées (document/lien)', await attendreTexte('à renseigner'));

// Choisir le devis lié → numéro, montant et échéance automatiques.
await page.locator('select').nth(1).selectOption('devis:q1');
await page.waitForTimeout(500);
check('numéro de devis injecté', await attendreTexte('DEV-2026-0001'));
check('montant du devis injecté (37 000)', await attendreTexte('37 000'));
check('mention « rien n’a été envoyé » toujours visible', await attendreTexte('n’enregistre aucun envoi'));

// Lien WhatsApp pré-rempli (attribut seulement, jamais ouvert).
const lienWa = page.getByRole('link', { name: /Ouvrir dans WhatsApp/ });
const hrefWa = await lienWa.getAttribute('href').catch(() => null);
check('lien WhatsApp pré-rempli vers le numéro du client', Boolean(hrefWa && hrefWa.includes('wa.me/22366223344') && hrefWa.includes('DEV-2026-0001')), (hrefWa ?? '').slice(0, 90));

// Copie réelle au presse-papiers.
await page.getByRole('button', { name: /Copier le message/ }).click();
await page.waitForTimeout(600);
const pressePapier = await page.evaluate(() => navigator.clipboard.readText().catch(() => '')).catch(() => '');
check('copie vérifiée au presse-papiers (client + devis)', pressePapier.includes('Moussa') && pressePapier.includes('DEV-2026-0001'), pressePapier.slice(0, 80));
check('mention explicite : copié, rien envoyé', await attendreTexte('rien n’a été envoyé'));
await capture('02-message-relance-apres-devis.png');

// Canal SMS : compteur ; canal E-mail : objet.
await page.getByRole('tab', { name: 'SMS' }).click();
await page.waitForTimeout(500);
check('aperçu SMS avec compteur de caractères', await attendreTexte('caractères'));
await page.getByRole('tab', { name: 'E-mail' }).click();
await page.waitForTimeout(500);
check('aperçu e-mail avec objet', await attendreTexte('objet :'));
await page.getByRole('tab', { name: 'WhatsApp' }).click();
await page.waitForTimeout(400);

// Créer une version personnalisée persistée.
await page.getByRole('button', { name: /Créer ma version/ }).click();
await page.waitForTimeout(400);
await page.getByPlaceholder('Ex. Ma relance devis WhatsApp').fill('Relance devis perso');
await page.locator('textarea').first().fill('Salut {{client}}, je reviens sur votre devis {{numero}} de {{montant}} — une question ?');
await page.getByRole('button', { name: /Enregistrer mon modèle/ }).click();
await page.waitForTimeout(1800);
check('modèle personnalisé actif dans l’aperçu', await attendreTexte('Salut Moussa'));
check('badge « Votre modèle » affiché', await attendreTexte('votre modèle'));
check('magasin : modèle personnalisé écrit', (store.get('bg2_message_templates') ?? []).length === 1);
await capture('03-message-personnalise.png');

// Persistance après rechargement.
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('Modèles de messages', 30000).catch(() => {});
await page.locator('select').first().selectOption('c2');
await page.getByRole('button', { name: /Relance après devis/ }).click();
await page.waitForTimeout(800);
check('personnalisation persistée après rechargement', await attendreTexte('Salut Moussa'));

// Suppression → retour au modèle de base.
await page.getByRole('button', { name: /Supprimer ma version/ }).first().click();
await page.waitForTimeout(400);
await page.getByRole('button', { name: /Oui, supprimer/ }).click();
await page.waitForTimeout(1500);
check('suppression confirmée : retour au modèle de base', await attendreTexte('Modèle de base'));
check('magasin : modèle personnalisé supprimé', (store.get('bg2_message_templates') ?? []).length === 0);

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('Modèles de messages', 30000).catch(() => {});
await capture('04-messages-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-messages.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
}, null, 2));
console.log(`\nBILAN MESSAGES : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
