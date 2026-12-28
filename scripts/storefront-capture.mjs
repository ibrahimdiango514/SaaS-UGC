#!/usr/bin/env node
/**
 * Captures visuelles de la page publique de la boutique (/boutique/<slug>).
 *
 * ## Pourquoi ce script existe
 * La revue pré-déploiement exige une vérification visuelle RÉELLE de la page
 * publique : catalogue, panier, commande et confirmation — sur desktop et sur
 * mobile. Le dépôt a déjà livré un rapport qui affirmait des scènes sans
 * capture ; ce script ne fait rien de tel : il pilote un vrai navigateur
 * Chromium (via puppeteer-core, sans téléchargement de navigateur) et écrit
 * les captures dans `preuves-storefront/` (ignoré par Git).
 *
 * ## Ce qui est contrôlé — et ce qui ne l'est pas
 * Le script intercepte les appels `/api/storefront` (même relais même-origine
 * que la production) et renvoie une boutique « de démonstration » contrôlée.
 * Il vérifie donc le rendu RÉEL de la page sur des données connues : c'est une
 * vérification visuelle et fonctionnelle du front, pas une vérification du
 * serveur. Le serveur (Edge Function + migration) n'est PAS déployé dans cette
 * PR ; ces enregistrements ne prouvent pas le déploiement.
 *
 * ## Prérequis
 *   npm i -D puppeteer-core
 *   # Chromium (cf. scripts/capturer-immersion.mjs — @sparticuz/chromium, aucune
 *   # librairie système ici) ; le binaire se trouve alors en /tmp/chromium
 *   npm run dev                     # Dev server sur le port 5173
 *   node scripts/storefront-capture.mjs
 *
 * Sortie : preuves-storefront/*.png (ignorés par Git) + journal de requêtes.
 */
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const puppeteer = require('puppeteer-core');

const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:5173';
const OUT = process.env.OUT ?? 'preuves-storefront';
const EXECUTABLE = process.env.CHROMIUM_PATH ?? '/tmp/chromium';
const LIB_PATH = process.env.CHROMIUM_LIB_PATH ?? '/tmp/al2023/lib';
const FONT_CONFIG = process.env.CHROMIUM_FONT_CONFIG ?? '/tmp/fonts/fonts.conf';

// Librairies système absentes dans cet environnement (libnss3…) : fournies
// par le paquet @sparticuz/chromium ; le binaire les retrouve par LD_LIBRARY_PATH.
if (fs.existsSync(LIB_PATH) && !process.env.LD_LIBRARY_PATH) {
  process.env.LD_LIBRARY_PATH = LIB_PATH;
}

const SLUG = 'demo-boutique';
const NOT_FOUND_SLUG = 'boutique-inexistante';
const STORE = {
  name: 'Boutique Awa',
  headline: 'Couture & maroquinerie',
  description: 'Créations artisanales au quotidien, fabriquées localement et livrées en toute sécurité.',
  logoPath: null,
  bannerPath: null,
  contactEmail: 'awa@boutique.example',
  contactPhone: '+221 77 000 00 00',
  colors: { primary: '#8b2bff', accent: '#ffffff' },
  presentation: { currency: 'XOF' },
  publishedAt: '2026-12-20T10:00:00Z',
  categories: ['Couture', 'Maroquinerie'],
  productCount: 5,
};

const PRODUCTS = [
  { id: 'p1', name: 'Robe wax lavande', description: 'Robe en wax africain mauve clair, cousue main.', price: 25000, category: 'Couture', images: [], availability: 'available', status: 'visible' },
  { id: 'p2', name: 'Sac cuir noir', description: 'Sac homme en cuir grainé, fermeture aimantée.', price: 45000, category: 'Maroquinerie', images: [], availability: 'available', status: 'visible' },
  { id: 'p3', name: 'Boubou indigo', description: 'Boubou homme indigo, coupe ajustée.', price: 30000, category: 'Couture', images: [], availability: 'available', status: 'visible' },
  { id: 'p4', name: 'Ceinture cuir', description: 'Ceinture homme en cuir noir mat.', price: 15000, category: 'Maroquinerie', images: [], availability: 'unavailable', status: 'visible' },
  { id: 'p5', name: 'Sur mesure', description: 'Création sur mesure faite à la demande.', price: null, category: 'Couture', images: [], availability: 'available', status: 'visible' },
];

const CONFIRMATION = { number: 'CMD-2026-001234', total: 70000, currency: 'XOF', status: 'pending', createdAt: '2026-12-28T11:00:00Z' };

const sinon = [];

async function intercepteur(page) {
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    const url = new URL(req.url());
    if (url.pathname !== '/api/storefront') {
      if (url.hostname === new URL(BASE).hostname) return req.continue();
      return req.respond({ status: 200, contentType: 'text/plain', body: '' });
    }
    if (req.method() !== 'POST') {
      return req.respond({ status: 405, contentType: 'application/json', body: '{"error":{"code":"METHOD_NOT_ALLOWED"}}' });
    }
    let body = {};
    try { body = JSON.parse(req.postData() ?? '{}'); } catch { /* corpul invalid → 400 */ }
    sinon.push({ action: body.action, slug: body.slug, idempotencyKey: body.idempotencyKey, hasAuth: !!req.headers().authorization });
    if (!body.action) {
      return req.respond({ status: 400, contentType: 'application/json', body: '{"error":{"code":"INVALID_BODY","message":"Action absente."}}' });
    }
    if (body.slug === NOT_FOUND_SLUG) {
      return req.respond({ status: 404, contentType: 'application/json', body: JSON.stringify({ error: { code: 'NOT_FOUND', message: 'Boutique introuvable.' } }) });
    }
    if (body.action === 'storefront.public.get') {
      return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: { store: STORE, products: PRODUCTS } }) });
    }
    if (body.action === 'storefront.public.orders.create') {
      return req.respond({ status: 200, contentType: 'application/json', headers: { 'Access-Control-Allow-Origin': '*' }, body: JSON.stringify({ data: CONFIRMATION }) });
    }
    return req.respond({ status: 400, contentType: 'application/json', body: '{"error":{"code":"UNKNOWN_ACTION","message":"Action inconnue."}}' });
  });
}

async function screenshot(page, out) {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out, fullPage: true });
  console.log('✓', out);
}

async function captureFlow(page, nom, viewport) {
  await page.setViewport(viewport);
  await page.goto(`${BASE}/boutique/${SLUG}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForSelector('[data-testid="boutique-public"]', { timeout: 30_000 });
  await new Promise((r) => setTimeout(r, 700));
  await screenshot(page, path.join(OUT, `${nom}-catalogue.png`));

  // Panier : ajouter deux produits (une robe et un boubou → 2 articles).
  const boutons = await page.$$('button');
  let ajoutes = 0;
  for (const bouton of boutons) {
    const texte = (await bouton.evaluate((el) => el.textContent ?? '')).trim();
    if (texte === 'Ajouter') { await bouton.click(); ajoutes += 1; if (ajoutes >= 2) break; }
  }
  if (ajoutes < 2) throw new Error(`2 boutons « Ajouter » introuvables (${ajoutes})`);
  await new Promise((r) => setTimeout(r, 400));
  await screenshot(page, path.join(OUT, `${nom}-panier.png`));

  // Commande : ouvrir la fenêtre.
  const bar = await page.$('.fixed.inset-x-0.bottom-0 button');
  if (!bar) throw new Error('barre panier introuvable');
  await bar.click();
  await page.waitForSelector('[data-testid="boutique-checkout"]', { timeout: 10_000 });
  await new Promise((r) => setTimeout(r, 300));
  await screenshot(page, path.join(OUT, `${nom}-commande.png`));

  // Nom et soumission.
  const inputs = await page.$$('[data-testid="boutique-checkout"] input');
  if (!inputs[0]) throw new Error('aucun <input> dans le formulaire');
  await inputs[0].click();
  await page.keyboard.type('Awa Diop', { delay: 8 });
  await page.waitForFunction(
    () => document.querySelector('[data-testid="boutique-checkout"] input')?.value?.trim().length >= 2,
    { timeout: 10_000 },
  );
  const submit = await page.$('[data-testid="boutique-checkout"] button[type="submit"]');
  if (!submit) throw new Error('bouton Envoyer introuvable');
  await submit.click();
  await page.waitForSelector('[data-testid="boutique-public-confirmation"]', { timeout: 20_000 });
  await new Promise((r) => setTimeout(r, 500));
  await screenshot(page, path.join(OUT, `${nom}-confirmation.png`));
}

async function captureNotFound(page) {
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(`${BASE}/boutique/${NOT_FOUND_SLUG}`, { waitUntil: 'domcontentloaded', timeout: 60_000 });
  await page.waitForSelector('[data-testid="boutique-public-invalide"]', { timeout: 20_000 });
  await new Promise((r) => setTimeout(r, 400));
  await screenshot(page, path.join(OUT, 'desktop-invalide.png'));
}

async function main() {
  const navigateur = await puppeteer.launch({
    executablePath: EXECUTABLE,
    headless: 'shell',
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--disable-setuid-sandbox',
      '--font-config-file=' + FONT_CONFIG,
    ],
    defaultViewport: null,
  });

  const pageDesktop = await navigateur.newPage();
  await intercepteur(pageDesktop);
  await captureFlow(pageDesktop, 'desktop', { width: 1440, height: 900 });
  await captureNotFound(pageDesktop);
  await pageDesktop.close();

  const pageMobile = await navigateur.newPage();
  await intercepteur(pageMobile);
  await captureFlow(pageMobile, 'mobile', { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await pageMobile.close();

  await navigateur.close();

  console.log('\n--- journal des requêtes ---');
  for (const s of sinon) console.log(JSON.stringify(s));

  const orders = sinon.filter((s) => s.action === 'storefront.public.orders.create');
  if (orders.length < 2) throw new Error(`attendu >=2 commandes capturées, obtenu ${orders.length}`);
  if (orders.some((s) => !s.idempotencyKey)) throw new Error('une commande n’a pas de clé idempotence');
  if (orders.some((s) => s.hasAuth)) throw new Error('une commande publique porte un Bearer');
  console.log(`\nOK — ${sinon.length} requêtes capturées, ${orders.length} commandes avec clé idempotence et sans Bearer.`);
}

main().catch((e) => { console.error('ÉCHEC :', e); process.exit(1); });
