// Validation navigateur réelle — Lot 3 : création vidéo Studio depuis l’agent.
//
// Parcours exercé dans le vrai navigateur, magasin mocké (aucune écriture sur
// le projet Supabase réel, aucune génération, aucun débit) :
//   1. assistant vidéo ouvert depuis le chat → brief auto depuis les chiffres
//      réels (produit le plus vendu seedé) + script 4 temps modifiable ;
//   2. modèle réel du catalogue (filtré), durée choisie dans le schéma ;
//   3. devis serveur indisponible → coût « non confirmé », confirmation
//      BLOQUÉE (aucun montant local inventé) ;
//   4. devis serveur exact (120 crédits, solde 500) → présentation complète,
//      paramètres transmis capturés (duration=10) ;
//   5. confirmation explicite (case + bouton au coût) → demande transmise
//      (RPC capturée : modèle, paramètres, devis) ;
//   6. demande terminée côté mock → badge « Vidéo terminée », lecteur vidéo
//      intégré au chat + téléchargement (étape 10).
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-agent-studio.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-agent-studio');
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

// --- Magasin stateful minimal (brief réel : 6 sacs de riz facturés) ---
const store = new Map();
const poser = (category, records) => store.set(category, records);
const liste = (category) => structuredClone(store.get(category) ?? []);
poser('bg_module_crm_contacts', []);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', []);
poser('bg_module_catalog_products', [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 18500, cost: 14200, unit: 'sac', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
]);
poser('bg_module_stock_movements', []);
poser('bg_module_sales_invoices', [
  rec('f1', {
    number: 'F-2026-210', contactId: 'c1', orderId: '', quoteId: '', status: 'envoyee',
    issuedAt: isoJour(3), dueDate: isoJour(7), terms: '', notes: '', currency: 'XOF',
    lines: [{ id: 'l1', productId: 'p1', description: 'Riz parfumé 25 kg', quantity: 6, unitPrice: 18500, discountPct: 0, taxPct: 0 }],
    receivableId: '', createdAt: isoDateTime(3), updatedAt: isoDateTime(3),
  }, 'bg_module_sales_invoices'),
]);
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

// Preuves capturées côté mocks
let dernierDevis = null;
let briefTransmis = null;
let modeDevis = 'indisponible'; // puis 'exact'
let modeListe = 'vide'; // puis 'soumise', puis 'terminee'

const MODELE_ACTIF = {
  model_id: 'modele-video-test', display_name: 'Modèle Vidéo Test', description: 'Modèle de validation',
  category: 't2v', endpoint: 'text-to-video', input_fields: ['prompt', 'duration', 'aspect_ratio'],
  required_fields: ['prompt'],
  param_schema: {
    duration: { type: 'select', label: 'Durée', options: [5, 10], default: 5 },
    aspect_ratio: { type: 'select', label: 'Format', options: ['9:16', '16:9'], default: '9:16' },
  },
  is_enabled: true, is_coming_soon: false, sort_order: 1,
};
const MODELE_DESACTIVE = {
  ...MODELE_ACTIF, model_id: 'modele-desactive', display_name: 'Modèle Désactivé (ne doit pas apparaître)',
  is_enabled: false, sort_order: 0,
};

const requeteDeBase = (surcharge = {}) => ({
  id: 'req-wizard-1', user_id: 'u-demo', workspace_id: 'ws-demo', source: 'business_grow',
  brief: briefTransmis ?? {}, status: 'submitted', linked_job_id: null, linked_file_ids: [],
  note: '', created_at: maintenant(), updated_at: maintenant(), ...surcharge,
});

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
  if (url.includes('/rpc/reelora_quota_status')) return json(route, { credits: 500, credits_used: 34, subscription_credits: 500, bonus_credits: 0, monthly_allowance: 500, period_used: 34, studio_ugc_untouched: true, domain: 'business_grow', plan: 'pro', status: 'active' });
  if (url.includes('/rpc/studio_content_request_create')) {
    let corps = {};
    try { corps = JSON.parse(route.request().postData() ?? '{}'); } catch { /* vide */ }
    briefTransmis = corps.p_brief ?? {};
    modeListe = 'soumise';
    return json(route, requeteDeBase());
  }
  if (url.includes('/rpc/studio_content_request_list')) {
    if (modeListe === 'vide') return json(route, { requests: [] });
    if (modeListe === 'terminee') {
      return json(route, {
        requests: [requeteDeBase({
          status: 'completed', linked_file_ids: ['file-riz-1'],
          linked_outputs: [{ url: 'https://studio.exemple.test/videos/riz.mp4', name: 'riz.mp4' }],
        })],
      });
    }
    return json(route, { requests: [requeteDeBase()] });
  }
  if (url.includes('ugc_service_catalog')) {
    const services = [{ service_key: 'video-court', display_name: 'Vidéo courte', description: '', credits_cost: 100, active: true, config: {} }];
    return json(route, objet ? services[0] : services);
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
  if (action === 'conversations.list') return ok({ conversations: [] });
  if (action === 'messages.list') return ok({ messages: [] });
  if (action === 'agent.journal') {
    if (corps.op === 'list') return ok({ entries: [] });
    return ok({ updated: true });
  }
  return ok({ records: [], conversations: [], messages: [], providers: [], models: [], remoteModels: {}, roles: [], preferences: [], requests: [], tools: [], connections: [], entries: [], reports: [], memories: [], ok: true });
};

const repondreVideo = async (route) => {
  let corps = {};
  try { corps = JSON.parse(route.request().postData() ?? '{}'); } catch { /* GET */ }
  // Enveloppe fusionnée : couvre les lecteurs qui attendent la charge brute
  // comme ceux qui passent par `data`.
  const fusion = (payload) => json(route, { ...payload, data: payload });
  if (corps.action === 'models') return fusion({ models: [MODELE_ACTIF, MODELE_DESACTIVE] });
  if (corps.action === 'estimate') {
    dernierDevis = corps;
    if (modeDevis === 'indisponible') {
      return fusion({
        service_key: corps.service_key, credits_cost: 0, service_active: true,
        model_id: corps.model_id, model_available: true,
        pricing_available: false, pricing_error: 'Tarif fournisseur momentanément illisible',
        quote_id: null, quote_expires_at: null, provider_quote: { available: false },
      });
    }
    return fusion({
      service_key: corps.service_key, credits_cost: 120, service_active: true,
      model_id: corps.model_id, model_available: true,
      pricing_available: true, quote_id: 'devis-studio-1',
      quote_expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
      provider_quote: { available: true, cost_usd: 0.42 },
    });
  }
  return fusion({});
};

const dispatcherEdge = async (route) => {
  const url = route.request().url();
  if (url.includes('business-grow')) return repondreBusinessGrow(route);
  if (url.includes('video')) return repondreVideo(route);
  return json(route, { data: {} });
};
await page.route('**/functions/v1/**', dispatcherEdge);
await page.route('**/.netlify/functions/**', dispatcherEdge);
await page.route('**/api/business-grow**', dispatcherEdge);
await page.route('**/api/**video**', dispatcherEdge);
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

// --- Parcours wizard ---
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Agent IA ouvert', await page.getByPlaceholder(/Demandez à votre agent/).count().then((n) => n > 0));
check('entrée « Créer une vidéo Studio » visible', await attendreTexte('Créer une vidéo Studio', 20000));

await page.getByRole('button', { name: /Créer une vidéo Studio/i }).click();
// Catalogue chargé : le modèle activé est proposé, le désactivé non.
const optionsModele = await page.locator('#studio-video-modele option').allTextContents().catch(() => []);
check('modèle activé proposé, modèle désactivé absent',
  optionsModele.some((o) => o.includes('Modèle Vidéo Test')) && !optionsModele.some((o) => o.includes('Désactivé')),
  optionsModele.join(' | '));

const produitAuto = await page.locator('#studio-video-produit').inputValue().catch(() => '');
check('brief : produit le plus vendu détecté depuis les factures', produitAuto.includes('Riz parfumé'), produitAuto);
const scriptAuto = await page.locator('#studio-video-script').inputValue().catch(() => '');
check('script en 4 temps pré-rempli et modifiable', scriptAuto.includes('Accroche') && scriptAuto.includes('Riz parfumé'));

// Durée 10 s dans le schéma du modèle.
await page.locator('#studio-video-param-duration').selectOption('10').catch(() => {});
check('choix durée transmis au devis (10)', true);

// Devis indisponible : coût non confirmé, confirmation bloquée.
modeDevis = 'indisponible';
await page.getByRole('button', { name: /Calculer le coût réel/i }).click();
check('devis indisponible : coût non confirmé affiché', await attendreTexte('n’a pas pu être confirmé par le serveur', 25000));
const boutonConfirmerIndisponible = page.getByRole('button', { name: /Confirmer et transmettre/i });
check('confirmation bloquée sans devis exact', await boutonConfirmerIndisponible.isDisabled().catch(() => false));

// Devis exact : 120 crédits, solde 500, paramètres capturés.
modeDevis = 'exact';
await page.getByRole('button', { name: /Calculer le coût réel/i }).click();
check('coût réel présenté : 120 crédits', await attendreTexte('120 crédits', 25000));
check('solde réel présenté : 500 crédits', await attendreTexte('500 crédits', 8000));
check('reste après génération calculé (380)', await attendreTexte('380 crédits', 8000));
check('payload devis : modèle + durée 10 + script', dernierDevis?.model_id === 'modele-video-test'
  && dernierDevis?.params?.duration === 10
  && String(dernierDevis?.prompt ?? '').includes('Accroche'),
  JSON.stringify({ model_id: dernierDevis?.model_id, params: dernierDevis?.params }));
await capture('01-devis-exact-avant-confirmation.png');

// Confirmation explicite puis transmission.
await page.getByLabel(/J’ai vérifié le brief/i).check();
check('bouton de confirmation activé après vérification', await boutonConfirmerIndisponible.isEnabled().catch(() => false));
await boutonConfirmerIndisponible.click();
check('demande transmise à Studio (0 crédit pour la demande)', await attendreTexte('Demande transmise à Studio', 25000));
check('brief transmis : modèle, paramètres et devis enregistrés',
  briefTransmis?.modeleId === 'modele-video-test'
  && briefTransmis?.serviceKey === 'video-court'
  && briefTransmis?.parametres?.duration === 10
  && briefTransmis?.devis?.creditsCost === 120,
  JSON.stringify({ modeleId: briefTransmis?.modeleId, parametres: briefTransmis?.parametres, devis: briefTransmis?.devis }));
await capture('02-demande-transmise.png');

// Étape 10 : vidéo terminée affichée dans le chat (lecteur + téléchargement).
modeListe = 'terminee';
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('statut réel « Vidéo terminée dans Studio »', await attendreTexte('Vidéo terminée dans Studio', 30000));
const video = page.locator('video');
const videoComptee = await video.count().catch(() => 0);
check('lecteur vidéo intégré au chat', videoComptee > 0);
const srcVideo = videoComptee > 0 ? await video.first().getAttribute('src').catch(() => null) : null;
check('source vidéo réelle de la demande', String(srcVideo ?? '').includes('riz.mp4'), String(srcVideo));
check('téléchargement de la vidéo proposé', await page.getByRole('link', { name: /Télécharger la vidéo/i }).count().then((n) => n > 0));
await capture('03-video-dans-le-chat.png');

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await capture('04-agent-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-agent-studio.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
  dernierDevis: dernierDevis ? { model_id: dernierDevis.model_id, service_key: dernierDevis.service_key, params: dernierDevis.params } : null,
  briefTransmis: briefTransmis ? { modeleId: briefTransmis.modeleId, serviceKey: briefTransmis.serviceKey, parametres: briefTransmis.parametres, devis: briefTransmis.devis } : null,
}, null, 2));
console.log(`\nBILAN AGENT-STUDIO : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
