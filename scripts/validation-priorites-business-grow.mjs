// Validation navigateur réelle des priorités P1–P4 Business Grow.
//
// Le navigateur charge la vraie application Vite. Les appels Supabase/Edge
// sont interceptés par un magasin en mémoire stateful : les créations,
// modifications et suppressions de l'interface sont relues après
// rechargement, sans écrire dans le projet Supabase réel et sans déploiement.
// Usage : node scripts/validation-priorites-business-grow.mjs
// Environnement : BG_BASE_URL (défaut http://127.0.0.1:5175),
//                 BG_VALIDATION_OUT (défaut docs/validation-priorites-business-grow)
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5175').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-priorites-business-grow');
mkdirSync(OUT, { recursive: true });

const isoJour = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  return d.toISOString().slice(0, 10);
};
const isoDateTime = (offset, heure = '09:30') => `${isoJour(offset)}T${heure}:00Z`;
const AUJ = isoJour(0);
const FUTUR_10 = isoJour(-10);
const maintenant = () => new Date().toISOString();
const rec = (id, data, categories) => ({
  id, category: categories, data: structuredClone(data),
  created_at: isoDateTime(5), updated_at: isoDateTime(1), user_id: 'u-demo', workspace_id: 'ws-demo',
});

// --- Magasin stateful (une seule source lue par `list`) ---
const store = new Map();
const poser = (category, records) => store.set(category, records.map((r) => rec(r.id, r.data, category)));
const liste = (category) => structuredClone(store.get(category) ?? []);

const contact = (id, firstName, lastName, type, city, phone, lastContactAt, nextAction, nextActionAt, extra = {}) => rec(id, {
  firstName, lastName, company: '', jobTitle: '', phone, whatsapp: phone, email: '', address: '',
  city, country: 'Mali', source: 'Validation', type, tags: [], notes: '', owner: 'Fatou',
  lastContactAt, nextAction, nextActionAt, status: 'actif', createdAt: isoDateTime(60), updatedAt: isoDateTime(1), ...extra,
}, 'bg_module_crm_contacts');

poser('bg_module_crm_contacts', [
  contact('c2', 'Moussa', 'Keïta', 'client', 'Kayes', '+22366223344', isoJour(9), 'Proposer l’accord échelonné', isoJour(1)),
  contact('c1', 'Aïcha', 'Diarra', 'client', 'Bamako', '+22370111223', isoJour(2), 'Rappeler pour la commande de riz', AUJ),
  contact('c5', 'Mariam', 'Coulibaly', 'client', 'Bamako', '+22370198765', isoJour(1), 'Livraison demain', isoJour(-1)),
  contact('c4', 'Ibrahim', 'Touré', 'prospect', 'Sikasso', '+22390112233', '', '', ''),
]);
poser('bg_module_crm_opportunities', [
  rec('o2', { title: 'Approvisionnement boutique Kayes', contactId: 'c2', stage: 'negociation', amount: 800000, currency: 'XOF', probability: 80, expectedCloseAt: isoJour(3), owner: 'Fatou', product: '', source: '', notes: '', lostReason: '', nextAction: 'Envoyer le devis', nextActionAt: AUJ, createdAt: isoDateTime(20), updatedAt: isoDateTime(2) }, 'bg_module_crm_opportunities'),
  rec('o3', { title: 'Nouvelle cliente Instagram', contactId: 'c4', stage: 'proposition', amount: 90000, currency: 'XOF', probability: 45, expectedCloseAt: isoJour(-7), owner: 'Moussa', product: '', source: 'Instagram', notes: '', lostReason: '', nextAction: '', nextActionAt: '', createdAt: isoDateTime(4), updatedAt: isoDateTime(4) }, 'bg_module_crm_opportunities'),
]);
poser('bg_module_crm_tasks', [
  rec('t1', { title: 'Relancer Moussa Keïta (accord)', type: 'relance', contactId: 'c2', opportunityId: '', owner: 'Fatou', priority: 'urgente', dueDate: isoJour(1), dueTime: '', status: 'a_faire', notes: '', outcome: '', nextAction: '', nextActionAt: '', completedAt: '', createdAt: isoDateTime(3), updatedAt: isoDateTime(3) }, 'bg_module_crm_tasks'),
]);
poser('bg_module_catalog_products', [
  rec('p1', { name: 'Riz parfumé 25 kg', sku: 'RIZ-25', category: 'Épicerie', kind: 'produit', description: '', price: 18500, cost: 14200, unit: 'sac', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 10, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
  rec('p2', { name: 'Huile de tournesol 5 L', sku: 'HUI-5', category: 'Épicerie', kind: 'produit', description: '', price: 6500, cost: 4900, unit: 'bidon', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 8, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
  rec('p4', { name: 'Savon de ménage (pack de 6)', sku: 'SAV-6', category: 'Entretien', kind: 'produit', description: '', price: 2400, cost: null, unit: 'pack', active: true, trackStock: true, initialStock: 0, lowStockThreshold: 6, createdAt: isoDateTime(200) }, 'bg_module_catalog_products'),
]);
const ligne = (productId, description, quantity, unitPrice, i) => ({ id: `l${i}-${productId}`, productId, description, quantity, unitPrice, discountPct: 0, taxPct: 0 });
poser('bg_module_sales_invoices', [
  rec('f1', { number: 'F-2026-110', contactId: 'c2', orderId: '', quoteId: '', status: 'en_retard', issuedAt: isoJour(20), dueDate: isoJour(17), terms: '', notes: '', currency: 'XOF', lines: [ligne('p1', 'Riz parfumé 25 kg', 6, 18500, 0)], receivableId: 'r7', createdAt: isoDateTime(20), updatedAt: isoDateTime(2) }, 'bg_module_sales_invoices'),
  rec('f2', { number: 'F-VAL-001', contactId: 'c2', orderId: '', quoteId: '', status: 'envoyee', issuedAt: isoJour(3), dueDate: isoJour(3), terms: '', notes: '', currency: 'XOF', lines: [ligne('p1', 'Riz parfumé 25 kg', 2, 13000, 0)], receivableId: '', createdAt: isoDateTime(3), updatedAt: isoDateTime(3) }, 'bg_module_sales_invoices'),
  rec('f3', { number: 'F-VAL-002', contactId: 'c5', orderId: '', quoteId: '', status: 'payee', issuedAt: isoJour(6), dueDate: isoJour(6), terms: '', notes: '', currency: 'XOF', lines: [ligne('p4', 'Savon de ménage (pack de 6)', 3, 2400, 0), ligne('p2', 'Huile de tournesol 5 L', 2, 6500, 1)], receivableId: '', createdAt: isoDateTime(6), updatedAt: isoDateTime(6) }, 'bg_module_sales_invoices'),
]);
poser('bg_module_receivables', [
  rec('r7', { reference: 'F-2026-110', contactId: 'c2', description: 'Riz 25 kg × 6', initialAmount: 111000, issuedAt: isoJour(20), dueDate: isoJour(17), terms: '', status: 'en_retard', notes: '', owner: 'Fatou', createdAt: isoDateTime(20), updatedAt: isoDateTime(2) }, 'bg_module_receivables'),
  rec('r5', { reference: 'F-2026-108', contactId: 'c1', description: 'Riz 25 kg × 3', initialAmount: 55500, issuedAt: isoJour(31), dueDate: isoJour(1), terms: '', status: 'partiellement_payee', notes: '', owner: 'Fatou', createdAt: isoDateTime(31), updatedAt: isoDateTime(2) }, 'bg_module_receivables'),
]);
poser('bg_module_receivable_payments', [
  rec('pay1', { receivableId: 'r5', amount: 25500, paidAt: isoJour(20), method: 'mobile_money', reference: 'OM-8841', note: '', author: 'Fatou', clientRequestId: '', cancelled: false, cancellationReason: '', cancelledAt: '', createdAt: isoDateTime(20) }, 'bg_module_receivable_payments'),
]);
poser('bg_module_receivable_reminders', [
  rec('rem1', { receivableId: 'r7', contactId: 'c2', dueDate: isoJour(-2), channel: 'whatsapp', template: '', message: 'Relance validation planifiée', status: 'a_faire', note: '', outcome: '', createdAt: isoDateTime(1) }, 'bg_module_receivable_reminders'),
]);
poser('bg_module_cash_expenses', [
  rec('e1', { label: 'Abonnement validation', category: 'Abonnement', supplier: '', amount: 5000, incurredAt: isoJour(5), paidAt: '', method: 'especes', reference: '', notes: '', status: 'engagee', recurrence: 'mensuelle', createdAt: isoDateTime(5) }, 'bg_module_cash_expenses'),
  rec('e2', { label: 'Abonnement validation', category: 'Abonnement', supplier: '', amount: 5000, incurredAt: isoJour(4), paidAt: '', method: 'especes', reference: '', notes: '', status: 'engagee', recurrence: 'mensuelle', createdAt: isoDateTime(4) }, 'bg_module_cash_expenses'),
]);
poser('bg2_payment_schedules', [
  rec('acc1', { contactId: 'c2', contactNom: 'Moussa Keïta', receivableId: 'r7', montantTotal: 111000, devise: 'XOF', echeances: [{ date: isoJour(5), montant: 37000, statut: 'prevue' }, { date: isoJour(5), montant: 37000, statut: 'prevue' }, { date: isoJour(35), montant: 37000, statut: 'prevue' }], statut: 'actif', note: 'Accord existant validation', piecesJointes: [] }, 'bg2_payment_schedules'),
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
    if (corps.op === 'delete') {
      store.set(category, records.filter((r) => r.id !== corps.recordId));
      return ok({ deleted: true });
    }
    return ok({});
  }
  if (action === 'conversations.list') return ok({ conversations: [] });
  if (action === 'messages.list') return ok({ messages: [] });
  if (action === 'conversations.create') return ok({ conversationId: 'conv-validation' });
  if (action === 'agent.journal') return ok(corps.op === 'list' ? { entries: [] } : corps.op === 'append' ? { entryId: 'j-validation' } : { updated: true });
  if (action === 'agent.autonomy.get') return ok({ preferences: [] });
  if (action === 'memory.get') return ok({ consent: false, policyVersion: null, profile: null, items: [] });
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
const MAIN = '[data-testid="business-grow-2"] main';
// `innerText` restitue les titres en capitales (text-transform CSS) : on
// compare donc en minuscules pour ne pas déclarer un faux échec visuel.
const normaliser = (s) => (s ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ').trim().toLocaleLowerCase('fr');
async function texteMain() {
  return normaliser(await page.locator(MAIN).innerText({ timeout: 3000 }).catch(() => ''));
}
async function attendreTexte(texteAttendu, delai = 45000) {
  const debut = Date.now();
  const cible = normaliser(texteAttendu);
  while (Date.now() - debut < delai) {
    const texte = await texteMain();
    if (texte.includes(cible)) return true;
    await page.waitForTimeout(350);
  }
  return false;
}
async function contient(texteAttendu) {
  return (await texteMain()).includes(normaliser(texteAttendu));
}
async function aller(chemin, repere) {
  await page.goto(`${BASE}${chemin}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  const vu = await attendreTexte(repere);
  check(`navigation ${chemin}`, vu, vu ? '' : `repère absent: ${repere}`);
  return vu;
}
async function recharger(chemin, repere) {
  await page.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  // Les titres de panneaux s'affichent avant les données : attendre la fin
  // des appels (interceptés localement) pour ne pas vérifier trop tôt.
  await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  const vu = await attendreTexte(repere);
  check(`rechargement ${chemin}`, vu, vu ? '' : `repère absent: ${repere}`);
  return vu;
}
const panneau = (titre) => page.locator('section').filter({ has: page.locator('h2', { hasText: titre }) }).first();
const champ = (scope, libelle) => scope.locator('label').filter({ hasText: libelle }).locator('input, textarea, select').first();
async function remplir(scope, libelle, valeur) {
  await champ(scope, libelle).fill(String(valeur), { timeout: 15000 });
}
async function choisir(scope, libelle, valeur) {
  await champ(scope, libelle).selectOption(valeur, { timeout: 15000 });
}
async function supprimerDans(scope, nom) {
  await scope.getByRole('button', { name: 'Supprimer', exact: true }).first().click({ timeout: 15000 });
  await scope.getByRole('button', { name: 'Oui, supprimer', exact: true }).click({ timeout: 15000 });
  await page.waitForTimeout(600);
  console.log(`  suppression cliquée: ${nom}`);
}
async function capture(nom) {
  const fichier = path.join(OUT, `${nom}.png`);
  // Mention visible sur chaque capture : scénario de démonstration local.
  await page.evaluate(() => {
    if (document.getElementById('validation-demo-badge')) return;
    const b = document.createElement('div');
    b.id = 'validation-demo-badge';
    b.textContent = 'Données de démonstration — aucune donnée réelle';
    b.style.cssText = 'position:fixed;left:50%;transform:translateX(-50%);top:76px;z-index:2147483647;max-width:92vw;text-align:center;background:#9a3412;color:#fff;font:600 clamp(11px,3.4vw,13px) system-ui,sans-serif;padding:8px 18px;border-radius:999px;pointer-events:none;box-shadow:0 6px 20px rgba(0,0,0,.45);letter-spacing:.02em';
    document.body.appendChild(b);
  }).catch(() => {});
  await page.screenshot({ path: fichier, fullPage: true });
  console.log(`  capture -> ${fichier}`);
  return fichier;
}
async function capturesDesktopMobile(nomBase) {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.waitForTimeout(500);
  await capture(`${nomBase}-desktop`);
  const debordementDesktop = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`pas de débordement horizontal desktop (${nomBase})`, debordementDesktop <= 2, `débordement=${debordementDesktop}px`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  await capture(`${nomBase}-mobile`);
  const debordementMobile = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  check(`pas de débordement horizontal mobile (${nomBase})`, debordementMobile <= 2, `débordement=${debordementMobile}px`);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.waitForTimeout(400);
}

// --- P1a : Dossiers de litige — création, édition, persistance, suppression ---
await aller('/app/business/litiges', 'Dossiers de litige');
{
  const creation = panneau('Ouvrir un dossier de litige');
  await creation.locator('select').first().selectOption({ index: 1 }, { timeout: 15000 });
  await remplir(creation, 'Motif exprimé par le client', 'Marchandise non conforme — validation');
  await remplir(creation, 'Description (optionnel)', 'Contestation saisie pendant la validation navigateur.');
  await remplir(creation, 'Montant contesté', '75000');
  await remplir(creation, 'Échéance à surveiller', FUTUR_10);
  await creation.getByRole('button', { name: 'Créer le dossier', exact: true }).click();
  check('litige : création confirmée', await attendreTexte('Dossier de litige créé'));
  await recharger('/app/business/litiges', 'Marchandise non conforme — validation');
  const dossier = panneau('Dossier');
  await remplir(dossier, 'Montant contesté (vide = inconnu)', '70000');
  await dossier.getByRole('button', { name: 'Enregistrer le dossier', exact: true }).click();
  check('litige : modification confirmée', await attendreTexte('Dossier mis à jour'));
  await recharger('/app/business/litiges', 'Marchandise non conforme — validation');
  check('litige : montant modifié relu après rechargement', await contient('70 000'));
  check('litige : brouillon présent sans envoi', await contient('Brouillon de réponse'));
  await capturesDesktopMobile('01-litiges');
  await supprimerDans(panneau('Dossier'), 'litige');
  await page.waitForTimeout(800);
  check('litige : succès de suppression affiché', await attendreTexte('Dossier de litige supprimé'));
  await recharger('/app/business/litiges', 'Aucun dossier');
  check('litige : suppression persistée après rechargement', !(await contient('Marchandise non conforme — validation')));
}

// --- P1b : Prix de revient réel — fuites puis saisie d’un coût manquant ---
await aller('/app/business/prix-revient', 'Prix de revient réel');
check('prix : fuites détectées visibles', await attendreTexte('Fuites détectées'));
check('prix : vente à perte visible', await contient('vente') && (await contient('perte') || await contient('sous leur coût')));
{
  const couts = panneau('Complétez les coûts');
  await page.getByLabel('Coût de Savon de ménage (pack de 6)', { exact: true }).fill('1500', { timeout: 15000 });
  await couts.getByRole('button', { name: 'Enregistrer', exact: true }).first().click();
  check('prix : coût enregistré', await attendreTexte('Coût enregistré pour Savon de ménage'));
}
await recharger('/app/business/prix-revient', 'Prix de revient réel');
check('prix : coût relu après rechargement (panneau coûts disparu)', !(await contient('Complétez les coûts pour débloquer la marge')));
await capturesDesktopMobile('02-prix-revient');

// --- P1c : Pilote CRM — planification, copie, capture et persistance ---
await aller('/app/business/crm', 'CRM intelligent');
check('crm : pilote du jour visible', await attendreTexte('Pilote du jour'));
{
  const ligneIbrahim = page.locator('li').filter({ hasText: 'Ibrahim Touré' }).first();
  await ligneIbrahim.getByRole('button', { name: 'Planifier cette action', exact: true }).click({ timeout: 15000 });
  check('crm : action planifiée', await attendreTexte('Action planifiée pour Ibrahim Touré'));
  const ligneCopie = page.locator('li').filter({ hasText: 'Moussa Keïta' }).first();
  await ligneCopie.getByRole('button', { name: 'Copier le message de relance', exact: false }).click({ timeout: 15000 });
  check('crm : copie du message confirmée', await attendreTexte('Message copié'));
  const pilote = panneau('Pilote du jour');
  await remplir(pilote, 'Votre nom', 'Nadia Validation');
  await remplir(pilote, 'Téléphone', '+22370111222');
  await remplir(pilote, 'Votre besoin', 'Besoin saisi pendant la validation navigateur.');
  await pilote.getByRole('button', { name: 'Enregistrer le prospect', exact: true }).click();
  check('crm : capture prospect enregistrée', await attendreTexte('Prospect enregistré'));
}
await recharger('/app/business/crm', 'CRM intelligent');
check('crm : prospect capturé relu après rechargement', await contient('Nadia Validation'));
{
  const ligneIbrahim = page.locator('li').filter({ hasText: 'Ibrahim Touré' }).first();
  check('crm : planification relue après rechargement', await ligneIbrahim.getByText('Action planifiée', { exact: false }).first().isVisible().catch(() => false));
}
await capturesDesktopMobile('03-crm-pilote');

// --- P1d : Priorités de l’agent dans le briefing ---
await aller('/app/business/briefing', 'Briefing du');
check('briefing : priorités de l’agent visibles', await attendreTexte('Priorités de l’agent'));
{
  const texte = await texteMain();
  const occurrences = ['critique', 'haute', 'moyenne'].filter((m) => texte.includes(m)).length;
  check('briefing : au moins un niveau de priorité réel', occurrences > 0);
}
await capturesDesktopMobile('04-briefing-agent');

// --- P2 : Relances progressives dans Accords échelonnés ---
await aller('/app/business/accords', 'Accords échelonnés');
check('accords : panneau relances en tête', await attendreTexte('Relances à traiter'));
check('accords : créance en retard et montant dû', await contient('Moussa Keïta') && await contient('restant dû'));
check('accords : prochaine relance planifiée lue dans les rappels', await contient('Prochaine relance planifiée'));
{
  const relances = panneau('Relances à traiter');
  await relances.getByRole('button', { name: 'Copier le message', exact: true }).first().click();
  check('accords : copie relance confirmée', await attendreTexte('Message de relance copié'));
  const creation = panneau('Nouvel accord');
  await choisir(creation, 'Client', { label: 'Moussa Keïta' });
  await remplir(creation, 'Montant total', '90000');
  await remplir(creation, 'Première échéance', FUTUR_10);
  await creation.getByRole('button', { name: /Créer/ }).first().click();
  check('accords : création accord confirmée', await attendreTexte('Accord échelonné créé'));
}
await recharger('/app/business/accords', 'Accords échelonnés');
check('accords : accord créé relu après rechargement', await contient('90 000'));
await capturesDesktopMobile('05-accords-relances');
{
  const ligneAccord = page.locator('li').filter({ hasText: '90 000' }).first();
  await supprimerDans(ligneAccord, 'accord créé pour validation');
  await recharger('/app/business/accords', 'Accords échelonnés');
  check('accords : suppression de l’accord persistée', !(await contient('90 000')));
}

// --- P3 : Veille concurrentielle — référence, CRUD, observation, CSV ---
await aller('/app/business/veille', 'Veille concurrentielle');
{
  const reference = panneau('Votre offre de référence');
  await remplir(reference, 'Votre produit / offre comparée', 'Riz parfumé 25 kg');
  await remplir(reference, 'Votre prix', '18500');
  await remplir(reference, 'Devise', 'XOF');
  await reference.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  check('veille : offre de référence enregistrée', await attendreTexte('Offre de référence enregistrée'));
  const ajout = panneau('Ajouter un concurrent');
  await remplir(ajout, 'Nom du concurrent', 'Concurrent Validation Bamako');
  await remplir(ajout, 'Positionnement observé', 'Prix relevés sur place');
  await remplir(ajout, 'Prix relevé', '17500');
  await remplir(ajout, 'Devise', 'XOF');
  await remplir(ajout, 'Relevé le', AUJ);
  await ajout.getByRole('button', { name: 'Ajouter le concurrent', exact: true }).click();
  check('veille : concurrent ajouté', await attendreTexte('Concurrent ajouté au suivi'));
}
await recharger('/app/business/veille', 'Concurrent Validation Bamako');
check('veille : comparatif relu après rechargement', await contient('Comparatif des concurrents') && await contient('Concurrent Validation Bamako'));
{
  // Édition depuis la fiche sélectionnée.
  await page.locator('tr').filter({ hasText: 'Concurrent Validation Bamako' }).first().click();
  const fiche = panneau('Fiche — Concurrent Validation Bamako');
  await fiche.getByRole('button', { name: 'Modifier', exact: true }).click();
  const edition = panneau('Modifier le concurrent');
  await remplir(edition, 'Positionnement observé', 'Positionnement corrigé après relecture');
  await edition.getByRole('button', { name: 'Enregistrer la fiche', exact: true }).click();
  check('veille : concurrent modifié', await attendreTexte('Fiche concurrent mise à jour'));
  const observation = panneau('Nouvelle observation');
  await choisir(observation, 'Concerne', { label: 'Concurrent Validation Bamako' });
  await remplir(observation, 'Titre de l’observation', 'Nouveau prix observé validation');
  await remplir(observation, 'Valeur relevée (prix…)', '17250');
  await remplir(observation, 'Date d’observation', AUJ);
  await observation.getByRole('button', { name: 'Ajouter l’observation', exact: true }).click();
  check('veille : observation ajoutée', await attendreTexte('Observation enregistrée'));
  const csv = panneau('Importer des concurrents (CSV)');
  await csv.locator('textarea').first().fill('nom;positionnement;prix;devise;releve_le\nConcurrent CSV Validation;Entrée de gamme;18000;XOF;2026-12-20');
  await csv.getByRole('button', { name: 'Analyser', exact: true }).click();
  check('veille : CSV analysé avant import', await attendreTexte('1 ligne(s) prête(s) à importer'));
  await csv.getByRole('button', { name: 'Importer 1 concurrent(s)', exact: true }).click();
  check('veille : CSV importé', await attendreTexte('1 concurrent(s) importé(s)'));
}
await recharger('/app/business/veille', 'Concurrent Validation Bamako');
check('veille : modification, observation et CSV relus après rechargement', await contient('Positionnement corrigé après relecture') && await contient('Nouveau prix observé validation') && await contient('Concurrent CSV Validation'));
await capturesDesktopMobile('06-veille');
{
  const ligneObservation = page.locator('li').filter({ hasText: 'Nouveau prix observé validation' }).first();
  await ligneObservation.getByRole('button', { name: 'Modifier', exact: true }).click();
  const editionObservation = panneau('Modifier l’observation');
  await remplir(editionObservation, 'Titre de l’observation', 'Nouveau prix observé validation modifié');
  await editionObservation.getByRole('button', { name: 'Enregistrer l’observation', exact: true }).click();
  check('veille : observation modifiée', await attendreTexte('Observation mise à jour'));
  await recharger('/app/business/veille', 'Nouveau prix observé validation modifié');
  const ligneModifiee = page.locator('li').filter({ hasText: 'Nouveau prix observé validation modifié' }).first();
  await supprimerDans(ligneModifiee, 'observation de veille');
  check('veille : suppression observation confirmée', await attendreTexte('Observation supprimée'));
  await page.locator('tr').filter({ hasText: 'Concurrent CSV Validation' }).first().click();
  const ficheCsv = panneau('Fiche — Concurrent CSV Validation');
  await supprimerDans(ficheCsv, 'concurrent CSV');
  await recharger('/app/business/veille', 'Veille concurrentielle');
  check('veille : suppressions persistées après rechargement', !(await contient('Concurrent CSV Validation')) && !(await contient('Nouveau prix observé validation modifié')));
  await page.locator('tr').filter({ hasText: 'Concurrent Validation Bamako' }).first().click();
  await supprimerDans(panneau('Fiche — Concurrent Validation Bamako'), 'concurrent manuel');
  await recharger('/app/business/veille', 'Aucun concurrent enregistré');
  check('veille : suppression concurrent manuel persistée', !(await contient('Concurrent Validation Bamako')));
}

// --- P4 : Échéances et conformité — profil, obligation, agenda, historique ---
await aller('/app/business/conformite', 'Échéances & conformité');
{
  const profil = panneau('Profil réglementaire');
  await remplir(profil, 'Pays', 'Mali (validation)');
  await remplir(profil, 'Juridiction / zone', 'Bamako (validation)');
  await remplir(profil, 'Forme juridique', 'SARL (validation)');
  await remplir(profil, 'Régime fiscal déclaré', 'Réel (validation)');
  await remplir(profil, 'Organisme principal', 'Organisme officiel (validation)');
  await profil.getByRole('button', { name: 'Enregistrer le profil', exact: true }).click();
  check('conformité : profil enregistré', await attendreTexte('Profil réglementaire enregistré'));
}
await recharger('/app/business/conformite', 'Profil réglementaire');
check('conformité : profil relu après rechargement', await page.locator('input').evaluateAll((inputs) => inputs.some((i) => i.value === 'Mali (validation)')).catch(() => false));
{
  const declaration = panneau('Déclarer une obligation');
  await remplir(declaration, 'Libellé de l’obligation', 'Déclaration mensuelle validation');
  await remplir(declaration, 'Organisme', 'Portail officiel validation');
  await remplir(declaration, 'Jour du mois (1 à 31)', '15');
  await remplir(declaration, 'Source de cette échéance', 'Source officielle validation');
  await remplir(declaration, 'Vérifiée le', AUJ);
  await declaration.getByRole('button', { name: 'Déclarer l’obligation', exact: true }).click();
  check('conformité : obligation déclarée', await attendreTexte('Obligation déclarée'));
}
await recharger('/app/business/conformite', 'Déclaration mensuelle validation');
check('conformité : obligation et source relues après rechargement', await contient('Source officielle validation') && await contient('Chaque mois, le 15'));
{
  const ligneObligation = panneau('Vos obligations déclarées').locator('li').filter({ hasText: 'Déclaration mensuelle validation' }).first();
  // Bouton d’édition sans texte (icône crayon) : premier bouton de la ligne.
  await ligneObligation.locator('button').first().click();
  const edition = panneau('Modifier l’obligation');
  await remplir(edition, 'Jour du mois (1 à 31)', '16');
  await edition.getByRole('button', { name: 'Enregistrer l’obligation', exact: true }).click();
  check('conformité : obligation modifiée', await attendreTexte('Obligation mise à jour'));
}
await recharger('/app/business/conformite', 'Chaque mois, le 16');
{
  const agenda = panneau('Agenda des obligations');
  await agenda.getByRole('button', { name: 'Marquer effectué', exact: false }).first().click({ timeout: 15000 });
  check('conformité : échéance marquée effectuée depuis l’agenda', await attendreTexte('marquée effectuée'));
  const action = panneau('Nouvelle action');
  await choisir(action, 'Obligation concernée', { label: 'Déclaration mensuelle validation' });
  const jour16 = `${AUJ.slice(0, 8)}16`;
  await remplir(action, 'Échéance visée', jour16);
  await remplir(action, 'Réalisée le', AUJ);
  await remplir(action, 'Référence (n° déclaration, quittance…)', 'REF-VALIDATION-1');
  await action.getByRole('button', { name: 'Ajouter à l’historique', exact: true }).click();
  check('conformité : action ajoutée à l’historique', await attendreTexte('Action enregistrée dans l’historique'));
}
await recharger('/app/business/conformite', 'REF-VALIDATION-1');
check('conformité : agenda et historique relus après rechargement', await contient('Effectué') && await contient('REF-VALIDATION-1'));
{
  const ligneAction = page.locator('li').filter({ hasText: 'REF-VALIDATION-1' }).first();
  await ligneAction.getByRole('button', { name: 'Modifier', exact: true }).click();
  const editionAction = panneau('Modifier l’action');
  await remplir(editionAction, 'Référence (n° déclaration, quittance…)', 'REF-VALIDATION-2');
  await editionAction.getByRole('button', { name: 'Enregistrer l’action', exact: true }).click();
  check('conformité : action modifiée', await attendreTexte('Action mise à jour'));
}
await recharger('/app/business/conformite', 'REF-VALIDATION-2');
await capturesDesktopMobile('07-conformite');
{
  const ligneAction = page.locator('li').filter({ hasText: 'REF-VALIDATION-2' }).first();
  await supprimerDans(ligneAction, 'action de conformité');
  check('conformité : suppression action confirmée', await attendreTexte('Action supprimée'));
  const ligneObligation = panneau('Vos obligations déclarées').locator('li').filter({ hasText: 'Déclaration mensuelle validation' }).first();
  await supprimerDans(ligneObligation, 'obligation de conformité');
  await recharger('/app/business/conformite', 'Historique des déclarations et actions');
  check('conformité : obligation supprimée mais historique conservé', !(await contient('REF-VALIDATION-2')) && (await contient('Obligation supprimée (historique conservé)') || await contient('Déclaration mensuelle validation')));
}

// --- Navigation latérale desktop vers les nouveaux écrans ---
await aller('/app/business', 'Vos outils de pilotage');
for (const [label, segment, repere] of [
  ['Dossiers de litige', 'litiges', 'Dossiers de litige'],
  ['Veille concurrentielle', 'veille', 'Veille concurrentielle'],
  ['Échéances & conformité', 'conformite', 'Échéances & conformité'],
]) {
  const lien = page.locator('[data-testid="business-grow-2"] aside').getByText(label, { exact: true }).first();
  await lien.click({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(500);
  const urlOk = new URL(page.url()).pathname === `/app/business/${segment}`;
  const texteOk = await attendreTexte(repere, 8000);
  check(`navigation latérale → ${segment}`, urlOk && texteOk, `url=${new URL(page.url()).pathname}`);
}

const echecs = resultats.filter((r) => !r.ok);
const rapport = {
  genereLe: maintenant(), base: BASE, total: resultats.length, echecs: echecs.length,
  resultats, erreursConsole: consoleErrors,
  note: 'Captures issues du navigateur réel avec backend local stateful intercepté : aucune écriture Supabase réelle, aucun déploiement.',
};
writeFileSync(path.join(OUT, 'rapport-validation.json'), JSON.stringify(rapport, null, 2));
console.log(`\n=== VALIDATION PRIORITÉS : ${resultats.length - echecs.length}/${resultats.length} PASS, ${echecs.length} FAIL ===`);
console.log(`Rapport : ${path.join(OUT, 'rapport-validation.json')}`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
