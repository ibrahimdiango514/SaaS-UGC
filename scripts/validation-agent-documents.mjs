// Validation navigateur réelle — Lot 2 : documents joints et dictée vocale.
//
// Parcours exercé dans le vrai navigateur, magasin mocké (aucune écriture sur
// le projet Supabase réel) :
//   1. document texte joint → texte extrait affiché en puce, transmis au
//      modèle dans le payload `documents` (capturé) ;
//   2. ancien format .doc → refus explicite, rien n’est joint ;
//   3. vrai fichier .docx minimal → texte extrait par mammoth et transmis ;
//   4. micro : enregistrement (appareil factice Chromium) → transcription
//      indisponible côté serveur (503 explicite affichée telle quelle) ;
//   5. micro : transcription réussie → texte inséré dans la zone de saisie
//      avec note de vérification.
//
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib BG_BASE_URL=http://127.0.0.1:5176 node scripts/validation-agent-documents.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const BASE = (process.env.BG_BASE_URL ?? 'http://127.0.0.1:5176').replace(/\/$/, '');
const OUT = path.resolve(process.env.BG_VALIDATION_OUT ?? 'docs/validation-agent-documents');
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

// --- Magasin stateful minimal ---
const store = new Map();
const poser = (category, records) => store.set(category, records);
const liste = (category) => structuredClone(store.get(category) ?? []);
poser('bg_module_crm_contacts', []);
poser('bg_module_crm_opportunities', []);
poser('bg_module_crm_tasks', []);
poser('bg_module_catalog_products', []);
poser('bg_module_stock_movements', []);
poser('bg_module_sales_invoices', []);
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

// Preuves capturées côté mock
let dernierEnvoi = null;
let derniereTranscription = null;
let conversationCreee = false;
// 'indisponible' puis 'ok' : le mock commute pendant le parcours.
let modeTranscription = 'indisponible';
const MESSAGE_TRANSCRIPTION_INDISPONIBLE = 'Aucun modèle de transcription vocale n’est disponible chez les fournisseurs configurés.';

const SESSION_USER = {
  id: 'u-demo', aud: 'authenticated', role: 'authenticated', email: 'aminata@traoredistribution.ml',
  email_confirmed_at: isoDateTime(30), phone: '', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Aminata Traoré' }, created_at: isoDateTime(400), updated_at: isoDateTime(1),
};
const SESSION = { access_token: 'demo-access-token', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, refresh_token: 'demo-refresh-token', user: SESSION_USER };

// DOCX minimal réel (texte : « 42 sacs de riz … 785 000 XOF »), généré pour la validation.
const DOCX_B64 = 'UEsDBBQAAAAIAK66nV3JTxqw6wAAAK4BAAATAAAAW0NvbnRlbnRfVHlwZXNdLnhtbH1QvU7DMBDeeQrLK4odGBBCSTrwMwJDeYCTfUks7LPlc0v79jht6YAK4933q69b7YIXW8zsIvXyRrVSIJloHU29/Fi/NPdScAGy4CNhL/fIcjVcdet9QhZVTNzLuZT0oDWbGQOwigmpImPMAUo986QTmE+YUN+27Z02kQpSacriIYfuCUfY+CKed/V9LJLRsxSPR+KS1UtIyTsDpeJ6S/ZXSnNKUFV54PDsEl9XgtQXExbk74CT7q0uk51F8Q65vEKoLP0Vs9U2mk2oSvW/zYWecRydwbN+cUs5GmSukwevzkgARz/99WHu4RtQSwMEFAAAAAgArrqdXbmBRHGwAAAAKgEAAAsAAABfcmVscy8ucmVsc43POw7CMAwG4J1TRN5pWgaEUJMuCKkrKgeIEjeNaB5KwqO3JwMDIAZG278/y233sDO5YUzGOwZNVQNBJ70yTjM4D8f1DkjKwikxe4cMFkzQ8VV7wlnkspMmExIpiEsMppzDntIkJ7QiVT6gK5PRRytyKaOmQciL0Eg3db2l8d0A/mGSXjGIvWqADEvAf2w/jkbiwcurRZd/nPhKFFlEjZnB3UdF1atdFRYob+nHi/wJUEsDBBQAAAAIAK66nV06iLz50AAAABABAAARAAAAd29yZC9kb2N1bWVudC54bWxFjz1OAzEQhXtOMXLP2kSERKvdTZcSmoDSGnuSrFh7rBknS7gR5+Bi2KGg+eZPeu9Nt/kME1yQZaTYq4fGKMDoyI/x2KvX3fZ+rUCyjd5OFLFXVxS1Ge66ufXkzgFjhqIQpZ17dco5tVqLO2Gw0lDCWG4H4mBzGfmoZ2KfmByKFIMw6YUxTzrYMaqhSL6Tv9aaKrgiD8+UETyWEOQ+oIXHBYh1Ulc8fpWwwD/fgnzBBt7shGeGTLk0sFovwRgD+5dt0+mqVck3phv//PT/L8MvUEsBAhQDFAAAAAgArrqdXclPGrDrAAAArgEAABMAAAAAAAAAAAAAAIABAAAAAFtDb250ZW50X1R5cGVzXS54bWxQSwECFAMUAAAACACuup1duYFEcbAAAAAqAQAACwAAAAAAAAAAAAAAgAEcAQAAX3JlbHMvLnJlbHNQSwECFAMUAAAACACuup1dOoi8+dAAAAAQAQAAEQAAAAAAAAAAAAAAgAH1AQAAd29yZC9kb2N1bWVudC54bWxQSwUGAAAAAAMAAwC5AAAA9AIAAAAA';

const browser = await pwChromium.launch({
  executablePath: await sparticuz.executablePath(),
  args: [
    ...sparticuz.args, '--no-sandbox', '--log-level=3',
    '--use-fake-device-for-media-stream',
    '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required',
  ],
});
const context = await browser.newContext({ viewport: { width: 1440, height: 960 } });
await context.grantPermissions(['microphone'], { origin: BASE }).catch(() => {});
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
    return ok({ conversations: conversationCreee ? [{ id: 'conv-documents', title: 'Validation documents', updated_at: maintenant() }] : [] });
  }
  if (action === 'conversations.create') { conversationCreee = true; return ok({ conversationId: 'conv-documents' }); }
  if (action === 'messages.send') {
    dernierEnvoi = corps;
    return ok({ ok: true, providerAvailable: true, provider: { key: 'fournisseur-test', model: 'modele-test' }, toolProposals: [] });
  }
  if (action === 'messages.list') {
    if (!dernierEnvoi) return ok({ messages: [] });
    return ok({
      messages: [
        { id: 'm-user', author_role: 'user', content: dernierEnvoi.content ?? '', created_at: maintenant() },
        { id: 'm-assistant', author_role: 'assistant', content: 'Votre relevé indique 42 500 XOF encaissés, et votre note de stock 785 000 XOF de valeur.', created_at: maintenant() },
      ],
    });
  }
  if (action === 'messages.transcribe') {
    derniereTranscription = corps;
    if (modeTranscription === 'indisponible') {
      return json(route, { error: { code: 'TRANSCRIPTION_NOT_CONFIGURED', message: MESSAGE_TRANSCRIPTION_INDISPONIBLE } }, 503);
    }
    return ok({ ok: true, text: 'Quels sont mes devis en attente de réponse ?', provider: 'groq', model: 'whisper-large-v3-turbo' });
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
const inputDoc = () => page.locator('input[type="file"][accept*=".pdf"]');

// --- Parcours documents ---
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
check('écran Agent IA ouvert', await page.getByPlaceholder(/Demandez à votre agent/).count().then((n) => n > 0));
check('bouton document présent', await page.getByRole('button', { name: /joindre un document/i }).count().then((n) => n > 0));
check('bouton micro présent', await page.getByRole('button', { name: /message vocal/i }).count().then((n) => n > 0));

// 1) Document texte : puce avec le nom et le nombre de caractères extraits.
await inputDoc().setInputFiles({
  name: 'releve-caisse.txt', mimeType: 'text/plain',
  buffer: Buffer.from('Relevé caisse du 15/12 : total encaissé 42 500 XOF, reste 3 factures en retard.', 'utf8'),
});
check('puce du document texte affichée', await attendreTexte('releve-caisse.txt', 15000));

// 2) Ancien .doc : refus explicite, la puce précédente reste seule.
await inputDoc().setInputFiles({
  name: 'ancien.doc', mimeType: 'application/msword',
  buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 1, 2, 3]),
});
check('ancien .doc refusé avec explication', await attendreTexte('ancien format Word', 10000));

// 3) Vrai .docx : texte extrait par mammoth.
await inputDoc().setInputFiles({
  name: 'note-stock.docx',
  mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  buffer: Buffer.from(DOCX_B64, 'base64'),
});
check('puce du document Word affichée', await attendreTexte('note-stock.docx', 20000));
await capture('01-documents-joints.png');

// Envoi : le payload doit contenir les deux textes extraits.
await page.getByPlaceholder(/Demandez à votre agent/).fill('Que dit mon relevé de caisse ?');
await page.getByRole('button', { name: /^envoyer$/i }).click();
// La bulle optimiste affiche les noms des documents avant que le fil
// serveur (sans documents persistés) ne la remplace : fenêtre ~900 ms.
let nomsSurBulle = false;
for (let tentative = 0; tentative < 6 && !nomsSurBulle; tentative += 1) {
  const corpsPage = normaliser(await page.locator('body').innerText({ timeout: 2000 }).catch(() => ''));
  nomsSurBulle = corpsPage.includes('note-stock.docx');
  if (!nomsSurBulle) await page.waitForTimeout(150);
}
check('réponse de l’agent affichée', await attendreTexte('42 500 XOF encaissés', 30000));
const docsPayload = dernierEnvoi?.documents ?? [];
check('payload : 2 documents transmis avec leurs textes extraits',
  docsPayload.length === 2
  && docsPayload[0]?.nom === 'releve-caisse.txt'
  && docsPayload[0]?.texte?.includes('42 500')
  && docsPayload[1]?.nom === 'note-stock.docx'
  && docsPayload[1]?.texte?.includes('785 000'),
  JSON.stringify(docsPayload.map((d) => ({ nom: d.nom, longueur: d.texte?.length }))));
check('noms des documents affichés sur la bulle utilisateur', nomsSurBulle);

// --- Parcours vocal, scénario 1 : transcription indisponible (503 réel du mock) ---
await page.getByRole('button', { name: /message vocal/i }).click();
const enregistrementDemarre = await page.getByRole('button', { name: /arrêter l’enregistrement/i }).waitFor({ timeout: 12000 }).then(() => true).catch(() => false);
check('état « enregistrement » visible (bouton stop)', enregistrementDemarre);
await page.waitForTimeout(1500);
await page.getByRole('button', { name: /arrêter l’enregistrement/i }).click({ timeout: 8000 }).catch(() => {});
check('erreur serveur de transcription affichée telle quelle', await attendreTexte(MESSAGE_TRANSCRIPTION_INDISPONIBLE, 20000));
check('payload audio envoyé (base64 + type audio)', Boolean(derniereTranscription?.audioBase64?.length > 20) && String(derniereTranscription?.mimeType).startsWith('audio/'), String(derniereTranscription?.mimeType));
await capture('02-transcription-indisponible.png');

// --- Parcours vocal, scénario 2 : transcription réussie → saisie remplie ---
modeTranscription = 'ok';
await page.getByRole('button', { name: /message vocal/i }).click();
await page.getByRole('button', { name: /arrêter l’enregistrement/i }).waitFor({ timeout: 15000 }).catch(() => {});
await page.waitForTimeout(1500);
await page.getByRole('button', { name: /arrêter l’enregistrement/i }).click({ timeout: 8000 }).catch(() => {});
check('note de transcription affichée', await attendreTexte('Transcription reçue', 20000));
const valeurSaisie = await page.getByPlaceholder(/Demandez à votre agent/).inputValue().catch(() => '');
check('transcription insérée dans la zone de saisie', valeurSaisie.includes('Quels sont mes devis en attente de réponse'), valeurSaisie);
await capture('03-transcription-reussie.png');

// --- Mobile ---
await page.setViewportSize({ width: 390, height: 844 });
await page.goto(`${BASE}/app/business/agent`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
await page.getByPlaceholder(/Demandez à votre agent/).waitFor({ timeout: 30000 }).catch(() => {});
await capture('04-agent-mobile.png');
const debordement = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
check('pas de débordement horizontal mobile', debordement <= 1, `${debordement}px`);

// --- Bilan ---
const echecs = resultats.filter((r) => !r.ok);
const erreursReseau = consoleErrors.filter((e) => !/WebSocket|supabase/i.test(e));
writeFileSync(path.join(OUT, 'rapport-validation-agent-documents.json'), JSON.stringify({
  genereLe: maintenant(), base: BASE, total: resultats.length,
  passes: resultats.length - echecs.length, echecs: echecs.map((e) => e.nom),
  resultats, erreursConsoleHorsReseau: erreursReseau,
  documentsPayload: docsPayload.map((d) => ({ nom: d.nom, mimeType: d.mimeType, longueurTexte: d.texte?.length })),
  transcription: derniereTranscription ? { mimeType: derniereTranscription.mimeType, longueurBase64: derniereTranscription.audioBase64?.length } : null,
}, null, 2));
console.log(`\nBILAN AGENT-DOCUMENTS : ${resultats.length - echecs.length}/${resultats.length} PASS`);
await browser.close();
process.exit(echecs.length ? 1 : 0);
