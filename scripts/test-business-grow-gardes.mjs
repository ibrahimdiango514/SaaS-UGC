// Gardes Business Grow : redirection sans session, accueil public, page de
// connexion et chargement de l'espace Studio (non-régression). Navigateur dédié.
// Usage : LD_LIBRARY_PATH=/tmp/spz/al2023/lib node scripts/test-business-grow-gardes.mjs
import { chromium as pwChromium } from 'playwright-core';
import sparticuz from '@sparticuz/chromium';

const BASE = 'http://localhost:5173';
const iso = (j) => { const d = new Date(); d.setDate(d.getDate() - j); return d.toISOString().slice(0, 10); };
const isoDT = (j) => `${iso(j)}T09:30:00Z`;

const resultats = [];
const note = (ok, cas, detail) => { resultats.push({ ok, cas }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${cas}${detail ? ` — ${detail}` : ''}`); };

const browser = await pwChromium.launch({ executablePath: await sparticuz.executablePath(), args: [...sparticuz.args, '--no-sandbox', '--log-level=3'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });

const json = async (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });

// Sans session locale : l'API d'auth répond 401 (aucune session réelle).
await page.route('**/auth/v1/**', async (route) => json(route, { message: 'Invalid JWT' }, 401));
await page.route('**/rest/v1/**', async (route) => {
  const objet = (route.request().headers().accept ?? '').includes('vnd.pgrst.object');
  return json(route, objet ? {} : []);
});

async function attendrePathname(attendu, delaiMax = 30000) {
  const debut = Date.now();
  let pathname = new URL(page.url()).pathname;
  while (Date.now() - debut < delaiMax) {
    pathname = new URL(page.url()).pathname;
    if (pathname === attendu) return pathname;
    await page.waitForTimeout(400);
  }
  return pathname;
}
async function texteBody() {
  return page.locator('body').innerText({ timeout: 1000 }).catch(() => '');
}

// 1) Sans session : /app/business et /app/business/crm → /connexion
for (const chemin of ['/app/business', '/app/business/crm']) {
  try {
    await page.goto(`${BASE}${chemin}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const obtenu = await attendrePathname('/connexion');
    note(obtenu === '/connexion', `sans session : ${chemin} → /connexion`, `url=${obtenu}`);
  } catch (e) { note(false, `sans session : ${chemin} → /connexion`, String(e).slice(0, 140)); }
}

// 2) Page de connexion accessible directement
try {
  await page.goto(`${BASE}/connexion`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const debut = Date.now();
  let body = '';
  while (Date.now() - debut < 30000) {
    body = await texteBody();
    if (body.trim().length > 50) break;
    await page.waitForTimeout(400);
  }
  note(body.trim().length > 50 && !body.includes('Page introuvable'), 'page /connexion chargée', `longueur=${body.trim().length}`);
} catch (e) { note(false, 'page /connexion chargée', String(e).slice(0, 140)); }

// 3) Accueil public chargé (Studio intact côté visiteur)
try {
  await page.goto(`${BASE}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const debut = Date.now();
  let body = '';
  while (Date.now() - debut < 30000) {
    body = await texteBody();
    if (body.trim().length > 50) break;
    await page.waitForTimeout(400);
  }
  note(body.trim().length > 50 && !body.includes('Page introuvable'), 'accueil public chargé', `longueur=${body.trim().length}`);
} catch (e) { note(false, 'accueil public chargé', String(e).slice(0, 140)); }

await browser.close();
const echecs = resultats.filter((r) => !r.ok);
console.log(`\n=== TOTAL : ${resultats.length} cas, ${resultats.length - echecs.length} PASS, ${echecs.length} FAIL ===`);
process.exit(echecs.length ? 1 : 0);
