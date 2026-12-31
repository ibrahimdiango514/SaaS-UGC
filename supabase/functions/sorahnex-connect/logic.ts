/**
 * SORAHNEX Connect — logique pure partagée (sans Deno, sans réseau).
 *
 * Séparée de `index.ts` pour être testable sous vitest comme sous les
 * types Edge (tsconfig.edge.json). Contient :
 * - la vérification des webhooks Zernio v2 (Standard Webhooks : HMAC-SHA256
 *   de `{webhook-id}.{webhook-timestamp}.{body}`, clé = octets base64 du
 *   secret `whsec_…`, fraîcheur ±300 s, comparaison à temps constant) ;
 * - la construction du corps `POST /v2/posts` Zernio ;
 * - les slugs plateformes officiels Zernio et la validation des destinations.
 *
 * Aucune clé, aucun secret dans ce fichier : la clé API et le secret
 * webhook viennent de l'environnement Edge (`ZERNIO_API_KEY`,
 * `ZERNIO_WEBHOOK_SECRET`), jamais du code.
 */

/**
 * Slugs plateformes Zernio v2 — source officielle : guide « Connecting
 * accounts » (docs.zernio.com/guides/connecting-accounts : « platform is
 * one of ») et page /platforms (catégories Social + Messaging), vérifiés
 * le 29 décembre 2026. X = `twitter`, Google Business = `googlebusiness`.
 * La parité avec l'inventaire frontend (`src/connect/social-platforms.ts`)
 * est verrouillée par `tests/zernio-inventory.test.ts`.
 */
export const ZERNIO_PLATFORM_SLUGS = [
  'facebook', 'instagram', 'tiktok', 'linkedin', 'youtube', 'twitter',
  'pinterest', 'threads', 'bluesky', 'googlebusiness',
  'whatsapp', 'telegram', 'discord', 'slack',
  'snapchat', 'reddit',
] as const;

export type ZernioPlatformSlug = (typeof ZERNIO_PLATFORM_SLUGS)[number];

export function isZernioPlatformSlug(v: unknown): v is ZernioPlatformSlug {
  return typeof v === 'string' && (ZERNIO_PLATFORM_SLUGS as readonly string[]).includes(v);
}

/**
 * Slugs connus de Zernio mais NON connectables à ce jour : Reddit bloque
 * les applications tierces ; Snapchat est en bêta fermée (29/12/2026).
 * Le serveur refuse toute connexion pour eux — l'interface ne doit jamais
 * les présenter comme connectables (inventaire + refus 422 ci-dessous).
 */
export const ZERNIO_PLATFORMS_INDISPONIBLES = ['reddit', 'snapchat'] as const;

export function isZernioPlatformConnectable(slug: string): boolean {
  return isZernioPlatformSlug(slug) && !(ZERNIO_PLATFORMS_INDISPONIBLES as readonly string[]).includes(slug);
}

function b64ToBytes(b64: string): Uint8Array {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Vérifie une livraison webhook Zernio v2 (Standard Webhooks).
 * `secret` : `whsec_…` (clé = octets base64odécodés) ou secret libre
 * (clé = octets UTF-8 du secret entier), comme la doc Zernio l'indique.
 */
export async function verifierSignatureZernio(args: {
  secret: string;
  webhookId: string;
  webhookTimestamp: string;
  signatureHeader: string;
  rawBody: string;
  nowSeconds: number;
}): Promise<boolean> {
  const { secret, webhookId, webhookTimestamp, signatureHeader, rawBody, nowSeconds } = args;
  if (!secret || !webhookId || !webhookTimestamp || !signatureHeader) return false;
  const ts = Number(webhookTimestamp);
  if (!Number.isFinite(ts) || Math.abs(nowSeconds - ts) > 300) return false;
  const keyBytes = secret.startsWith('whsec_')
    ? b64ToBytes(secret.slice('whsec_'.length))
    : new TextEncoder().encode(secret);
  const key = await crypto.subtle.importKey('raw', keyBytes as BufferSource, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${webhookId}.${webhookTimestamp}.${rawBody}`));
  const expected = new Uint8Array(sig);
  for (const part of signatureHeader.split(' ')) {
    const clean = part.trim().replace(/^v1,/, '');
    if (!clean) continue;
    try {
      const received = b64ToBytes(clean);
      if (constantTimeEqual(received, expected)) return true;
    } catch { /* partie illisible : on continue */ }
  }
  return false;
}

export interface ZernioDestination {
  platform: string;
  accountId: string;
  /** Texte propre à cette destination (`customContent` officiel, vérifié
   *  le 29/12/2026) : remplace le contenu commun pour ce compte uniquement. */
  customContent?: string;
}

export interface ZernioPostInput {
  content: string;
  mediaItems?: Array<{ type: 'image' | 'video'; url: string }>;
  destinations: ZernioDestination[];
  mode: 'now' | 'scheduled' | 'draft';
  scheduledFor?: string;
  timezone?: string;
  externalId?: string;
}

/**
 * Corps `POST /v2/posts` selon la référence officielle :
 * - `publishNow` bat `scheduledFor` ; `isDraft` bat les deux.
 * - `scheduledFor` ISO 8601 avec offset, ou local lu dans `timezone`.
 * - Instagram/TikTok/YouTube/Pinterest exigent un média : refusé ICI, avant
 *   l'appel, avec un message clair plutôt qu'un 400 opaque de la plateforme.
 *   (Même ensemble que `mediaRequis` dans `src/connect/social-platforms.ts`.)
 */
export function construireCorpsPost(input: ZernioPostInput): Record<string, unknown> {
  const mediaNecessaire = new Set(['instagram', 'tiktok', 'youtube', 'pinterest']);
  const sansMedia = input.destinations.filter((d) => mediaNecessaire.has(d.platform));
  if (sansMedia.length > 0 && (!input.mediaItems || input.mediaItems.length === 0)) {
    throw new Error(
      `${sansMedia.map((d) => d.platform).join(', ')} exige une image ou une vidéo : ajoutez un média avant de confirmer.`,
    );
  }
  for (const d of input.destinations) {
    if (!isZernioPlatformSlug(d.platform)) throw new Error(`Plateforme inconnue : ${d.platform}`);
    if (!d.accountId) throw new Error(`Compte manquant pour ${d.platform}`);
  }
  const body: Record<string, unknown> = {
    content: input.content.slice(0, 10_000),
    platforms: input.destinations.map((d) => {
      const entree: Record<string, unknown> = { platform: d.platform, accountId: d.accountId };
      const propre = (d.customContent ?? '').trim();
      if (propre) entree.customContent = propre.slice(0, 10_000);
      return entree;
    }),
  };
  if (input.mediaItems && input.mediaItems.length > 0) {
    body.mediaItems = input.mediaItems.slice(0, 10).map((m) => ({ type: m.type, url: m.url }));
  }
  if (input.mode === 'draft') body.isDraft = true;
  else if (input.mode === 'now') body.publishNow = true;
  else if (input.mode === 'scheduled') {
    if (!input.scheduledFor) throw new Error('Date de programmation manquante.');
    body.scheduledFor = input.scheduledFor;
    if (input.timezone) body.timezone = input.timezone;
  }
  if (input.externalId) body.externalId = input.externalId.slice(0, 255);
  return body;
}

/**
 * Retire le nom du fournisseur technique des réseaux sociaux d’un texte
 * destiné au navigateur (message distant, ancien libellé, journal). Le
 * fournisseur reste interne : l’utilisateur ne voit que le réseau ou
 * « les réseaux sociaux ».
 */
export function texteClientSansNomFournisseur(message: unknown): string {
  if (typeof message !== 'string') return '';
  return message
    .replace(/\(\s*Zernio\s*\)/gi, '')
    .replace(/\bAPI\s+Zernio\b/gi, 'service des réseaux sociaux')
    .replace(/profil\s+Zernio/gi, 'espace réseaux sociaux')
    .replace(/chez\s+Zernio/gi, 'dans les réseaux sociaux')
    .replace(/par\s+Zernio/gi, 'par le service des réseaux sociaux')
    .replace(/^\s*Zernio\b/gim, 'Les réseaux sociaux')
    .replace(/\bZernio\b/gi, 'les réseaux sociaux')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Message d'erreur du service réseaux sociaux sanitisé (jamais de clé ni de corps brut complet). */
export function messageErreurZernio(status: number, body: unknown): string {
  const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
  const code = typeof err?.code === 'string' ? err.code : '';
  const message = texteClientSansNomFournisseur(typeof err?.message === 'string' ? err.message.slice(0, 300) : '');
  if (status === 401) return 'Le service des réseaux sociaux a refusé l’accès (401). Vérifiez la configuration côté serveur SORAHNEX.';
  if (status === 402) return `Paiement requis (402)${code ? ` [${code}]` : ''} : ${message || 'forfait ou crédits insuffisants pour publier sur ce réseau.'}`;
  if (status === 404) return 'Ressource introuvable (404) : le compte ou l’espace réseaux sociaux a peut-être été déconnecté.';
  if (message) return `Le service des réseaux sociaux a répondu HTTP ${status}${code ? ` [${code}]` : ''} : ${message}`;
  return `Le service des réseaux sociaux a répondu HTTP ${status}.`;
}

/**
 * Contrôle de forme d’une clé Chariow, aligné sur le connecteur d’import
 * (`src/business/importer/chariow-api.ts`) : vide, espace/caractère de
 * contrôle, préfixe autre que `sk_` ou longueur implausible sont refusés
 * avant tout appel réseau. La validité réelle reste prouvée par la sonde.
 */
export function validerCleChariow(raw: unknown): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return { ok: false, message: 'La clé API Chariow est requise.' };
  }
  const cle = raw.trim();
  if (/[\s\u0000-\u001f\u007f]/.test(cle)) {
    return { ok: false, message: 'La clé API contient un espace ou un caractère invisible : recopiez-la sans espace.' };
  }
  if (!cle.startsWith('sk_')) {
    return { ok: false, message: 'Une clé Chariow commence par « sk_ » (clé de boutique, créée dans Settings → API Keys).' };
  }
  if (cle.length < 20) {
    return { ok: false, message: 'Cette clé est trop courte pour être une clé Chariow. Vérifiez la copie (elle n’est affichée qu’une fois).' };
  }
  return { ok: true, value: cle };
}

/* -------------------------------------------------------------------------- */
/* Validation des formulaires de connexion — un contrôle par fournisseur      */
/* -------------------------------------------------------------------------- */
/*
 * Mécanisme commun, formes propres à chaque fournisseur : la présence des
 * champs obligatoires est vérifiée une seule fois pour tous les connecteurs
 * (`validerChampsRequis`), puis chaque fournisseur valide la FORME de ses
 * identifiants selon ses propres spécifications (préfixes, longueurs,
 * motifs documentés). Aucune forme générique n'est imposée incompatible :
 * une clé bien formée mais révoquée reste refusée par la sonde réseau,
 * jamais l'inverse.
 */

export type ResultatValidation<T> = { ok: true; value: T } | { ok: false; message: string };

function textePropre(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : '';
}

function contientEspaceOuControle(valeur: string): boolean {
  return /[\s\u0000-\u001f\u007f]/.test(valeur);
}

/** Champs obligatoires par fournisseur, avant tout appel réseau. */
export const CHAMPS_REQUIS_CONNECTEUR: Record<string, Array<{ name: string; label: string }>> = {
  woocommerce: [
    { name: 'url', label: 'l’adresse de la boutique' },
    { name: 'consumer_key', label: 'la Consumer key' },
    { name: 'consumer_secret', label: 'le Consumer secret' },
  ],
  prestashop: [
    { name: 'url', label: 'l’adresse de la boutique' },
    { name: 'api_key', label: 'la clé Webservice' },
  ],
  telegram: [{ name: 'bot_token', label: 'le jeton du bot' }],
  paystack: [{ name: 'secret_key', label: 'la clé secrète Paystack' }],
  flutterwave: [{ name: 'secret_key', label: 'la clé secrète Flutterwave' }],
  shopify: [
    { name: 'shop_domain', label: 'le domaine de la boutique (…myshopify.com)' },
    { name: 'access_token', label: 'le jeton d’accès Admin API' },
  ],
  chariow: [{ name: 'api_key', label: 'la clé API Chariow' }],
  takealot: [{ name: 'api_key', label: 'la clé API vendeur Takealot' }],
  jumia: [
    { name: 'pays', label: 'le pays de vente' },
    { name: 'identifiant', label: 'l’identifiant du Seller Centre' },
    { name: 'api_key', label: 'la clé API du Seller Centre' },
  ],
  webhooks: [{ name: 'url', label: 'l’URL du webhook de destination' }],
  zernio: [],
};

/** Présence des champs obligatoires du fournisseur (avant sonde et coffre). */
export function validerChampsRequis(
  provider: string,
  fields: Record<string, string>,
): { ok: true } | { ok: false; message: string } {
  const requis = CHAMPS_REQUIS_CONNECTEUR[provider];
  if (!requis) return { ok: true }; // fournisseur inconnu : la sonde refuse ensuite, nommément
  const manquants = requis.filter((c) => textePropre(fields[c.name]) === '').map((c) => c.label);
  if (manquants.length === 0) return { ok: true };
  return {
    ok: false,
    message: `Formulaire incomplet : renseignez ${manquants.join(', ')}, puis relancez le test. Aucun identifiant n’a été envoyé au fournisseur.`,
  };
}

/** Jeton d’application personnalisée Shopify (`shpat_…`), même règle que l’importateur. */
export function validerJetonShopify(raw: unknown): ResultatValidation<string> {
  const jeton = textePropre(raw);
  if (!jeton) return { ok: false, message: 'Le jeton d’accès Admin API Shopify est requis.' };
  if (contientEspaceOuControle(jeton)) {
    return { ok: false, message: 'Le jeton Shopify contient un espace ou un caractère invisible : recopiez-le en entier.' };
  }
  if (!jeton.startsWith('shpat_')) {
    return { ok: false, message: 'Le jeton doit commencer par « shpat_ » : créez une application personnalisée dans Paramètres → Applications → Développer des applications.' };
  }
  if (jeton.length < 20) return { ok: false, message: 'Ce jeton semble incomplet : recopiez-le en entier (il n’est affiché qu’une fois).' };
  return { ok: true, value: jeton };
}

/** Paire WooCommerce : `ck_…` + secret, sans espace — aligné sur `validateWooCredentials`. */
export function validerClesWooCommerce(
  rawKey: unknown,
  rawSecret: unknown,
): ResultatValidation<{ key: string; secret: string }> {
  const cle = textePropre(rawKey);
  const secret = textePropre(rawSecret);
  if (!cle || !secret) {
    return { ok: false, message: 'Les deux clés WooCommerce sont requises : Consumer key ET Consumer secret (WooCommerce → Réglages → Avancé → API REST).' };
  }
  if (contientEspaceOuControle(cle) || contientEspaceOuControle(secret)) {
    return { ok: false, message: 'Les clés WooCommerce ne doivent contenir aucun espace ni retour à la ligne.' };
  }
  if (!cle.startsWith('ck_')) {
    return { ok: false, message: 'Une Consumer key WooCommerce commence par « ck_ ». Vérifiez que vous n’avez pas copié le Consumer secret à sa place.' };
  }
  if (secret.startsWith('ck_')) {
    return { ok: false, message: 'Le « Consumer secret » commence par « ck_ » comme la clé publique : vous avez probablement inversé les deux valeurs.' };
  }
  if (cle.length < 20 || secret.length < 20) {
    return { ok: false, message: 'Une des clés WooCommerce semble incomplète : recopiez-la en entier.' };
  }
  return { ok: true, value: { key: cle, secret } };
}

/** Clé Webservice PrestaShop : forme libre mais bornée (alignée sur la sonde d’import). */
export function validerClePrestashop(raw: unknown): ResultatValidation<string> {
  const cle = textePropre(raw);
  if (!cle) return { ok: false, message: 'La clé Webservice PrestaShop est requise.' };
  if (contientEspaceOuControle(cle)) {
    return { ok: false, message: 'La clé Webservice contient un espace ou un caractère invisible : recopiez-la sans espace.' };
  }
  if (cle.length < 8) {
    return { ok: false, message: 'Cette clé semble trop courte : la clé générée dans Paramètres avancés → Webservice fait 32 caractères.' };
  }
  return { ok: true, value: cle };
}

/** Jeton de bot Telegram : `<id numérique>:<secret>` émis par BotFather. */
export function validerTokenTelegram(raw: unknown): ResultatValidation<string> {
  const jeton = textePropre(raw);
  if (!jeton) return { ok: false, message: 'Le jeton du bot Telegram est requis.' };
  if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(jeton)) {
    return { ok: false, message: 'Format de jeton Telegram inattendu : il ressemble à « 123456789:AA… » (fourni par @BotFather).' };
  }
  return { ok: true, value: jeton };
}

/** Clé secrète Paystack : `sk_live_…` (production) ou `sk_test_…` (test). */
export function validerClePaystack(raw: unknown): ResultatValidation<string> {
  const cle = textePropre(raw);
  if (!cle) return { ok: false, message: 'La clé secrète Paystack est requise.' };
  if (contientEspaceOuControle(cle)) {
    return { ok: false, message: 'La clé Paystack contient un espace ou un caractère invisible : recopiez-la sans espace.' };
  }
  if (!cle.startsWith('sk_live_') && !cle.startsWith('sk_test_')) {
    return { ok: false, message: 'Une clé secrète Paystack commence par « sk_live_ » ou « sk_test_ » (Settings → API Keys & Webhooks). Une clé « pk_… » est publique et ne permet pas de vérifier vos encaissements.' };
  }
  if (cle.length < 20) return { ok: false, message: 'Cette clé semble incomplète : recopiez-la en entier depuis Paramètres → API Keys.' };
  return { ok: true, value: cle };
}

/** Clé secrète Flutterwave : `FLWSECK_…` (ou `FLWSECK-…` selon les générations). */
export function validerCleFlutterwave(raw: unknown): ResultatValidation<string> {
  const cle = textePropre(raw);
  if (!cle) return { ok: false, message: 'La clé secrète Flutterwave est requise.' };
  if (contientEspaceOuControle(cle)) {
    return { ok: false, message: 'La clé Flutterwave contient un espace ou un caractère invisible : recopiez-la sans espace.' };
  }
  if (!/^FLWSECK[_-]/.test(cle)) {
    return { ok: false, message: 'Une clé secrète Flutterwave commence par « FLWSECK » (Settings → API). Une clé « FLWPUBK… » est publique et ne convient pas ici.' };
  }
  if (cle.length < 20) return { ok: false, message: 'Cette clé semble incomplète : recopiez-la en entier depuis Settings → API.' };
  return { ok: true, value: cle };
}

/** Clé API vendeur Takealot : une clé par compte, sans format public imposé. */
export function validerCleTakealot(raw: unknown): ResultatValidation<string> {
  const cle = textePropre(raw);
  if (!cle) return { ok: false, message: 'La clé API vendeur Takealot est requise.' };
  if (contientEspaceOuControle(cle)) {
    return { ok: false, message: 'La clé Takealot contient un espace ou un caractère invisible : recopiez-la sans espace.' };
  }
  if (cle.length < 8) return { ok: false, message: 'Cette clé semble incomplète : il n’existe qu’une clé active par compte ; si elle a été régénérée, c’est la nouvelle qu’il faut coller.' };
  return { ok: true, value: cle };
}

/** Identifiants Seller Center Jumia : pays pris en charge + compte + clé signante. */
export function validerIdentifiantsJumia(
  rawPays: unknown,
  rawIdentifiant: unknown,
  rawCle: unknown,
): ResultatValidation<{ pays: string; hote: string; identifiant: string; cle: string }> {
  const pays = textePropre(rawPays).toUpperCase();
  const hote = hoteSellerCenter(pays);
  if (!hote) return { ok: false, message: 'Pays non pris en charge pour Jumia : NG, EG, KE, MA, GH, CI, SN, UG, TZ, ZA.' };
  const identifiant = textePropre(rawIdentifiant);
  const cle = textePropre(rawCle);
  if (!identifiant) return { ok: false, message: 'L’identifiant du Seller Centre (e-mail du compte) est requis.' };
  if (contientEspaceOuControle(identifiant)) {
    return { ok: false, message: 'L’identifiant du Seller Centre contient un espace : recopiez l’e-mail du compte sans espace.' };
  }
  if (!cle) return { ok: false, message: 'La clé API du Seller Centre est requise.' };
  if (contientEspaceOuControle(cle)) {
    return { ok: false, message: 'La clé API Jumia contient un espace ou un caractère invisible : recopiez-la sans espace.' };
  }
  return { ok: true, value: { pays, hote, identifiant, cle } };
}

/** Clé de déduplication webhook : l'id d'événement Zernio, préfixé. */
/**
 * Classification d'une sonde du fournisseur social (historisée par la
 * surveillance périodique). Règle de gouvernance : `quota` (429) et
 * `temporaire` (5xx/réseau) ne sont JAMAIS une indisponibilité confirmée —
 * rien n'est désactivé automatiquement sur ces verdicts ; seule une
 * répétition observée par l'administrateur peut motiver une action.
 * Aucune plateforme n'est désactivée par ce mécanisme : les flags de
 * disponibilité restent la source de vérité côté code et serveur.
 */
export interface SanteSocialeMesuree {
  configured: boolean;
  httpStatus: number | null;
  latencyMs: number;
  message?: string;
}

export type VerdictSanteSociale = 'ok' | 'non_configure' | 'quota' | 'auth' | 'temporaire' | 'erreur';

export interface SanteSocialeClassee {
  verdict: VerdictSanteSociale;
  erreur: string | null;
  detail: string;
}

export function classerSanteSociale(m: SanteSocialeMesuree): SanteSocialeClassee {
  if (!m.configured) {
    return { verdict: 'non_configure', erreur: 'not_configured', detail: 'Clé du fournisseur social absente de la configuration serveur.' };
  }
  const st = m.httpStatus;
  if (st !== null && st >= 200 && st < 300) return { verdict: 'ok', erreur: null, detail: '' };
  if (st === 429) {
    return { verdict: 'quota', erreur: 'rate_limited', detail: 'Quota fournisseur atteint sur la sonde : limitation temporaire, pas une indisponibilité.' };
  }
  if (st === 401 || st === 403) {
    return { verdict: 'auth', erreur: 'auth_failed', detail: 'Le fournisseur refuse la clé configurée (HTTP ' + st + ').' };
  }
  if (st !== null && st >= 500) {
    return { verdict: 'temporaire', erreur: 'unavailable', detail: 'Erreur serveur fournisseur (HTTP ' + st + ') : transitoire présumé, à confirmer par répétition.' };
  }
  if (st === null) {
    return { verdict: 'temporaire', erreur: 'network', detail: 'Sonde sans réponse réseau' + (m.message ? ' : ' + m.message.slice(0, 160) : '') + '.' };
  }
  return { verdict: 'erreur', erreur: 'rejected', detail: 'Réponse inattendue du fournisseur (HTTP ' + st + ').' };
}

export function cleEvenementZernio(eventId: string): string {
  return `zernio:${eventId}`.slice(0, 200);
}

/** Déduit le type de média d'une URL (extension), pour les médias collés par lien. */
export function typeMediaDepuisUrl(url: string): 'image' | 'video' {
  const clean = url.split('?')[0].toLowerCase();
  return /\.(mp4|mov|webm|m4v)$/.test(clean) ? 'video' : 'image';
}

// ---------------------------------------------------------------------------
// Adaptateurs boutiques / marketplaces — helpers purs
//
// Les sondes et synchronisations vivent dans index.ts ; ici, uniquement des
// fonctions déterministes et testables : normalisation de domaine Shopify,
// signature Seller Center (Jumia), regroupements et mappings de commandes.
// Aucune ne simule une connexion : elles préparent ou traduisent des appels
// réels, selon les documentations officielles vérifiées le 31 décembre 2026
// (Shopify Admin API, Chariow Developer, Takealot Marketplace API,
// Seller Center API Jumia).
// ---------------------------------------------------------------------------

/** Version de l'Admin API Shopify : dernière stable publiée (2026-10,
 *  supportée jusqu'en octobre 2027 ; Shopify bascule automatiquement vers
 *  la plus ancienne version encore accessible en cas de retrait). */
export const SHOPIFY_API_VERSION = '2026-10';

const SHOPIFY_SUFFIX = '.myshopify.com';

/**
 * Réduit une saisie utilisateur au domaine d'administration Shopify
 * (`xxx.myshopify.com`, un seul label) ou null si ce n'en est pas un.
 * Même règle que le client importateur (`src/business/importer/shopify-api`) :
 * jamais de domaine deviné depuis une adresse de vitrine.
 */
export function normaliserDomaineShopify(brut: unknown): string | null {
  const texte = typeof brut === 'string' ? brut.trim() : '';
  if (!texte) return null;
  let host = '';
  try {
    host = new URL(/^https?:\/\//i.test(texte) ? texte : `https://${texte}`).hostname.toLowerCase();
  } catch { return null; }
  if (!host.endsWith(SHOPIFY_SUFFIX)) return null;
  const label = host.slice(0, -SHOPIFY_SUFFIX.length);
  if (!label || label.includes('.') || !/^[a-z0-9][a-z0-9-]*$/.test(label)) return null;
  return `${label}${SHOPIFY_SUFFIX}`;
}

export function urlAdminShopify(domaine: string, chemin: string): string {
  return `https://${domaine}/admin/api/${SHOPIFY_API_VERSION}/${chemin.replace(/^\/+/, '')}`;
}

// --- Forme commune des commandes synchronisées (module bg_module_sales_orders)

export interface LigneCommandeLocale {
  id: string;
  productId: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPct: number;
  taxPct: number;
}

export interface CommandeLocale {
  number: string;
  status: 'brouillon' | 'en_preparation' | 'expedie' | 'livre' | 'annule';
  orderedAt: string;
  currency: string;
  notes: string;
  lines: LigneCommandeLocale[];
}

function txt(v: unknown, max = 200): string {
  return (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, max);
}

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function objet(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

export function statutCommandeShopify(financial: unknown, fulfillment: unknown): CommandeLocale['status'] {
  const fin = txt(financial, 30).toLowerCase();
  const ful = txt(fulfillment, 30).toLowerCase();
  if (fin === 'voided' || fin === 'refunded' || ful === 'cancelled') return 'annule';
  if (ful === 'fulfilled') return 'livre';
  if (fin === 'paid' || fin === 'partially_paid' || ful === 'partial' || ful === 'in_progress') return 'en_preparation';
  return 'brouillon';
}

export function mapperCommandeShopify(oRaw: unknown): CommandeLocale {
  const o = objet(oRaw);
  const client = objet(o.customer);
  const nomClient = [client.first_name, client.last_name].map((v) => txt(v, 60)).filter(Boolean).join(' ').trim();
  const items = Array.isArray(o.line_items) ? o.line_items : [];
  return {
    number: `SH-${txt(o.order_number ?? o.name ?? o.id, 40)}`,
    status: statutCommandeShopify(o.financial_status, o.fulfillment_status),
    orderedAt: txt(o.created_at, 10),
    currency: txt(o.currency, 3).toUpperCase() || 'USD',
    notes: nomClient ? `Client boutique : ${nomClient}` : 'Commande synchronisée depuis Shopify',
    lines: items.slice(0, 60).map((liRaw, i) => {
      const li = objet(liRaw);
      return {
        id: `sh-${txt(o.id, 30)}-${txt(li.id ?? i, 30)}`,
        productId: txt(li.product_id, 40),
        description: txt(li.title ?? li.name ?? 'Article', 200),
        quantity: Math.max(0, num(li.quantity)),
        unitPrice: Math.max(0, num(li.price)),
        discountPct: 0,
        taxPct: 0,
      };
    }),
  };
}

// --- Jumia Seller Center : signature officielle (doc « Signing Requests »,
// sellerapi.sellercenter.jumia.com) : paramètres triés par nom, encodés
// RFC 3986 `nom=valeur` joints par `&`, HMAC-SHA256 avec la clé API, hex.

export function encoderRfc3986(v: string): string {
  return encodeURIComponent(v).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')}`);
}

export function chaineASignerSellerCenter(params: Record<string, string>): string {
  return Object.keys(params).sort()
    .map((k) => `${encoderRfc3986(k)}=${encoderRfc3986(params[k])}`)
    .join('&');
}

export async function signerSellerCenter(params: Record<string, string>, apiKey: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(apiKey), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(chaineASignerSellerCenter(params)));
  return bytesToHex(new Uint8Array(sig));
}

const HOTES_SELLER_CENTER: Record<string, string> = {
  NG: 'sellercenter-api.jumia.com.ng',
  EG: 'sellercenter-api.jumia.com.eg',
  KE: 'sellercenter-api.jumia.co.ke',
  MA: 'sellercenter-api.jumia.ma',
  GH: 'sellercenter-api.jumia.com.gh',
  CI: 'sellercenter-api.jumia.com.ci',
  SN: 'sellercenter-api.jumia.sn',
  UG: 'sellercenter-api.jumia.co.ug',
  TZ: 'sellercenter-api.jumia.co.tz',
  ZA: 'sellercenter-api.jumia.co.za',
};

export function hoteSellerCenter(pays: unknown): string | null {
  const code = txt(pays, 8).trim().toUpperCase();
  return HOTES_SELLER_CENTER[code] ?? null;
}

/** Horodatage ISO 8601 au format attendu par Seller Center (`...+00:00`). */
export function horodatageSellerCenter(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}T${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}+00:00`;
}

export function statutCommandeJumia(status: unknown): CommandeLocale['status'] {
  return statutCommandeJumiaDepuisItems(status);
}

export function mapperCommandeJumia(oRaw: unknown, lignes: LigneCommandeLocale[]): CommandeLocale {
  const o = objet(oRaw);
  const nomClient = [o.CustomerFirstName, o.CustomerLastName].map((v) => txt(v, 60)).filter(Boolean).join(' ').trim();
  return {
    number: `JM-${txt(o.OrderNumber ?? o.OrderId ?? o.id, 40)}`,
    status: statutCommandeJumiaDepuisItems(o.Statuses ?? o.statuses ?? o.Status ?? o.status),
    orderedAt: txt(o.CreatedAt ?? o.created_at, 10),
    currency: txt(o.Currency ?? o.currency, 3).toUpperCase() || 'XOF',
    notes: nomClient ? `Client boutique : ${nomClient}` : 'Commande synchronisée depuis Jumia',
    lines: lignes,
  };
}

export function mapperLigneJumia(orderId: string, itRaw: unknown, i: number): LigneCommandeLocale {
  const it = objet(itRaw);
  return {
    id: `jm-${orderId}-${txt(it.OrderItemId ?? it.id ?? i, 30)}`,
    productId: txt(it.Sku ?? it.sku ?? it.ProductId, 60),
    description: txt(it.Name ?? it.name ?? it.ItemName ?? 'Article', 200),
    quantity: Math.max(0, num(it.Quantity ?? it.quantity ?? 1)),
    unitPrice: Math.max(0, num(it.Price ?? it.price ?? it.ItemPrice)),
    discountPct: 0,
    taxPct: 0,
  };
}

// --- Takealot Marketplace API : GET /v1/sales renvoie une ligne par article
// vendu (`orderId`, `sku`, `sellingPrice`, `order_date` documentés) :
// regroupement par commande ici, lecture tolérante camelCase/snake_case.

export function grouperVentesTakealot(itemsRaw: unknown): Array<{ orderId: string; data: CommandeLocale }> {
  const items = Array.isArray(itemsRaw) ? itemsRaw : [];
  const groupes = new Map<string, { date: string; lines: LigneCommandeLocale[] }>();
  for (const itRaw of items) {
    const it = objet(itRaw);
    const orderId = txt(it.orderId ?? it.order_id ?? it.orderID, 40);
    if (!orderId) continue;
    const g = groupes.get(orderId) ?? { date: txt(it.order_date ?? it.orderDate ?? it.date, 10), lines: [] as LigneCommandeLocale[] };
    g.lines.push({
      id: `tak-${orderId}-${g.lines.length}`,
      productId: txt(it.sku ?? it.product_sku, 60),
      description: txt(it.product_title ?? it.title ?? it.sku ?? 'Article', 200),
      quantity: Math.max(1, num(it.quantity ?? it.qty ?? 1)),
      unitPrice: Math.max(0, num(it.sellingPrice ?? it.selling_price ?? it.price)),
      discountPct: 0,
      taxPct: 0,
    });
    groupes.set(orderId, g);
  }
  return [...groupes.entries()].map(([orderId, g]) => ({
    orderId,
    data: {
      number: `TAK-${orderId}`,
      status: 'en_preparation' as const,
      orderedAt: g.date,
      currency: 'ZAR',
      notes: 'Vente synchronisée depuis Takealot',
      lines: g.lines.slice(0, 60),
    },
  }));
}

// --- Chariow : GET /v1/sales (statuts et montants documentés sur
// chariow.dev) — une vente = une ligne (produit numérique).

export function statutVenteChariow(status: unknown): CommandeLocale['status'] {
  const s = txt(status, 40).toLowerCase();
  if (s === 'completed' || s === 'settled') return 'livre';
  if (s === 'failed' || s === 'abandoned' || s === 'cancelled' || s === 'canceled') return 'annule';
  return 'brouillon';
}

export function mapperVenteChariow(vRaw: unknown): CommandeLocale & { id: string } {
  const v = objet(vRaw);
  const montant = objet(v.amount);
  const produit = objet(v.product);
  const client = objet(v.customer);
  const nomClient = [client.first_name ?? client.name, client.last_name]
    .map((x) => txt(x, 60)).filter(Boolean).join(' ').trim();
  return {
    id: txt(v.id, 60),
    number: `CH-${txt(v.id, 40)}`,
    status: statutVenteChariow(v.status),
    orderedAt: txt(v.created_at, 10),
    currency: txt(montant.currency, 3).toUpperCase() || 'USD',
    notes: nomClient ? `Client boutique : ${nomClient}` : 'Vente synchronisée depuis Chariow',
    lines: [{
      id: `ch-${txt(v.id, 40)}`,
      productId: txt(produit.id, 60),
      description: txt(produit.name ?? 'Produit Chariow', 200),
      quantity: 1,
      unitPrice: Math.max(0, num(montant.value ?? v.total)),
      discountPct: 0,
      taxPct: 0,
    }],
  };
}

// --- PrestaShop webservice : le JSON encapsule chaque élément sous sa clé
// singulière ({"orders":[{"order":{...}}]}) — dépliage tolérant ici.

export function extraireElementsPrestashop(json: unknown, clePlurielle: string): Array<Record<string, unknown>> {
  const brut = objet(json)[clePlurielle];
  const liste = Array.isArray(brut) ? brut : brut && typeof brut === 'object' ? [brut] : [];
  const singulier = clePlurielle.endsWith('s') ? clePlurielle.slice(0, -1) : clePlurielle;
  const out: Array<Record<string, unknown>> = [];
  for (const el of liste) {
    const o = objet(el);
    const inner = objet(o[singulier]);
    out.push(Object.keys(inner).length ? inner : o);
  }
  return out;
}

function sansAccents(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function statutCommandePrestashop(nomEtat: unknown): CommandeLocale['status'] {
  const s = sansAccents(txt(nomEtat, 80).toLowerCase());
  if (s.includes('annul') || s.includes('rembours') || s.includes('cancel') || s.includes('refund')) return 'annule';
  if (s.includes('livr') || s.includes('deliver')) return 'livre';
  if (s.startsWith('exped') || s.includes('shipeed') || s.includes('shipped')) return 'expedie';
  if (s.includes('paiement accepte') || s.includes('payment accepted') || s.includes('valid') || s.includes('prepar')) return 'en_preparation';
  return 'brouillon';
}

export const STATUTS_ITEM_JUMIA: Record<string, CommandeLocale['status']> = {
  pending: 'brouillon', canceled: 'annule', cancelled: 'annule', failed: 'annule',
  returned: 'annule', return_waiting_for_approval: 'annule', return_shipped_by_customer: 'annule',
  ready_to_ship: 'en_preparation', shipped: 'expedie', delivered: 'livre', lost: 'annule',
};

/** Statut de commande Jumia déduit des statuts d'items (champ `Statuses`
 *  de GetOrders — jamais un seul statut de commande). Priorité :
 *  annulé/retourné > livré (tous) > expédié > prêt-à-expédier > brouillon. */
export function statutCommandeJumiaDepuisItems(statuses: unknown): CommandeLocale['status'] {
  const liste = (Array.isArray(statuses) ? statuses : [statuses])
    .map((v) => txt(v, 40).toLowerCase());
  if (liste.some((v) => ['canceled', 'cancelled', 'failed', 'returned', 'return_waiting_for_approval', 'lost'].includes(v))) return 'annule';
  if (liste.length > 0 && liste.every((v) => v === 'delivered')) return 'livre';
  if (liste.some((v) => v === 'delivered' || v === 'shipped')) return 'expedie';
  if (liste.some((v) => v === 'ready_to_ship')) return 'en_preparation';
  return 'brouillon';
}

export function extraireLignesPrestashop(commandeRaw: unknown): LigneCommandeLocale[] {
  const cmd = objet(commandeRaw);
  const assoc = objet(cmd.associations);
  const rows = extraireElementsPrestashop(assoc, 'order_rows');
  const idCmd = txt(cmd.id, 30);
  return rows.slice(0, 60).map((r, i) => ({
    id: `ps-${idCmd}-${txt(r.id ?? i, 30)}`,
    productId: txt(r.product_id, 40),
    description: txt(r.product_name ?? 'Article', 200),
    quantity: Math.max(0, num(r.product_quantity)),
    unitPrice: Math.max(0, num(r.unit_price_tax_incl ?? r.unit_price)),
    discountPct: 0,
    taxPct: 0,
  }));
}

// --- Webhook Zernio v2 : événements à souscrire à la création automatique
// (POST /v2/webhooks, doc officielle vérifiée le 31/12/2026). La liste de
// repli ne contient que les événements dont les noms sont ceux des exemples
// officiels de création.

export const EVENEMENTS_WEBHOOK_ZERNIO = [
  'post.published', 'post.failed', 'post.partial', 'post.scheduled', 'post.cancelled',
  'account.connected', 'account.disconnected', 'message.received', 'comment.received',
] as const;

export const EVENEMENTS_WEBHOOK_ZERNIO_CORE = [
  'post.published', 'post.failed', 'post.scheduled',
] as const;

// ---------------------------------------------------------------------------
// Webhooks SORTANTS (émetteur SORAHNEX → URL du marchand : Make, n8n…)
//
// Contrat d'envoi (documenté dans la fiche Connect) :
// - corps JSON : { event, occurred_at, workspace_id, record_id, order } ;
// - en-têtes : `X-Sorahnex-Event`, `X-Sorahnex-Delivery`, et si un secret de
//   signature est défini pour la connexion, `X-Sorahnex-Signature:
//   t=<secondes>,v1=<HMAC-SHA256 hex de `${t}.${corps brut}`>` (clé = octets
//   UTF-8 du secret) — même esprit que Standard Webhooks, vérifiable par le
//   récepteur avec sa seule copie du secret ;
// - relances : 5 tentatives au total, délais croissants (1 min → 5 min →
//   30 min → 2 h → 12 h), puis abandon (`dead`) consigné, jamais de boucle.
// ---------------------------------------------------------------------------

/** Clé de déduplication d'un webhook PSP entrant (Paystack/Flutterwave).
 *  Les identifiants fournisseurs sont souvent numériques (`data.id`) :
 *  ils doivent être convertis en texte AVANT tout repli sur la référence.
 *  Sans cela, une signature valide peut être classée `no_event_key`. */
export function cleEvenementPsp(provider: string, payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const racine = payload as Record<string, unknown>;
  const data = racine.data && typeof racine.data === 'object'
    ? racine.data as Record<string, unknown>
    : {};
  const candidats = provider === 'paystack'
    ? [data.id, data.reference, racine.event]
    : provider === 'flutterwave'
      ? [data.id, data.tx_ref, racine.event]
      : [];
  const brut = candidats.find((v): v is string | number =>
    (typeof v === 'string' && v.trim() !== '')
    || (typeof v === 'number' && Number.isFinite(v)));
  if (brut === undefined) return '';
  const texte = typeof brut === 'number' ? String(brut) : brut.trim();
  return texte ? `${provider}:${texte.slice(0, 200)}` : '';
}

export const LIVRAISON_MAX_TENTATIVES = 5;

const DELAIS_REPRISE_MS = [60_000, 300_000, 1_800_000, 7_200_000, 43_200_000];

/** Délai avant la prochaine tentative après `attempts` échecs (borné). */
export function prochainDelaiLivraisonMs(attempts: number): number {
  const i = Math.max(0, Math.min(attempts, DELAIS_REPRISE_MS.length - 1));
  return DELAIS_REPRISE_MS[i];
}

export async function signerWebhookSortant(secret: string, timestampSec: number, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestampSec}.${body}`));
  return bytesToHex(new Uint8Array(sig));
}

/** Comparaison de chaînes en temps (quasi) constant — jetons système. */
export function comparerConstantTemps(a: string, b: string): boolean {
  const ba = new TextEncoder().encode(a);
  const bb = new TextEncoder().encode(b);
  return constantTimeEqual(ba, bb);
}

export { bytesToHex };
