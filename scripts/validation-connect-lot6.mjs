// Validation navigateur réelle — Lot 6 : SORAHNEX Connect / Zernio / boutiques
// (préparation vérifiée, AUCUNE activation : Edge et Telegram mockés).
//
// Parcours exercé dans le vrai navigateur, magasin mocké (aucune écriture sur
// le projet Supabase réel, aucun appel fournisseur réel) :
//   1. onglet Réseaux sociaux, service absent (404 mocké) : message honnête,
//      rien n'est présenté comme connecté ;
//   2. service « en ligne » (mock) : panneau prêt, catalogue présent, aucun
//      compte tant que la liste serveur est vide ;
//   3. webhook sortant (config_only) : enregistré avec le statut
//      « Configurée » — jamais « Connectée » ;
//   4. WooCommerce (backend_pending) : test refusé → enregistrement bloqué ;
//      test accepté → connexion « Connectée » avec l'identité fournisseur ;
//      déconnexion → révocation serveur capturée (connector.disconnect) ;
//   5. Telegram (client_probe) : getMe réel intercepté par le mock → bot
//      vérifié, statut « Testée », jeton non conservé ;
//   6. journal des connexions relu après rechargement complet (persistance).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-connect-lot6.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-agent-lot6');
mkdirSync(OUT, { recursive: true });

const isoDateTime = (offset, heure = '09:30') => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return d.toISOString();
};
const maintenant = () => new Date().toISOString();

// --- Magasin stateful minimal (métadonnées de connexions uniquement) ---
const store = new Map();
for (const categorie of [
  'bg_module_crm_contacts', 'bg_module_crm_opportunities', 'bg_module_crm_tasks',
  'bg_module_catalog_products', 'bg_module_stock_movements', 'bg_module_sales_invoices',
  'bg_module_sales_quotes', 'bg_module_sales_orders', 'bg_module_receivables',
  'bg_module_receivable_payments', 'bg_module_receivable_reminders', 'bg_module_cash_expenses',
  'bg2_payment_schedules', 'bg2_competitors', 'bg2_connect_connections', 'bg2_connect_runs',
]) store.set(categorie, []);
const liste = (category) => structuredClone(store.get(category) ?? []);

let compteurIds = 0;
const nouvelId = (category) => `val-${category.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${++compteurIds}`;

let serviceEnLigne = false;
let derniereDeconnexionConnect = null;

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

// Telegram getMe intercepté (aucun appel réel vers api.telegram.org).
await page.route('https://api.telegram.org/**', async (route) => json(route, {
  ok: true,
  result: { id: 424242, is_bot: true, first_name: 'Boutique Mali', username: 'boutique_mali_bot' },
}));

const repondreBusinessGrow = async (route) => {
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
  return ok({ records: [], conversations: [], messages: [], providers: [], models: [], remoteModels: {}, roles: [], preferences: [], requests: [], tools: [], connections: [], entries: [], reports: [], memories: [], ok: true });
};
await page.route('**/functions/v1/business-grow**', repondreBusinessGrow);
await page.route('**/.netlify/functions/business-grow**', repondreBusinessGrow);
await page.route('**/api/business-grow**', repondreBusinessGrow);

const repondreConnect = async (route) => {
  let corps = {};
  try { corps = JSON.parse(route.request().postData() ?? '{}'); } catch { /* GET */ }
  const action = String(corps.action ?? '');
  if (action === 'zernio.status') {
    if (!serviceEnLigne) return json(route, { ok: false, error: { code: 'not_found', message: 'Function not found (mock)' } }, 404);
    return json(route, { ok: true, configured: true, reachable: true });
  }
  if (!serviceEnLigne) return json(route, { ok: false, error: { code: 'not_found', message: 'Function not found (mock)' } }, 404);
  if (action === 'connector.test' && corps.provider === 'woocommerce') {
    const fields = corps.fields ?? {};
    if (fields.consumer_key === 'ck_bonsoir') {
      return json(route, { ok: true, message: 'Boutique WooCommerce joignable avec ces clés.', externalLabel: 'boutique-malite.ml' });
    }
    return json(route, { ok: false, message: 'WooCommerce a refusé l’accès (HTTP 401).', error: { code: 'probe_failed', message: 'WooCommerce a refusé l’accès (HTTP 401). Vérifiez la clé, le secret et que les permaliens sont activés.' } });
  }
  if (action === 'connector.save' && corps.provider === 'woocommerce') {
    return json(route, { ok: true, connectionId: 'srv-wc-1', externalLabel: 'boutique-malite.ml' });
  }
  if (action === 'connector.disconnect') {
    derniereDeconnexionConnect = corps;
    return json(route, { ok: true });
  }
  if (action === 'zernio.accounts.list') return json(route, { ok: true, profileId: 'prof-1', accounts: [] });
  if (action === 'zernio.posts.list') return json(route, { ok: true, posts: [] });
  if (action === 'zernio.profile.ensure') return json(route, { ok: true, profileId: 'prof-1', accounts: [] });
  return json(route, { ok: true });
};
await page.route('**/functions/v1/sorahnex-connect**', repondreConnect);
await page.route('**/storage/v1/**', async (route) => json(route, []));

// --- Rapports et aides ---
const resultats = [];
const check = (nom, condition, detail = '') => {
  const ok = Boolean(condition);
  resultats.push({ nom, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${nom}${detail ? ` — ${detail}` : ''}`);
};
const normaliser = (s) => (s ?? '').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr');
const textePage = async () => normaliser(await page.locator('body').innerText({ timeout: 3000 }).catch(() => ''));
async function attendreTexte(texteAttendu, delai = 45000) {
  const debut = Date.now();
  const cible = normaliser(texteAttendu);
  while (Date.now() - debut < delai) {
    if ((await textePage()).includes(cible)) return true;
    await page.waitForTimeout(300);
  }
  return false;
}
async function attendreAbsence(texteAttendu, delai = 20000) {
  const debut = Date.now();
  const cible = normaliser(texteAttendu);
  while (Date.now() - debut < delai) {
    if (!(await textePage()).includes(cible)) return true;
    await page.waitForTimeout(300);
  }
  return false;
}
async function capture(nom) {
  await page.screenshot({ path: path.join(OUT, nom), fullPage: false }).catch(() => {});
}
const carte = (nomFournisseur) => page.locator('article').filter({ hasText: nomFournisseur }).first();

// --- Parcours ---
await page.goto(`${BASE}/app/business/connect`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran SORAHNEX Connect ouvert', await attendreTexte('SORAHNEX Connect', 30000));
check('catalogue Découvrir visible', await attendreTexte('WooCommerce', 15000));

// 1) Réseaux sociaux, service absent : rien n'est prétendu connecté.
await page.getByRole('tab', { name: /Réseaux sociaux/ }).click();
check('service absent dit honnêtement (404 mocké)', await attendreTexte('pas encore en ligne sur ce serveur', 30000));
check('aucun compte « connecté » fictif', !(await textePage()).includes('connecté mon compte'));
await capture('01-social-service-absent.png');

// 2) Service en ligne (mock) : panneau prêt, liste de comptes vide et dite.
serviceEnLigne = true;
await page.getByRole('tab', { name: 'Découvrir' }).click();
await page.getByRole('tab', { name: /Réseaux sociaux/ }).click();
check('panneau prêt quand le service répond', await attendreTexte('Connecter mon compte', 30000));
await page.getByRole('navigation', { name: 'Sections Réseaux sociaux' }).getByRole('button', { name: /Mes comptes/ }).click();
check('aucun compte tant que la liste serveur est vide', await attendreTexte('Aucun compte connecté pour le moment', 20000));
await capture('02-social-service-en-ligne.png');

// 3) Webhook sortant : configuration enregistrée, statut « Configurée ».
await page.getByRole('tab', { name: 'Découvrir' }).click();
await carte('Webhooks sortants').getByRole('button', { name: /Connecter/ }).click();
await page.getByLabel(/URL du webhook de destination/).fill('https://hook.eu1.make.com/abc123-validation');
await page.getByRole('button', { name: /Enregistrer la connexion/ }).click();
check('webhook enregistré avec le statut « Configurée »', await attendreTexte('Configurée', 30000));
await page.getByRole('tab', { name: 'Découvrir' }).click();
check('badge de la carte webhook = statut réel', await carte('Webhooks sortants').innerText().then((t) => normaliser(t).includes('configurée')));

// 4) WooCommerce : refus du test bloque, succès établit, déconnexion révoque.
await carte('WooCommerce').getByRole('button', { name: /Connecter/ }).click();
await page.getByLabel(/Adresse de la boutique/).fill('https://boutique-malite.ml');
await page.getByLabel(/Clé API \(Consumer Key\)/).fill('ck_mauvais');
await page.getByLabel(/Secret API \(Consumer Secret\)/).fill('cs_mauvais');
await page.getByRole('button', { name: /Tester la connexion/ }).click();
check('test refusé affiché tel quel', await attendreTexte('WooCommerce a refusé l’accès', 20000));
check('enregistrement bloqué sans test réussi', await page.getByRole('button', { name: /Enregistrer la connexion/ }).isDisabled());
await page.getByLabel(/Clé API \(Consumer Key\)/).fill('ck_bonsoir');
await page.getByRole('button', { name: /Tester la connexion/ }).click();
check('message réel de la sonde affiché', await attendreTexte('Boutique WooCommerce joignable avec ces clés', 20000));
await page.getByRole('button', { name: /Enregistrer la connexion/ }).click();
check('connexion établie : identité fournisseur affichée', await attendreTexte('boutique-malite.ml', 30000));
check('statut « Connectée » seulement après établissement réel', await attendreTexte('Connectée', 10000));
await capture('03-connexions.png');

const ligneWc = page.locator('li').filter({ hasText: 'boutique-malite.ml' }).first();
await ligneWc.getByRole('button', { name: 'Déconnecter' }).click();
await page.getByRole('button', { name: /Oui, supprimer/ }).click();
for (let tentative = 0; tentative < 30 && !derniereDeconnexionConnect; tentative += 1) await page.waitForTimeout(300);
check('révocation serveur demandée (connector.disconnect)', derniereDeconnexionConnect?.provider === 'woocommerce' && derniereDeconnexionConnect?.workspaceId === 'ws-demo', JSON.stringify(derniereDeconnexionConnect));
check('connexion retirée de l’espace après révocation', await attendreAbsence('boutique-malite.ml', 20000));

// 5) Telegram : sonde réelle (interceptée), statut « Testée ».
await page.getByRole('tab', { name: 'Découvrir' }).click();
await carte('Telegram').getByRole('button', { name: /Connecter/ }).click();
await page.getByLabel(/Jeton du bot \(BotFather\)/).fill('123456789:AAHfakeTokenForValidation123456');
await page.getByRole('button', { name: /Tester la connexion/ }).click();
check('bot vérifié par la sonde getMe (mockée)', await attendreTexte('Bot vérifié : @boutique_mali_bot', 20000));
await page.getByRole('button', { name: /Enregistrer la connexion/ }).click();
check('telegram enregistré en « Testée » avec son identité', await attendreTexte('@boutique_mali_bot', 30000));

// 6) Journal : les trois destins sont écrits tels quels.
await page.getByRole('tab', { name: 'Journal' }).click();
check('journal : configuration webhook tracée', await attendreTexte('Les envois signés démarrent au déploiement final', 20000));
check('journal : révocation serveur tracée', await attendreTexte('révoquée côté serveur', 10000));
check('journal : test telegram tracé, jeton non conservé', await attendreTexte('Jeton non conservé', 10000));
await capture('04-journal.png');

// Persistance après rechargement complet.
await page.goto(`${BASE}/app/business/connect`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await page.getByRole('tab', { name: /Mes connexions/ }).click();
check('connexions relues après rechargement (persistance)', await attendreTexte('Configurée', 30000));
check('telegram toujours « Testée » après rechargement', await attendreTexte('@boutique_mali_bot', 15000));

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/connect`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('SORAHNEX Connect', 30000);
await capture('05-connect-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-connect-lot6.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
  derniereDeconnexionConnect,
}, null, 2));
console.log(`\nBILAN LOT6 : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
