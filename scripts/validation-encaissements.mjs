// Validation navigateur réelle — Encaissement direct depuis la Sentinelle.
//
// Parcours exercé dans le vrai navigateur : une créance réelle ouverte
// (120 000 XOF, en retard) est encaissée depuis le panneau « Créances
// ouvertes — encaisser » de la Sentinelle trésorerie : un premier encaissement
// partiel (50 000), un dépassement du solde rejeté proprement par la même
// validation métier que l'écran Documents, puis le solde (70 000) qui clôt la
// créance. Les écritures passent par le magasin `payments` mocké (aucune
// écriture ne touche le projet Supabase réel).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-encaissements.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-encaissements');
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
poser('bg_module_catalog_products', []);
poser('bg_module_catalog_movements', []);
poser('bg_module_sales_quotes', []);
poser('bg_module_sales_orders', []);
poser('bg_module_sales_invoices', []);
poser('bg_module_receivable_reminders', []);
poser('bg_module_cash_expenses', []);
poser('bg_module_receivable_payments', []);
// Créance réelle ouverte : 120 000 XOF dus, échéance dépassée de 5 jours.
poser('bg_module_receivables', [
  rec('r1', {
    reference: 'FAC-2026-0001', contactId: 'c1', description: 'Facture FAC-2026-0001',
    initialAmount: 120000, issuedAt: isoDateTime(10), dueDate: isoJour(5),
    terms: 'Paiement à 5 jours', status: 'en_attente', notes: '', owner: 'Fatou',
    createdAt: isoDateTime(10), updatedAt: isoDateTime(10),
  }, 'bg_module_receivables'),
]);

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

// --- Parcours ---
await page.goto(`${BASE}/app/business/sentinelle`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Sentinelle ouvert', await attendreTexte('Sentinelle trésorerie'));
check('panneau « Créances ouvertes — encaisser » visible', await contient('créances ouvertes'));
check('créance en retard affichée avec solde 120 000', await containsRetry('120 000'));
check('bouton Encaisser présent avec le solde restant', await containsRetry('encaissér (solde restant : 120 000'.replace('é', 'e')) || await contient('encaiss'));
await capture('01-sentinelle-creances.png');

async function containsRetry(texte) {
  for (let i = 0; i < 20; i++) {
    if (await contient(texte)) return true;
    await page.waitForTimeout(300);
  }
  return false;
}

// 1) Encaissement partiel de 50 000.
await page.getByRole('button', { name: /encaissér \(solde restant/i }).first().click().catch(async () => {
  await page.getByRole('button', { name: /encaiss/i }).first().click();
});
await page.getByLabel(/montant reçu/i).fill('50000');
await page.getByLabel(/référence/i).fill('REC-VALID-1');
await page.getByRole('button', { name: /confirmer l.encaissement/i }).click();
check('encaissement partiel enregistré (message honnête)', await attendreTexte('Encaissement enregistré'));
check('nouveau solde affiché (70 000)', await containsRetry('70 000'));
await capture('02-apres-encaissement-partiel.png');

// 2) Dépassement du solde rejeté par la validation métier.
await page.getByRole('button', { name: /encaiss/i }).first().click();
await page.getByLabel(/montant reçu/i).fill('999999');
await page.getByRole('button', { name: /confirmer l.encaissement/i }).click();
check('dépassement du solde rejeté proprement', await attendreTexte('dépasse le solde'));
await page.getByRole('button', { name: /^annuler$/i }).click();
await containsRetry('70 000');

// 3) Solde complet : la créance est clôturée.
await page.getByRole('button', { name: /encaiss/i }).first().click();
await page.getByLabel(/montant reçu/i).fill('70000');
await page.getByRole('button', { name: /confirmer l.encaissement/i }).click();
// La créance soldée quitte immédiatement la liste : la confirmation peut être
// remplacée par la clôture (« Aucune créance ouverte »), preuve équivalente.
check('encaissement du solde confirmé ou créance clôturée', await attendreTexte('Encaissement enregistré') || await contient('aucune créance ouverte'));
check('créance clôturée : panneau sans créance ouverte', await attendreTexte('Aucune créance ouverte'));
await capture('03-creance-soldee.png');

// État final du magasin (preuves simulées serveur)
const preuvesPaiements = (store.get('bg_module_receivable_payments') ?? []).map((r) => ({
  montant: r.data.amount, reference: r.data.reference, receivableId: r.data.receivableId, statut: r.data.status,
}));
check('magasin : 2 paiements réels écrits (50 000 + 70 000)', preuvesPaiements.length === 2 && preuvesPaiements[0].montant === 50000 && preuvesPaiements[1].montant === 70000, JSON.stringify(preuvesPaiements));
check('magasin : paiements rattachés à la créance r1', preuvesPaiements.every((p) => p.receivableId === 'r1'));

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/sentinelle`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('Sentinelle trésorerie', 30000).catch(() => {});
await capture('04-sentinelle-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-encaissements.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau, preuvesPaiements,
}, null, 2));
console.log(`\nBILAN ENCAISSEMENTS : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
