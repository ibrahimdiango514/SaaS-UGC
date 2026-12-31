// Capture de validation SORAHNEX Connect (Phase 0) — auth et données 100 %
// locales interceptées (aucun appel externe utile, aucune écriture réelle).
// Usage : LD_LIBRARY_PATH=/tmp/al2023/lib node scripts/capture-connect-phase0.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';
import { mkdir } from 'node:fs/promises';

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

const json = async (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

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
  return ok({ records: [], conversations: [], messages: [], providers: [], models: [], remoteModels: {}, roles: [], preferences: [], requests: [], tools: [], connections: [], entries: [], reports: [], memories: [], ok: true });
};
await page.route('**/functions/v1/business-grow**', repondreEdge);
await page.route('**/functions/v1/sorahnex-connect**', async (route) =>
  json(route, { ok: false, error: { code: 'not_deployed', message: 'Service Connect non déployé (Phase 0, déploiement final).' } }, 404));

const OUT = 'docs/sorahnex-connect/captures-phase0';
await mkdir(OUT, { recursive: true });
const resultats = [];
const note = (ok, cas, detail = '') => { resultats.push({ ok, cas }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${cas}${detail ? ` — ${detail}` : ''}`); };

await page.goto(`${BASE}/app/business/connect`, { waitUntil: 'domcontentloaded', timeout: 60000 });
await page.waitForTimeout(3500);
const texte = await page.locator('[data-testid="business-grow-2"] main').innerText().catch(() => '');
for (const attendu of ['SORAHNEX Connect', 'Découvrir', 'Mes connexions', 'Journal', 'Réseaux sociaux', 'WooCommerce', 'PrestaShop', 'Telegram', 'Paystack', 'Flutterwave', 'Zernio']) {
  note(texte.includes(attendu), `catalogue : « ${attendu} »`);
}
await page.screenshot({ path: `${OUT}/01-decouvrir.png` });

// Ouvrir l'assistant Telegram (test réel côté client en Phase 0).
const boutonTelegram = page.locator('article', { hasText: 'Telegram' }).locator('button').last();
await boutonTelegram.click();
await page.waitForTimeout(1200);
const texteAssistant = await page.locator('[data-testid="business-grow-2"] main').innerText().catch(() => '');
note(texteAssistant.includes('BotFather'), 'assistant Telegram : guide BotFather');
note(texteAssistant.includes('n\'est pas conservé') || texteAssistant.includes('n’est pas conservé') || texteAssistant.includes('pas conservé'), 'assistant Telegram : transparence Phase 0');
await page.screenshot({ path: `${OUT}/02-assistant-telegram.png` });

// Onglet Mes connexions (état vide honnête).
await page.getByRole('tab', { name: /Mes connexions/ }).click();
await page.waitForTimeout(900);
const texteConnexions = await page.locator('[data-testid="business-grow-2"] main').innerText().catch(() => '');
note(/Aucune connexion pour le moment/.test(texteConnexions), 'Mes connexions : état vide');
await page.screenshot({ path: `${OUT}/03-mes-connexions.png` });

// Onglet Réseaux sociaux (Zernio) : sous mock, le service répond 404 →
// le panneau doit afficher honnêtement « pas encore en ligne » (rien simulé).
await page.getByRole('tab', { name: 'Réseaux sociaux' }).click();
await page.waitForTimeout(2500);
const texteSocial = await page.locator('[data-testid="business-grow-2"] main').innerText().catch(() => '');
note(texteSocial.includes('Zernio'), 'social : mention Zernio');
note(/pas encore en ligne|déploiement final|pas encore configurée/i.test(texteSocial), 'social : état honnête (rien simulé)');
await page.screenshot({ path: `${OUT}/05-reseaux-sociaux.png` });

// Mobile.
await page.setViewportSize({ width: 390, height: 844 });
await page.getByRole('tab', { name: 'Découvrir' }).click().catch(() => {});
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/04-mobile-decouvrir.png` });

await browser.close();
const echecs = resultats.filter((r) => !r.ok);
console.log(`\n=== TOTAL : ${resultats.length} cas, ${resultats.length - echecs.length} PASS, ${echecs.length} FAIL ===`);
process.exitCode = echecs.length ? 1 : 0;
