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

/** Message d'erreur Zernio sanitisé (jamais de clé ni de corps brut complet). */
export function messageErreurZernio(status: number, body: unknown): string {
  const err = (body as { error?: { code?: string; message?: string } } | null)?.error;
  const code = typeof err?.code === 'string' ? err.code : '';
  const message = typeof err?.message === 'string' ? err.message.slice(0, 300) : '';
  if (status === 401) return 'Zernio a refusé la clé API plateforme (401). Vérifiez le secret ZERNIO_API_KEY côté serveur.';
  if (status === 402) return `Paiement requis chez Zernio (402)${code ? ` [${code}]` : ''} : ${message || 'forfait ou crédits X insuffisants côté plateforme SORAHNEX.'}`;
  if (status === 404) return 'Ressource Zernio introuvable (404) : le compte ou le profil a peut-être été déconnecté.';
  if (message) return `Zernio (HTTP ${status})${code ? ` [${code}]` : ''} : ${message}`;
  return `Zernio a répondu HTTP ${status}.`;
}

/** Clé de déduplication webhook : l'id d'événement Zernio, préfixé. */
export function cleEvenementZernio(eventId: string): string {
  return `zernio:${eventId}`.slice(0, 200);
}

/** Déduit le type de média d'une URL (extension), pour les médias collés par lien. */
export function typeMediaDepuisUrl(url: string): 'image' | 'video' {
  const clean = url.split('?')[0].toLowerCase();
  return /\.(mp4|mov|webm|m4v)$/.test(clean) ? 'video' : 'image';
}

export { bytesToHex };
