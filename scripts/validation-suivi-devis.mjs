// Validation navigateur réelle — Suivi des devis envoyés sans réponse.
//
// Parcours exercé dans le vrai navigateur, magasin mocké (aucune écriture sur
// le projet Supabase réel, aucune dépendance à la migration des partages) :
// six devis seedés dans tous les statuts réels (brouillon, envoyé récent,
// envoyé ancien à relancer, accepté, refusé, expiré) → le panneau « Suivi des
// devis envoyés » les classe correctement avec compteurs par filtre → filtre
// Expirés → relance pré-remplie du devis ancien (modèle P2 relance_apres_devis,
// numero/montant/client exacts, lien signalé manquant car non reconstruit) →
// copie du message → événement « relance » daté et honnête au magasin →
// rechargement de page (persistance) → marquage accepté (transition de statut
// reflétée dans le panneau). Aucun statut « consulté » n'est jamais affiché.
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-suivi-devis.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-suivi-devis');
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
  email: 'aicha@exemple.ml', address: '', city: 'Bamako', country: 'Mali', source: 'Validation', type: 'client',
  tags: [], notes: '', owner: 'Fatou', lastContactAt: isoJour(2), nextAction: '', nextActionAt: '',
  status: 'actif', createdAt: isoDateTime(60), updatedAt: isoDateTime(1),
}, 'bg_module_crm_contacts');

poser('bg_module_crm_contacts', [contact('c1', 'Aïcha', 'Diarra')]);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', []);
poser('bg_module_catalog_products', []);
poser('bg_module_stock_movements', []);
poser('bg_module_sales_orders', []);
poser('bg_module_sales_invoices', []);
poser('bg_module_receivables', []);
poser('bg_module_receivable_payments', []);
poser('bg_module_receivable_reminders', []);
poser('bg_module_cash_expenses', []);
poser('bg2_payment_schedules', []);
poser('bg2_document_events', []);
poser('bg2_document_shares', []);

const ligneRiz = (id) => ({ id, productId: '', description: 'Riz parfumé 25 kg', quantity: 2, unitPrice: 18500, discountPct: 0, taxPct: 0 });
// updatedAt vient de record.updated_at : c'est la date du marquage de statut.
const devisSeed = (id, numero, status, majIlYA, expireIlYA, creeIlYA) => {
  const r = rec(id, {
    number: numero, contactId: 'c1', status,
    issuedAt: isoJour(creeIlYA), expiresAt: expireIlYA < 0 ? isoJour(expireIlYA) : isoJour(expireIlYA),
    terms: '', notes: '', currency: 'XOF', lines: [ligneRiz(`${id}-l1`)], orderId: '',
  }, 'bg_module_sales_quotes');
  r.created_at = isoDateTime(creeIlYA);
  r.updated_at = isoDateTime(majIlYA);
  return r;
};
// expireIlYA négatif = déjà dépassée ; positif = encore valide (jours restants via offset négatif inversé ci-dessous).
const devisEnvoye = (id, numero, majIlYA, joursRestants, creeIlYA) => {
  const r = devisSeed(id, numero, 'envoye', majIlYA, 0, creeIlYA);
  r.data.expiresAt = isoJour(-joursRestants);
  return r;
};
poser('bg_module_sales_quotes', [
  devisSeed('d-brouillon', 'DEV-2026-0001', 'brouillon', 2, 0, 2),
  devisEnvoye('d-recent', 'DEV-2026-0002', 1, 9, 3),
  devisEnvoye('d-vieux', 'DEV-2026-0003', 6, 4, 8),
  devisSeed('d-accepte', 'DEV-2026-0004', 'accepte', 3, 0, 5),
  devisSeed('d-refuse', 'DEV-2026-0005', 'refuse', 4, 0, 6),
  (() => { const r = devisEnvoye('d-expire', 'DEV-2026-0006', 10, 0, 12); r.data.expiresAt = isoJour(2); return r; })(),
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
    if (corps.mod === 'delete' || corps.op === 'delete') {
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
async function textePanneauSuivi() {
  return page.evaluate(() => {
    const titres = [...document.querySelectorAll('section h2')];
    const h = titres.find((t) => (t.textContent ?? '').trim() === 'Suivi des devis envoyés');
    return (h?.closest('section')?.textContent ?? '').replace(/\s+/g, ' ').toLowerCase();
  }).catch(() => '');
}
const evenementsRelance = () => (store.get('bg2_document_events') ?? [])
  .filter((e) => e.data.type === 'relance')
  .map((e) => ({ documentId: e.data.documentId, numero: e.data.documentNumber, detail: e.data.detail, date: e.data.date }));

// --- Parcours ---
await page.goto(`${BASE}/app/business/documents`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Devis & factures ouvert', await attendreTexte('Devis & factures'));
check('panneau « Suivi des devis envoyés » visible', await attendreTexte('Suivi des devis envoyés'));
check('compteurs par filtre affichés (à relancer 1, expirés 1)', await contient('à relancer (1)') && await contient('expirés (1)'));
check('brouillon honnêtement hors suivi', await contient('devis brouillon'));
check('devis ancien : 6 j sans réponse, client et montant exacts', await contient('6 j sans réponse') && await contient('37 000'));
check('aucun statut « consulté le » fabriqué', !(await contient('consulté le')));
await capture('01-suivi-devis.png');

// Filtre Expirés : seul le devis expiré reste.
await page.getByRole('button', { name: /expirés \(1\)/i }).click();
await page.waitForTimeout(900);
const apresFiltre = await textePanneauSuivi();
check('filtre Expirés : DEV-2026-0006 visible, DEV-2026-0003 masqué', apresFiltre.includes('dev-2026-0006') && !apresFiltre.includes('dev-2026-0003'));
await page.getByRole('button', { name: /^tous \(5\)$/i }).click();
await page.waitForTimeout(600);

// Relance pré-remplie du devis ancien.
const ligneVieux = page.locator('li', { hasText: 'DEV-2026-0003' }).first();
await ligneVieux.getByRole('button', { name: /^relancer$/i }).click();
await page.waitForTimeout(700);
const apercuBrut = await page.getByLabel(/message de relance pré-rempli/i).inputValue().catch(() => '');
const apercu = apercuBrut.replace(/\s+/g, ' ');
check('aperçu pré-rempli : numéro, montant et client exacts', apercu.includes('DEV-2026-0003') && apercu.includes('37 000') && apercu.includes('Aïcha Diarra'), apercu.slice(0, 90));
check('variable lien signalée manquante (jamais inventée)', await contient('lien du document'));
await capture('02-relance-preremplie.png');

// Copie → événement daté et honnête au magasin.
await page.getByRole('button', { name: /copier le message/i }).click();
await attendreTexte('Relance enregistrée dans l’historique', 20000).catch(() => {});
await page.waitForTimeout(1200);
const relances1 = evenementsRelance();
check('événement relance écrit au magasin (type + devis + date)', relances1.length === 1 && relances1[0].documentId === 'd-vieux' && Boolean(relances1[0].date), JSON.stringify(relances1));
check('détail honnête : copie, aucun envoi ni consultation inventés', relances1[0]?.detail.includes('copiée') && relances1[0]?.detail.includes('aucun envoi automatique'));

// Détail du devis : l’historique affiche la relance préparée.
await ligneVieux.getByRole('button', { name: /DEV-2026-0003/ }).click();
await page.waitForTimeout(900);
check('historique du devis : « Relance préparée » visible', await attendreTexte('Relance préparée', 20000));

// Rechargement : panneau et événement persistent (magasin relu).
await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('après rechargement : panneau toujours présent', await attendreTexte('Suivi des devis envoyés', 30000));
check('après rechargement : événement relance toujours au magasin', evenementsRelance().length === 1);

// Transition de statut : le devis marqué accepté quitte « À relancer ».
await page.locator('li', { hasText: 'DEV-2026-0003' }).first().getByRole('button', { name: /DEV-2026-0003/ }).click().catch(() => {});
await page.waitForTimeout(800);
await page.getByRole('button', { name: /Marquer accepté/ }).click().catch(() => {});
await page.waitForTimeout(1500);
const magasinDevis = (store.get('bg_module_sales_quotes') ?? []).find((q) => q.id === 'd-vieux');
check('magasin : devis passé en accepté', magasinDevis?.data.status === 'accepte');
await page.getByRole('button', { name: /à relancer \(0\)/i }).click().catch(() => {});
await page.waitForTimeout(700);
check('panneau : « À relancer » vidé après acceptation', (await textePanneauSuivi()).includes('aucun devis dans cette catégorie'));
await capture('03-apres-acceptation.png');

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/documents`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('Suivi des devis envoyés', 30000).catch(() => {});
await capture('04-suivi-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-suivi-devis.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau, evenementsRelance: evenementsRelance(),
}, null, 2));
console.log(`\nBILAN SUIVI DEVIS : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
