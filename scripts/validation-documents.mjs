// Validation navigateur réelle — Priorité 1 : devis & factures partageables.
//
// Parcours complet exercé dans le vrai navigateur : création d'un devis
// depuis un client CRM → marquage envoyé → création d'un lien de partage
// sécurisé (RPC simulées = migration bg_document_shares appliquée dans le
// mock uniquement) → ouverture publique du lien (consultation enregistrée
// côté serveur) → acceptation du devis par le client → statut « Consulté »
// et « Accepté par le client » visibles côté vendeur → conversion en
// commande puis facture → émission → paiement partiel → paiement complet.
// Aucune écriture ne touche le projet Supabase réel.
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-documents.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-documents');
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

poser('bg_module_crm_contacts', [contact('c2', 'Moussa', 'Keïta'), contact('c1', 'Aïcha', 'Diarra')]);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', []);
poser('bg_module_catalog_products', [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 18500, cost: 14200, unit: 'sac', active: true, trackStock: true, initialStock: 20, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
]);
poser('bg_module_catalog_movements', []);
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

// Partages sécurisés simulant la migration bg_document_shares (mock uniquement)
const partagesServeur = new Map();
let compteurPartages = 0;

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
  if (url.includes('/rpc/bg_document_share_')) {
    let corps = {};
    try { corps = JSON.parse(route.request().postData() ?? '{}'); } catch { /* vide */ }
    if (url.includes('bg_document_share_create')) {
      const n = ++compteurPartages;
      const token = `tok-validation-${n}-${'x'.repeat(20)}`;
      const share = {
        id: `share-${n}`, workspace_id: corps.p_workspace_id ?? 'ws-demo',
        kind: corps.p_kind, document_ref: corps.p_document_ref,
        document_number: corps.p_document_number, snapshot: corps.p_snapshot,
        views: 0, first_viewed_at: null, last_viewed_at: null,
        response: null, responded_at: null, created_at: maintenant(), expires_at: null,
      };
      partagesServeur.set(token, share);
      return json(route, { share_id: share.id, token });
    }
    if (url.includes('bg_document_share_list')) {
      return json(route, { shares: [...partagesServeur.values()].map(({ snapshot, ...r }) => r) });
    }
    if (url.includes('bg_document_share_open')) {
      const share = partagesServeur.get(String(corps.p_token ?? ''));
      if (!share) return json(route, { code: 'PGRST', message: 'share_not_found' }, 400);
      share.views += 1;
      share.first_viewed_at = share.first_viewed_at ?? maintenant();
      share.last_viewed_at = maintenant();
      return json(route, { snapshot: share.snapshot, response: share.response, views: share.views });
    }
    if (url.includes('bg_document_share_respond')) {
      const share = partagesServeur.get(String(corps.p_token ?? ''));
      if (!share) return json(route, { code: 'PGRST', message: 'share_not_found' }, 400);
      share.response = corps.p_response;
      share.responded_at = maintenant();
      return json(route, { ok: true, response: share.response });
    }
  }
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
await page.goto(`${BASE}/app/business/documents`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Devis & factures ouvert', await attendreTexte('Devis & factures'));
check('partage sécurisé actif dans le mock (RPC)', await contient('Actif'));
await capture('01-documents-accueil.png');

// 1) Création d'un devis depuis un client CRM.
const formulaire = page.locator('form').first();
await formulaire.locator('select').first().selectOption('c2');
await formulaire.getByPlaceholder('Raison sociale affichée').fill('Traoré Distribution');
await formulaire.getByPlaceholder('Désignation').fill('Riz parfumé 25 kg');
await formulaire.getByPlaceholder('Qté').fill('2');
await formulaire.getByPlaceholder('Prix unit.').fill('18500');
await page.getByRole('button', { name: /Créer le devis/ }).click();
check('devis DEV créé et détail ouvert', await attendreTexte('DEV-'));
check('total du devis affiché (37 000)', await attendreTexte('37 000'));
check('brouillon non partageable sans envoi', await contient('ne se partage pas'));
await capture('02-devis-brouillon.png');

// 2) Marquage envoyé puis partage sécurisé.
await page.getByRole('button', { name: /Marquer envoyé/ }).click();
await page.waitForTimeout(1200);
check('devis marqué envoyé', await attendreTexte('envoyé'));
await page.getByRole('button', { name: /Partager \(lien sécurisé\)/ }).click();
await page.waitForTimeout(1500);
const zoneLien = page.locator('code').first();
const lienTexte = (await zoneLien.textContent().catch(() => '')) ?? '';
check('lien de partage sécurisé créé (#s=)', lienTexte.includes('#s=tok-validation-'), lienTexte.slice(0, 80));
await capture('03-devis-partage.png');

// 3) Ouverture publique du lien : consultation enregistrée + acceptation.
await page.goto(lienTexte.trim(), { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1500);
const textePublic = normaliser(await page.locator('[data-testid="partage-document"]').innerText({ timeout: 20000 }).catch(() => ''));
check('page publique : consultation enregistrée', textePublic.includes('consultation enregistrée'));
check('page publique : numéro de devis visible', textePublic.includes('dev-'));
await capture('04-page-publique-devis.png');

// Version imprimable / PDF depuis la page publique.
let popupPdfOk = false;
let detailPopup = '';
try {
  const popupPromise = page.waitForEvent('popup', { timeout: 8000 });
  await page.getByRole('button', { name: /Version imprimable/ }).click();
  const popup = await popupPromise;
  await popup.waitForTimeout(1200);
  const contenuPopup = await popup.content().catch(() => '');
  detailPopup = `longueur=${contenuPopup.length} DEV=${/DEV-/.test(contenuPopup)}`;
  popupPdfOk = /DEV-/.test(contenuPopup);
  await popup.close().catch(() => {});
} catch (e) { detailPopup = String(e).slice(0, 120); }
check('version imprimable/PDF générée depuis le lien', popupPdfOk, detailPopup);

await page.getByRole('button', { name: /Accepter le devis/ }).click();
await page.waitForTimeout(1500);
const texteApresReponse = normaliser(await page.locator('[data-testid="partage-document"]').innerText({ timeout: 10000 }).catch(() => ''));
check('réponse du client enregistrée', texteApresReponse.includes('réponse est enregistrée'));

// 4) Retour vendeur : consultation réelle + réponse client visibles.
await page.goto(`${BASE}/app/business/documents`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('DEV-', 30000).catch(() => {});
await page.locator('button', { hasText: 'DEV-' }).first().click().catch(() => {});
await page.waitForTimeout(800);
await page.getByRole('button', { name: /Actualiser les consultations/ }).click().catch(() => {});
await page.waitForTimeout(1500);
check('statut Consulté réel côté vendeur', await attendreTexte('consulté le'));
check('réponse « Accepté par le client » visible', await contient('accepté par le client'));
await capture('05-devis-consulte-accepte.png');

// 5) Marquage accepté → conversion commande → facture.
await page.getByRole('button', { name: /Marquer accepté/ }).click();
await page.waitForTimeout(1200);
await page.getByRole('button', { name: /Convertir en commande/ }).click();
await page.waitForTimeout(1500);
check('commande créée depuis le devis', await attendreTexte('CMD-'));
await page.getByRole('button', { name: /Créer la facture/ }).click();
await page.waitForTimeout(1500);
check('facture brouillon créée depuis la commande', await attendreTexte('FAC-'));

// 6) Émission puis paiement trop élevé rejeté, paiement partiel, solde.
await page.getByRole('button', { name: /Émettre la facture/ }).click();
await page.waitForTimeout(1500);
check('facture émise (encaissements débloqués)', await attendreTexte('reste dû'));
const champMontant = page.getByLabel('Montant', { exact: true }).first();
await champMontant.fill('999999');
await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
check('paiement supérieur au solde rejeté proprement', await attendreTexte('dépasse le solde'));
await champMontant.fill('10000');
await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
await page.waitForTimeout(1800);
check('paiement partiel enregistré (déjà payé 10 000)', await attendreTexte('déjà payé 10 000'));
await capture('06-facture-paiement-partiel.png');
await champMontant.fill('27000');
await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
await page.waitForTimeout(1800);
check('facture soldée après le solde', await attendreTexte('facture soldée'));
check('historique : paiements tracés', await contient('paiement enregistré'));

// État final du magasin (preuves serveur simulées)
const preuves = {
  devis: (store.get('bg_module_sales_quotes') ?? []).map((r) => ({ numero: r.data.number, statut: r.data.status })),
  commandes: (store.get('bg_module_sales_orders') ?? []).length,
  factures: (store.get('bg_module_sales_invoices') ?? []).map((r) => ({ numero: r.data.number, statut: r.data.status, receivableId: r.data.receivableId })),
  paiements: (store.get('bg_module_receivable_payments') ?? []).map((r) => r.data.amount),
  partagesServeur: [...partagesServeur.values()].map((s) => ({ numero: s.document_number, vues: s.views, reponse: s.response })),
  evenements: (store.get('bg2_document_events') ?? []).length,
};
check('magasin : 2 paiements réels écrits', preuves.paiements.length === 2, JSON.stringify(preuves.paiements));
check('magasin : consultation serveur comptée (≥1 vue)', (preuves.partagesServeur[0]?.vues ?? 0) >= 1);

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/documents`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('Devis & factures', 30000).catch(() => {});
await capture('07-documents-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-documents.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau, preuves,
}, null, 2));
console.log(`\nBILAN DOCUMENTS : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
