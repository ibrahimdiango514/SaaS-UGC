// Test de routage réel Business Grow — chargement direct, rechargement,
// navigation interne (barre latérale), espaces, anciennes URLs, garde d'auth.
// Données 100 % locales interceptées (aucun appel externe utile, aucune écriture).
// Usage : node scripts/test-routes-business-grow.mjs [--keep-open]
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';

const BASE = 'http://localhost:5173';
const iso = (j) => { const d = new Date(); d.setDate(d.getDate() - j); return d.toISOString().slice(0, 10); };
const isoDT = (j) => `${iso(j)}T09:30:00Z`;

const SESSION_USER = {
  id: 'u-demo', aud: 'authenticated', role: 'authenticated', email: 'aminata@traoredistribution.ml',
  email_confirmed_at: isoDT(30), phone: '', app_metadata: { provider: 'email', providers: ['email'] },
  user_metadata: { full_name: 'Aminata Traoré' }, created_at: isoDT(400), updated_at: isoDT(1),
};
const SESSION = {
  access_token: 'demo-access-token', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800,
  refresh_token: 'demo-refresh-token', user: SESSION_USER,
};

const browser = await pwChromium.launch({ executablePath: await sparticuz.executablePath(), args: [...sparticuz.args, '--no-sandbox', '--log-level=3'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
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
    const ws = [{ id: 'ws-demo', name: 'Traoré Distribution', country_code: 'ML', default_language: 'fr', owner_user_id: 'u-demo', owner_id: 'u-demo', created_at: isoDT(400) }];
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
    if (corps.op === 'list') return ok({ records: [] });
    if (corps.op === 'create') return ok({ recordId: 'demo-new' });
    if (corps.op === 'update') return ok({ updated: true });
    return ok({ deleted: true });
  }
  if (action === 'conversations.list') return ok({ conversations: [{ id: 'conv1', title: 'Analyse de ma semaine', workspace_id: 'ws-demo', created_at: isoDT(1), updated_at: isoDT(0) }] });
  if (action === 'messages.list') return ok({ messages: [] });
  if (action === 'conversations.create') return ok({ conversationId: 'conv-new' });
  if (action === 'agent.journal') return ok(corps.op === 'list' ? { entries: [] } : corps.op === 'append' ? { entryId: 'j-new' } : { updated: true });
  if (action === 'agent.autonomy.get') return ok({ preferences: [] });
  return ok({ records: [], conversations: [], messages: [], providers: [], models: [], remoteModels: {}, roles: [], preferences: [], requests: [], tools: [], connections: [], entries: [], reports: [], memories: [], ok: true });
};
await page.route('**/functions/v1/business-grow**', repondreEdge);
await page.route('**/.netlify/functions/business-grow**', repondreEdge);
await page.route('**/api/business-grow**', repondreEdge);

// [segment, libellé attendu dans le contenu principal, libellé barre latérale]
const DESTINATIONS = [
  ['', 'Vos outils de pilotage', 'Toutes les fonctionnalités'],
  ['agent', 'Que puis-je faire pour votre entreprise', 'Agent IA'],
  ['briefing', 'Briefing du', 'Briefing quotidien'],
  ['bi', 'Business Intelligence', 'Business Intelligence'],
  ['crm', 'CRM intelligent', 'CRM intelligent'],
  ['repondre', "Répondre d'abord", "Répondre d'abord"],
  ['tournee', 'Tournée commerciale', 'Tournée commerciale'],
  ['rendez-vous', 'Rendez-vous tenus', 'Rendez-vous tenus'],
  ['parrainage', 'Parrainage mesuré', 'Parrainage mesuré'],
  ['sentinelle', 'Sentinelle trésorerie', 'Sentinelle trésorerie'],
  ['accords', 'Accords échelonnés', 'Accords échelonnés'],
  ['prix-revient', 'Prix de revient réel', 'Prix de revient réel'],
  ['dossier', 'Dossier finançable', 'Dossier finançable'],
  ['rupture', 'Rupture zéro', 'Rupture zéro'],
  ['destockage', 'Déstockage des dormants', 'Déstockage des dormants'],
  ['production', 'Production du jour', 'Production du jour & pertes'],
  ['fournisseurs', 'Fiabilité fournisseurs', 'Fiabilité fournisseurs'],
  ['caisse', 'Caisse sous contrôle', 'Caisse sous contrôle'],
  ['preuves', 'Coffre-fort de preuves', 'Coffre-fort de preuves'],
  ['carnet', 'Carnet véhicule', 'Carnet véhicule'],
  // P1/P3/P4 : destinations ajoutées après la création du harnais.
  ['litiges', 'Dossiers de litige', 'Dossiers de litige'],
  ['veille', 'Veille concurrentielle', 'Veille concurrentielle'],
  ['conformite', 'Échéances & conformité', 'Échéances & conformité'],
  ['documents', 'Devis & factures', 'Devis & factures'],
  ['messages', 'Modèles de messages', 'Modèles de messages'],
  // SORAHNEX Connect (Phase 0) : espace central des connexions externes.
  ['connect', 'SORAHNEX Connect', 'SORAHNEX Connect'],
];
const resultats = [];
const note = (ok, cas, detail) => { resultats.push({ ok, cas, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${cas}${detail ? ` — ${detail}` : ''}`); };

const SEL_MAIN = '[data-testid="business-grow-2"] main';

async function texteMain() {
  return page.locator(SEL_MAIN).innerText({ timeout: 1500 }).catch(() => '');
}
async function texteBody() {
  return page.locator('body').innerText({ timeout: 1500 }).catch(() => '');
}

/** Attend que l'URL et le contenu principal correspondent, ou que la 404 apparaisse. */
async function verifier(cas, pathnameAttendu, libelle, delaiMax = 20000) {
  const debut = Date.now();
  let pathname = '', texte = '', body = '';
  for (;;) {
    pathname = new URL(page.url()).pathname;
    texte = await texteMain();
    body = texte ? texte : await texteBody();
    const a404 = body.includes('Page introuvable');
    if (a404) return note(false, cas, `404 affichée (url=${pathname})`);
    if (pathname === pathnameAttendu && (!libelle || texte.includes(libelle))) return note(true, cas);
    if (Date.now() - debut > delaiMax) {
      if (pathname !== pathnameAttendu) return note(false, cas, `url=${pathname} attendu=${pathnameAttendu}`);
      return note(false, cas, `libellé « ${libelle} » absent du contenu (début : ${texte.slice(0, 120).replace(/\s+/g, ' ')}…)`);
    }
    await page.waitForTimeout(400);
  }
}

async function cliquerAside(label) {
  const loc = page.locator('[data-testid="business-grow-2"] aside').getByText(label, { exact: true }).first();
  await loc.waitFor({ state: 'visible', timeout: 15000 });
  await loc.click();
}

/** Garantit que la coquille Business Grow est affichée avant un clic (sinon retour accueil). */
async function assurerAccueil() {
  const shell = await page.locator('[data-testid="business-grow-2"]').count();
  if (shell === 0) {
    await page.goto(`${BASE}/app/business`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await verifier('retour accueil (pré-clic)', '/app/business', 'Vos outils de pilotage');
  }
}

// 1) Chargement direct + rechargement de chaque destination
for (const [segment, libelle] of DESTINATIONS) {
  const chemin = segment ? `/app/business/${segment}` : '/app/business';
  await page.goto(`${BASE}${chemin}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await verifier(`direct ${chemin}`, chemin, libelle);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await verifier(`recharge ${chemin}`, chemin, libelle);
}

// 2) Navigation interne : chaîne des 16 fonctionnalités depuis l'accueil
await page.goto(`${BASE}/app/business`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await verifier('préparation accueil (chaîne)', '/app/business', 'Vos outils de pilotage');
const chaine = DESTINATIONS.filter(([s]) => s && s !== 'agent' && s !== 'briefing' && s !== 'bi');
for (const [segment, libelle, labelNav] of chaine) {
  try {
    await assurerAccueil();
    await cliquerAside(labelNav);
  } catch {
    note(false, `clic barre latérale ${segment}`, 'élément introuvable dans la barre latérale');
    continue;
  }
  await verifier(`clic interne ${segment}`, `/app/business/${segment}`, libelle);
}

// 3) Espaces : Agent IA, Centre de pilotage (briefing + BI + filtre), retour fonctionnalités
try {
  await cliquerAside('Agent IA');
  await verifier('espace Agent IA (clic)', '/app/business/agent', 'Que puis-je faire pour votre entreprise');
  const ops = await page.getByText('OPÉRATIONS RAPIDES', { exact: false }).count();
  note(ops > 0, 'agent : panneau opérations rapides présent', ops > 0 ? '' : 'panneau introuvable');
} catch (e) { note(false, 'espace Agent IA (clic)', String(e).slice(0, 120)); }

try {
  await assurerAccueil();
  await cliquerAside('Centre de pilotage');
  await verifier('espace Pilotage → briefing (clic)', '/app/business/briefing', 'Briefing du');
  await cliquerAside('Business Intelligence');
  await verifier('pilotage → BI (clic)', '/app/business/bi', 'Business Intelligence');
  await page.getByRole('button', { name: '30 jours' }).first().click({ timeout: 10000 });
  await verifier('BI filtre 30 jours', '/app/business/bi', 'Business Intelligence');
} catch (e) { note(false, 'espace Pilotage (clics)', String(e).slice(0, 120)); }

try {
  await assurerAccueil();
  await cliquerAside('Toutes les fonctionnalités');
  await verifier('retour Toutes les fonctionnalités', '/app/business', 'Vos outils de pilotage');
} catch (e) { note(false, 'retour fonctionnalités (clic)', String(e).slice(0, 120)); }

// 4) Retour arrière après une navigation interne
try {
  await cliquerAside('CRM intelligent');
  await verifier('avant retour arrière (crm)', '/app/business/crm', 'CRM intelligent');
  await page.goBack();
  await page.waitForTimeout(800);
  const body = await texteBody();
  const pathname = new URL(page.url()).pathname;
  note(!body.includes('Page introuvable'), `retour arrière (url=${pathname})`, body.includes('Page introuvable') ? '404 après retour' : '');
} catch (e) { note(false, 'retour arrière', String(e).slice(0, 120)); }

// 5) Anciennes URLs sans préfixe /app (anciens liens, favoris)
for (const ancien of ['/business', '/business/crm', '/business/agent', '/business/sentinelle', '/business/prix-revient']) {
  await page.goto(`${BASE}${ancien}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const attendu = ancien === '/business' ? '/app/business' : `/app${ancien}`;
  const libelle = DESTINATIONS.find(([s]) => (s ? `/app/business/${s}` : '/app/business') === attendu)?.[1] ?? 'Vos outils de pilotage';
  await verifier(`ancien chemin ${ancien} → ${attendu}`, attendu, libelle);
}

// 6) Garde d'authentification + accueil public : voir scripts/test-business-grow-gardes.mjs
//    (navigateur dédié — un second contexte dans ce long run s'est révélé instable).

const echecs = resultats.filter((r) => !r.ok);
console.log(`\n=== TOTAL : ${resultats.length} cas, ${resultats.length - echecs.length} PASS, ${echecs.length} FAIL ===`);
if (!process.argv.includes('--keep-open')) await browser.close();
process.exit(echecs.length ? 1 : 0);
