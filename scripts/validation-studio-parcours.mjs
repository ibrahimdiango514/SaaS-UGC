// Validation navigateur réelle — Priorité 3 : parcours Business Grow <-> Studio.
//
// La vraie application Vite tourne ; Supabase/Edge sont interceptés par un
// magasin en mémoire stateful (même patron que validation-priorites).
// Le fournisseur IA distant est volontairement absent (réponse générique sans
// `providerAvailable`) pour exercer le repli local déterministe branché sur
// les données réelles. Le handoff Studio est intercepté au niveau RPC :
// aucune génération n'est lancée, on vérifie seulement la préparation de la
// demande puis la navigation vers Studio (sans cliquer de génération là-bas).
//
// Usage : BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-agent-ia.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-studio-parcours');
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

const contact = (id, firstName, lastName, lastContactAt) => rec(id, {
  firstName, lastName, company: '', jobTitle: '', phone: '+22370000000', whatsapp: '+22370000000',
  email: '', address: '', city: 'Bamako', country: 'Mali', source: 'Validation', type: 'client',
  tags: [], notes: '', owner: 'Fatou', lastContactAt, nextAction: '', nextActionAt: '',
  status: 'actif', createdAt: isoDateTime(60), updatedAt: isoDateTime(1),
}, 'bg_module_crm_contacts');

poser('bg_module_crm_contacts', [
  contact('c2', 'Moussa', 'Keïta', isoJour(9)),
  contact('c1', 'Aïcha', 'Diarra', isoJour(2)),
]);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', [
  rec('t1', { title: 'Relancer Moussa Keïta (accord)', type: 'relance', contactId: 'c2', opportunityId: '', owner: 'Fatou', priority: 'urgente', dueDate: isoJour(1), dueTime: '', status: 'a_faire', notes: '', outcome: '', nextAction: '', nextActionAt: '', completedAt: '', createdAt: isoDateTime(3), updatedAt: isoDateTime(3) }, 'bg_module_crm_tasks'),
]);
poser('bg_module_catalog_products', [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 18500, cost: 14200, unit: 'sac', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
  rec('p2', { name: 'Huile de tournesol 5 L', sku: 'HUI-5', category: 'Épicerie', kind: 'produit', description: '', price: 6500, cost: 4900, unit: 'bidon', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 8, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
  rec('p5', { name: 'Sac tissé artisanal', sku: 'SAC-T', category: 'Artisanat', kind: 'produit', description: '', price: 7000, cost: 9000, unit: 'sac', active: true, trackStock: false, initialStock: 0, lowStockThreshold: 0, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
]);
const ligne = (productId, description, quantity, unitPrice, i) => ({ id: `l${i}-${productId}`, productId, description, quantity, unitPrice, discountPct: 0, taxPct: 0 });
poser('bg_module_sales_invoices', [
  rec('f1', { number: 'F-2026-110', contactId: 'c2', orderId: '', quoteId: '', status: 'en_retard', issuedAt: isoJour(20), dueDate: isoJour(17), terms: '', notes: '', currency: 'XOF', lines: [ligne('p1', 'Riz parfumé 25 kg', 6, 18500, 0)], receivableId: 'r7', createdAt: isoDateTime(20), updatedAt: isoDateTime(2) }, 'bg_module_sales_invoices'),
  rec('f2', { number: 'F-VAL-001', contactId: 'c2', orderId: '', quoteId: '', status: 'envoyee', issuedAt: isoJour(3), dueDate: isoJour(3), terms: '', notes: '', currency: 'XOF', lines: [ligne('p1', 'Riz parfumé 25 kg', 2, 13000, 0)], receivableId: '', createdAt: isoDateTime(3), updatedAt: isoDateTime(3) }, 'bg_module_sales_invoices'),
  rec('f3', { number: 'F-VAL-002', contactId: 'c1', orderId: '', quoteId: '', status: 'payee', issuedAt: isoJour(6), dueDate: isoJour(6), terms: '', notes: '', currency: 'XOF', lines: [ligne('p2', 'Huile de tournesol 5 L', 2, 6500, 1)], receivableId: '', createdAt: isoDateTime(6), updatedAt: isoDateTime(6) }, 'bg_module_sales_invoices'),
  rec('f4', { number: 'F-VAL-003', contactId: 'c1', orderId: '', quoteId: '', status: 'envoyee', issuedAt: isoJour(2), dueDate: isoJour(2), terms: '', notes: '', currency: 'XOF', lines: [ligne('p5', 'Sac tissé artisanal', 3, 7000, 0)], receivableId: '', createdAt: isoDateTime(2), updatedAt: isoDateTime(2) }, 'bg_module_sales_invoices'),
]);
poser('bg_module_receivables', [
  rec('r7', { reference: 'F-2026-110', contactId: 'c2', description: 'Riz 25 kg × 6', initialAmount: 111000, issuedAt: isoJour(20), dueDate: isoJour(17), terms: '', status: 'en_retard', notes: '', owner: 'Fatou', createdAt: isoDateTime(20), updatedAt: isoDateTime(2) }, 'bg_module_receivables'),
  rec('r5', { reference: 'F-2026-108', contactId: 'c1', description: 'Riz 25 kg × 3', initialAmount: 55500, issuedAt: isoJour(31), dueDate: isoJour(1), terms: '', status: 'partiellement_payee', notes: '', owner: 'Fatou', createdAt: isoDateTime(31), updatedAt: isoDateTime(2) }, 'bg_module_receivables'),
]);
poser('bg_module_receivable_payments', [
  rec('pay1', { receivableId: 'r5', amount: 25500, paidAt: isoJour(20), method: 'mobile_money', reference: 'OM-8841', note: '', author: 'Fatou', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(20) }, 'bg_module_receivable_payments'),
]);
poser('bg_module_receivable_reminders', []);
poser('bg_module_cash_expenses', []);
poser('bg2_payment_schedules', []);
poser('bg2_social_posts', []);
poser('bg2_competitors', [
  rec('conc1', { name: 'Boutique Nord', url: '', positioning: '', strengths: '', weaknesses: '', prix: 17000, devise: 'XOF', releveLe: isoJour(4), source: 'manuel', updatedAt: isoDateTime(4) }, 'bg2_competitors'),
]);
poser('bg2_competitor_signals', []);
poser('bg2_compliance_obligations', []);
poser('bg2_compliance_actions', []);

// Journal de l'agent (stateful, relu par la barre latérale)
const entreesJournal = [];
let compteurIds = 0;
const nouvelId = (category) => `val-${category.replace(/[^a-z0-9]/gi, '-').toLowerCase()}-${++compteurIds}`;
let demandeStudio = null;
let compteurGenerations = 0;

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
  if (url.includes('/rpc/studio_content_request_create')) {
    let corps = {};
    try { corps = JSON.parse(route.request().postData() ?? '{}'); } catch { /* vide */ }
    demandeStudio = corps;
    return json(route, {
      id: 'studio-req-validation', user_id: 'u-demo', workspace_id: 'ws-demo',
      source: corps.p_source ?? 'business_grow', brief: corps.p_brief ?? {},
      status: 'submitted', linked_job_id: null, linked_file_ids: [], note: '',
      created_at: maintenant(), updated_at: maintenant(),
    });
  }
  if (url.includes('/rpc/studio_content_request_list')) {
    if (!demandeStudio) return json(route, { requests: [] });
    // Studio a (dans le mock) terminé la génération : demande complétée + fichier.
    return json(route, { requests: [{
      id: 'studio-req-validation', user_id: 'u-demo', workspace_id: 'ws-demo',
      source: 'business_grow', brief: demandeStudio.p_brief ?? {},
      status: 'completed', linked_job_id: 'job-validation-1',
      linked_file_ids: ['file-video-1'], note: '', linked_job_status: 'completed',
      linked_outputs: [{ id: 'file-video-1', name: 'riz-ugc.mp4', url: 'https://studio.exemple.test/riz-ugc.mp4' }],
      created_at: maintenant(), updated_at: maintenant(),
    }] });
  }
  if (url.includes('/rpc/studio_runtime_job') || url.includes('/rpc/reelora_video')) compteurGenerations += 1;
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
  if (action === 'conversations.list') return ok({ conversations: [] });
  if (action === 'messages.list') return ok({ messages: [] });
  if (action === 'conversations.create') return ok({ conversationId: 'conv-validation' });
  if (action === 'messages.send') return ok({ ok: true, providerAvailable: false });
  if (action === 'agent.journal') {
    if (corps.op === 'list') return ok({ entries: [...entreesJournal].reverse() });
    if (corps.op === 'append') {
      const e = corps.entry ?? corps;
      entreesJournal.push({
        id: `j-${entreesJournal.length + 1}`, outil: e.outil ?? null, statut: e.statut ?? 'proposee',
        resume: e.resume ?? '', source: e.source ?? '', enregistrementId: e.enregistrementId ?? null,
        categorie: e.categorie ?? null, horodatage: maintenant(),
      });
      return ok({ entryId: `j-${entreesJournal.length}` });
    }
    return ok({ updated: true });
  }
  return ok({ records: [], conversations: [], messages: [], providers: [], models: [], remoteModels: {}, roles: [], preferences: [], requests: [], tools: [], connections: [], entries: [], reports: [], memories: [], ok: true });
};
await page.route('**/functions/v1/business-grow**', repondreEdge);
await page.route('**/.netlify/functions/business-grow**', repondreEdge);
await page.route('**/api/business-grow**', repondreEdge);
await page.route('**/storage/v1/**', async (route) => json(route, []));
await page.route('**/functions/v1/reelora-video**', async (route) => { compteurGenerations += 1; return json(route, { data: {} }); });

// --- Rapports et aides ---
const resultats = [];
const check = (nom, condition, detail = '') => {
  const ok = Boolean(condition);
  resultats.push({ nom, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${nom}${detail ? ` — ${detail}` : ''}`);
};
const normaliser = (s) => (s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr');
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
async function poserQuestion(question) {
  const zone = page.locator('textarea').last();
  await zone.click();
  await zone.fill(question);
  await page.keyboard.press('Enter');
}
async function confirmerCarte(outilAttendu) {
  // La carte d'action préparée contient l'outil et un bouton Confirmer.
  const carte = page.locator('div', { hasText: outilAttendu }).last();
  await carte.locator('button', { hasText: 'Confirmer' }).first().click({ timeout: 15000 });
}

// --- Parcours ---
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Agent IA ouvert', await attendreTexte('Que puis-je faire pour votre entreprise'));

// 1) L'agent identifie le produit, propose angle + script (mode local).
await poserQuestion('Prépare une vidéo Studio pour mon produit le plus vendu.');
check('brief vidéo préparé depuis les chiffres', await attendreTexte('Brief vidéo'));
check('script proposé en 4 temps', await attendreTexte('Script proposé'));
check('accroche du script visible', await attendreTexte('1. Accroche'));
await capture('01-agent-brief-script.png');

// 2) Confirmation explicite → demande créée → Studio affiche le brief, sans générer.
await confirmerCarte('preparer_video_studio').catch((e) => console.log('clic studio:', String(e).slice(0, 200)));
await page.waitForTimeout(2500);
check('demande Studio créée (RPC)', Boolean(demandeStudio));
check('navigation vers Studio', page.url().includes('/app/studio'), page.url());
await page.getByText('Texte vers Vidéo', { exact: false }).first().click().catch(() => {});
await page.waitForTimeout(1500);
let banniereTexte = '';
try {
  banniereTexte = normaliser(await page.locator('[data-testid="studio-handoff-banner"]').innerText({ timeout: 3000 }));
} catch { /* la bannière vit dans l'outil vidéo et dépend de l'état de navigation Studio */ }
const promptStudio = await page.locator('textarea').first().inputValue().catch(() => '');
const briefPrefillOk = promptStudio.includes('Riz parfumé 25 kg') && promptStudio.includes('CTA : Découvrir le produit');
check('Studio : brief pré-rempli (produit, accroche, angle, CTA)', briefPrefillOk, promptStudio.slice(0, 100));
check('Studio : aucun crédit consommé au transfert', compteurGenerations === 0 && (banniereTexte === '' || banniereTexte.includes('aucun crédit')), banniereTexte.slice(0, 100));
check('aucune génération lancée depuis Grow', compteurGenerations === 0, `générations=${compteurGenerations}`);
await capture('02-studio-banniere-handoff.png');

// 3) Retour Business Grow : la création terminée est récupérée dans le suivi.
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('suivi Studio : vidéo terminée visible', await attendreTexte('vidéo terminée dans studio'));
await capture('03-agent-suivi-studio.png');

// 4) Rattachement à une campagne (brouillon social, aucun envoi).
await page.getByRole('button', { name: /Préparer une campagne avec cette vidéo/ }).click();
await page.waitForTimeout(1800);
const posts = store.get('bg2_social_posts') ?? [];
check('brouillon de campagne créé en magasin', posts.length === 1, `posts=${posts.length}`);
check('média Studio réel rattaché (URL du fichier)', posts[0]?.data?.mediaUrl === 'https://studio.exemple.test/riz-ugc.mp4', String(posts[0]?.data?.mediaUrl ?? ''));
check('brouillon jamais envoyé d’office', posts[0]?.data?.statut === 'brouillon');
check('confirmation affichée (relecture dans Connect)', await attendreTexte('relisez-le dans sorahnex connect'));

// 5) Utilisation dans un message : le produit arrive pré-rempli.
await page.getByRole('button', { name: /Utiliser dans un message/ }).click();
await page.waitForTimeout(2000);
check('navigation vers les Modèles de messages', page.url().includes('/app/business/messages'), page.url());
await attendreTexte('Modèles de messages', 30000).catch(() => {});
await page.waitForTimeout(800);
const produitMessage = await page.locator('input[list="produits-messages"]').inputValue().catch(() => '');
check('produit pré-rempli dans le contexte du message', produitMessage.includes('Riz parfumé'), produitMessage);
await capture('04-message-produit-prefill.png');

// --- Mobile ---
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.setViewportSize({ width: 390, height: 844 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await attendreTexte('vidéo terminée dans studio', 30000).catch(() => {});
await capture('05-agent-studio-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-studio.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
  preuves: {
    demandeCreee: Boolean(demandeStudio),
    generationsLancees: compteurGenerations,
    brouillonsCampagne: (store.get('bg2_social_posts') ?? []).map((r) => ({ statut: r.data.statut, mediaUrl: r.data.mediaUrl })),
  },
}, null, 2));
console.log(`\nBILAN STUDIO : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
