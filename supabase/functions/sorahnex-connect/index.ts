/**
 * SORAHNEX Connect — Edge Function des connexions externes.
 *
 * STATUT : **PRÉPARÉE, NON DÉPLOYÉE.** Aucun déploiement sans autorisation
 * explicite. Checklist de déploiement final groupé :
 *   1. Appliquer les migrations `20261228230000` (socle) et
 *      `20261228240000` (Zernio) — autorisation requise.
 *   2. Secrets serveur : `ZERNIO_API_KEY` (clé plateforme Zernio, créée sur
 *      zernio.com/dashboard/api-keys) et `ZERNIO_WEBHOOK_SECRET` (secret du
 *      webhook Zernio créé avec l'URL de cette fonction). Jamais côté client.
 *   3. Déployer (`supabase functions deploy sorahnex-connect`), vérifier les
 *      grants EXECUTE (`service_role` ici).
 *   4. pg_cron (synchros) : décision séparée.
 *
 * ## Pourquoi zéro import distant
 *
 * Les fonctions saines de ce projet sont en HTTP pur (un import distant a
 * déjà causé des 503 BOOT_ERROR). Seul un import RELATIF local
 * (`./logic.ts`, bundlé au déploiement) est utilisé, pour la logique pure
 * testable (signature webhooks, corps de publication Zernio).
 *
 * ## Sécurité — les invariants
 *
 * - `verify_jwt = false` : deux entrées — navigateur (JWT vérifié ICI via
 *   JWKS : signature + expiration) et webhooks fournisseurs (signature
 *   HMAC). Sans preuve valide, rien ne passe.
 * - Le `workspace_id` n'est JAMAIS pris du corps de requête : RPC `bgc_*`
 *   (`bg_require_workspace` sur le `sub` vérifié) ou ligne de connexion.
 * - Secrets : uniquement Vault (namespacé par connexion, `service_role`
 *   seul) pour les clés marchands ; `ZERNIO_API_KEY` /
 *   `ZERNIO_WEBHOOK_SECRET` sont des secrets d'environnement Edge, lus
 *   seulement ici, jamais journalisés ni renvoyés au navigateur.
 * - Publications sociales : `confirmed:true` exigé côté serveur — l'Edge
 *   refuse toute création de post sans confirmation explicite de
 *   l'utilisateur (l'Agent IA prépare des brouillons, il ne publie jamais).
 * - URLs fournisseurs saisies par l'utilisateur : garde anti-SSRF
 *   (HTTPS public, timeout). Clé Zernio : Bearer uniquement, jamais en URL.
 *
 * ## Zernio (Phase 2)
 *
 * Un profil Zernio par workspace (`externalId` = workspace_id), créé à
 * l'activation. Comptes connectés via `POST /v2/connections` (OAuth
 * officiels, sélection hébergée par Zernio si `hostedSelection`). Posts via
 * `POST /v2/posts` + `Idempotency-Key`. Webhooks v2 Standard Webhooks
 * signés, dédupliqués sur l'id d'événement, routés par
 * `data.profile.externalId`. Reddit est temporairement indisponible côté
 * Zernio ; X exige des crédits prépayés côté plateforme — les deux sont
 * reflétés honnêtement dans l'interface et les erreurs.
 */
import {
  cleEvenementZernio, construireCorpsPost, isZernioPlatformConnectable, isZernioPlatformSlug,
  messageErreurZernio, verifierSignatureZernio, type ZernioPlatformSlug,
} from './logic.ts';

const cors: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-application-name, x-retry-count',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

const env = (name: string): string =>
  (globalThis as unknown as { Deno?: { env?: { get(k: string): string | undefined } } })
    .Deno?.env?.get(name) ?? '';

const SUPABASE_URL = env('SUPABASE_URL').replace(/\/+$/, '');
const SERVICE_KEY = env('SUPABASE_SERVICE_ROLE_KEY');
const ZERNIO_API_BASE = 'https://api.zernio.com/v2';

const json = (status: number, body: Record<string, unknown>): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const erreur = (status: number, code: string, message: string): Response =>
  json(status, { ok: false, error: { code, message } });

class ErreurCodee extends Error {
  code: string;
  status: number;
  constructor(code: string, status: number, message: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}
const erreurZernioNonConfiguree = () => new ErreurCodee(
  'zernio_not_configured', 503,
  'La clé API Zernio (plateforme) n’est pas encore configurée côté serveur SORAHNEX. Ajoutez le secret ZERNIO_API_KEY (Supabase → Edge Functions → Secrets) pour activer les réseaux sociaux.',
);

// ---------------------------------------------------------------------
// Utilitaires
// ---------------------------------------------------------------------

function b64urlDecode(part: string): Uint8Array {
  const b64 = part.replace(/-/g, '+').replace(/_/g, '/');
  const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function fetchTimeout(url: string, init: RequestInit, ms = 12_000): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

const str = (v: unknown, max = 2000): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Garde anti-SSRF minimale pour les URL saisies par les marchands. */
function urlFournisseur(raw: string): { base: string; host: string } | null {
  let u: URL;
  try { u = new URL(raw.trim()); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  const host = u.hostname.toLowerCase();
  if (
    host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal') ||
    host === '::1' || host === '[::1]' ||
    /^127\./.test(host) || /^10\./.test(host) || /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) || host === '0.0.0.0'
  ) return null;
  u.pathname = u.pathname.replace(/\/+$/, '');
  u.search = '';
  u.hash = '';
  return { base: u.toString().replace(/\/+$/, ''), host };
}

// ---------------------------------------------------------------------
// JWT (JWKS) — les actions navigateur exigent un token vérifié
// ---------------------------------------------------------------------

let jwksCache: { keys: JsonWebKey[]; at: number } | null = null;

async function jwks(): Promise<JsonWebKey[]> {
  if (jwksCache && Date.now() - jwksCache.at < 10 * 60_000) return jwksCache.keys;
  const res = await fetchTimeout(`${SUPABASE_URL}/auth/v1/.well-known/jwks.json`, {}, 8_000);
  if (!res.ok) throw new Error('jwks unavailable');
  const body = (await res.json()) as { keys?: JsonWebKey[] };
  const keys = body.keys ?? [];
  jwksCache = { keys, at: Date.now() };
  return keys;
}

type Jwk = JsonWebKey & { kid?: string; alg?: string; kty?: string };

async function verifierJwt(token: string): Promise<{ sub: string } | null> {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const header = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[0]))) as { kid?: string; alg?: string };
    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(parts[1]))) as { sub?: string; exp?: number };
    if (!payload.sub || !payload.exp || payload.exp * 1000 < Date.now()) return null;
    const keys = (await jwks()) as Jwk[];
    const jwk = keys.find((k) => k.kid === header.kid) ?? keys[0];
    if (!jwk) return null;
    const algo: RsaHashedImportParams | EcKeyImportParams = jwk.kty === 'EC'
      ? { name: 'ECDSA', namedCurve: 'P-256' }
      : { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
    const key = await crypto.subtle.importKey('jwk', jwk as JsonWebKey, algo, false, ['verify']);
    const ok = await crypto.subtle.verify(
      jwk.kty === 'EC' ? { name: 'ECDSA', hash: 'SHA-256' } : 'RSASSA-PKCS1-v1_5',
      key, b64urlDecode(parts[2]) as BufferSource, new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    return ok ? { sub: payload.sub } : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------
// PostgREST RPC + lectures (service_role — serveur uniquement)
// ---------------------------------------------------------------------

async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  const res = await fetchTimeout(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let parsed: unknown = null;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  if (!res.ok) {
    const msg = (parsed as { message?: string } | null)?.message ?? `RPC ${fn} HTTP ${res.status}`;
    throw new Error(msg);
  }
  return parsed as T;
}

async function restSelect<T>(table: string, query: string): Promise<T[]> {
  const res = await fetchTimeout(
    `${SUPABASE_URL}/rest/v1/${table}?${query}`,
    { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } }, 8_000,
  );
  if (!res.ok) return [];
  const rows = await res.json().catch(() => []);
  return Array.isArray(rows) ? (rows as T[]) : [];
}

interface ConnectionRow {
  id: string; workspace_id: string; user_id: string; provider: string; label: string; status: string;
  metadata: Record<string, unknown>;
}

async function lireConnection(connectionId: string): Promise<ConnectionRow | null> {
  const rows = await restSelect<Record<string, unknown>>(
    'bgc_connections',
    `id=eq.${encodeURIComponent(connectionId)}&select=id,workspace_id,user_id,provider,label,status,metadata`,
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: str(r.id), workspace_id: str(r.workspace_id), user_id: str(r.user_id),
    provider: str(r.provider), label: str(r.label), status: str(r.status),
    metadata: (r.metadata as Record<string, unknown>) ?? {},
  };
}

async function connexionWorkspace(workspaceId: string, provider: string): Promise<ConnectionRow | null> {
  const rows = await restSelect<Record<string, unknown>>(
    'bgc_connections',
    `workspace_id=eq.${encodeURIComponent(workspaceId)}&provider=eq.${encodeURIComponent(provider)}&select=id,workspace_id,user_id,provider,label,status,metadata&limit=1`,
  );
  const r = rows[0];
  if (!r) return null;
  return {
    id: str(r.id), workspace_id: str(r.workspace_id), user_id: str(r.user_id),
    provider: str(r.provider), label: str(r.label), status: str(r.status),
    metadata: (r.metadata as Record<string, unknown>) ?? {},
  };
}

/** Journal : table serveur `bgc_sync_runs` + miroir `bg2_connect_runs` pour l'interface. */
async function journaliser(userId: string, workspaceId: string, connectionId: string | null, provider: string, action: string, ok: boolean, detail: string, records = 0): Promise<void> {
  try {
    await rpc('bgc_run_append', {
      p_user_id: userId, p_workspace_id: workspaceId, p_connection_id: connectionId,
      p_provider: provider, p_action: action, p_ok: ok, p_records: records, p_detail: detail.slice(0, 500),
    });
  } catch { /* le journal ne doit jamais faire échouer l'action */ }
  try {
    await rpc('bg_create_scoped_module_record', {
      p_user_id: userId, p_workspace_id: workspaceId, p_category: 'bg2_connect_runs',
      p_data: { provider, connectionLabel: provider, action, ok, detail: detail.slice(0, 300), at: new Date().toISOString() },
      p_dedupe_key: null,
    });
  } catch { /* miroir d'affichage : best-effort */ }
}

// ---------------------------------------------------------------------
// Zernio — client HTTP (clé plateforme, Bearer uniquement, jamais en URL)
// ---------------------------------------------------------------------

function cleZernio(): string {
  const key = env('ZERNIO_API_KEY');
  if (!key) throw erreurZernioNonConfiguree();
  return key;
}

async function zernioFetch(path: string, init: { method?: string; body?: unknown; idempotencyKey?: string } = {}): Promise<{ status: number; body: Record<string, unknown> | null }> {
  const headers: Record<string, string> = { Authorization: `Bearer ${cleZernio()}` };
  if (init.body !== undefined) headers['Content-Type'] = 'application/json';
  if (init.idempotencyKey) headers['Idempotency-Key'] = init.idempotencyKey;
  const res = await fetchTimeout(`${ZERNIO_API_BASE}${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
  }, 15_000);
  const text = await res.text();
  let body: Record<string, unknown> | null = null;
  try { body = JSON.parse(text) as Record<string, unknown>; } catch { body = null; }
  return { status: res.status, body };
}

function exigerOkZernio(r: { status: number; body: Record<string, unknown> | null }): void {
  if (r.status < 200 || r.status >= 300) {
    throw new ErreurCodee('zernio_error', 502, messageErreurZernio(r.status, r.body));
  }
}

const uuid = (): string => crypto.randomUUID();

interface ZernioAccount {
  id: string; platform: string; username?: string; displayName?: string;
  status?: string; needsReconnection?: boolean; profileId?: string; avatarUrl?: string;
}

/** Vocabulaire local des statuts de compte (aligné sur le CHECK de bgc_social_accounts). */
const STATUTS_COMPTE_CONNUS = new Set(['connected', 'disconnected', 'parked', 'needs_reconnect']);

/**
 * Ramène le statut Zernio d'un compte au vocabulaire local — Phase 5.
 * La liste des comptes n'est plus filtrée sur `status=connected` côté
 * Zernio : un compte déconnecté/parké doit apparaître dans l'UI (badge
 * « à reconnecter », exclu des destinations) et son statut doit se
 * propager au miroir local, au lieu de rester figé sur `connected`.
 */
function statutCompteNormalise(brut: string, needsReconnection: boolean): string {
  const s = brut.trim().toLowerCase();
  if (STATUTS_COMPTE_CONNUS.has(s)) return s;
  if (needsReconnection) return 'needs_reconnect';
  // Statut Zernio inconnu : considéré connecté — un échec réel sera
  // signalé explicitement par Zernio à la publication (422 account_restricted).
  return 'connected';
}

async function zernioListerComptes(profileId: string): Promise<ZernioAccount[]> {
  const r = await zernioFetch(`/accounts?profileId=${encodeURIComponent(profileId)}&limit=100`);
  exigerOkZernio(r);
  const data = (r.body?.data ?? []) as Array<Record<string, unknown>>;
  return data.map((a) => ({
    id: str(a.id), platform: str(a.platform),
    username: str(a.username ?? a.handle, 120) || undefined,
    displayName: str(a.displayName ?? a.name, 120) || undefined,
    status: statutCompteNormalise(str(a.status, 40), a.needsReconnection === true),
    needsReconnection: a.needsReconnection === true,
    profileId: str(a.profileId, 80) || undefined,
    avatarUrl: str(a.avatarUrl ?? a.profilePictureUrl, 400) || undefined,
  })).filter((a) => a.id && a.platform);
}

/** Assure le profil Zernio du workspace (externalId = workspace_id, idempotent). */
async function zernioProfilAssure(userId: string, workspaceId: string, label: string): Promise<{ profileId: string; connectionId: string }> {
  cleZernio();
  const externalId = workspaceId;
  let profileId = '';
  const existant = await zernioFetch(`/profiles?externalId=${encodeURIComponent(externalId)}`);
  exigerOkZernio(existant);
  const data = (existant.body?.data ?? []) as Array<Record<string, unknown>>;
  profileId = str(data[0]?.id, 80);
  if (!profileId) {
    const cree = await zernioFetch('/profiles', {
      method: 'POST',
      body: { name: str(label, 120) || 'Entreprise SORAHNEX', externalId },
      idempotencyKey: `sorahnex-profile-${workspaceId}`.slice(0, 255),
    });
    exigerOkZernio(cree);
    profileId = str(cree.body?.id, 80);
  }
  if (!profileId) throw new ErreurCodee('zernio_error', 502, 'Zernio n’a pas renvoyé d’identifiant de profil.');
  const connectionId = await rpc<string>('bgc_connection_upsert', {
    p_user_id: userId, p_workspace_id: workspaceId, p_provider: 'zernio',
    p_label: 'Réseaux sociaux (Zernio)', p_status: 'connected',
    p_external_label: 'Profil Zernio actif',
    p_metadata: { profileId },
  });
  return { profileId, connectionId };
}

async function zernioResyncComptes(userId: string, workspaceId: string, connectionId: string, profileId: string): Promise<ZernioAccount[]> {
  const comptes = await zernioListerComptes(profileId);
  for (const c of comptes) {
    try {
      await rpc('bgc_social_account_upsert', {
        p_user_id: userId, p_workspace_id: workspaceId, p_connection_id: connectionId,
        p_platform: c.platform, p_zernio_account_id: c.id, p_profile_id: profileId,
        p_username: c.username ?? null, p_display_name: c.displayName ?? null,
        p_status: c.status ?? 'connected', p_needs_reconnect: c.needsReconnection ?? false,
        p_avatar_url: c.avatarUrl ?? null,
      });
    } catch { /* un échec unitaire ne bloque pas la liste */ }
  }
  return comptes;
}

async function compteAppartientWorkspace(workspaceId: string, zernioAccountId: string): Promise<boolean> {
  const rows = await restSelect(
    'bgc_social_accounts',
    `workspace_id=eq.${encodeURIComponent(workspaceId)}&zernio_account_id=eq.${encodeURIComponent(zernioAccountId)}&select=id&limit=1`,
  );
  return rows.length > 0;
}

interface PostLocalRow {
  id: string; zernio_post_id: string | null; external_id: string; source: string;
  content: string; media: unknown; destinations: unknown; scheduled_for: string | null;
  status: string; error: string | null; module_record_id: string | null; payload: Record<string, unknown> | null;
}

async function lirePostLocal(workspaceId: string, localId: string): Promise<PostLocalRow | null> {
  const rows = await restSelect<PostLocalRow>(
    'bgc_social_posts',
    `id=eq.${encodeURIComponent(localId)}&workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id,zernio_post_id,external_id,source,content,media,destinations,scheduled_for,status,error,module_record_id,payload&limit=1`,
  );
  return rows[0] ?? null;
}

function donneesMiroirPost(p: {
  zernioPostId: string; externalId: string; source: string; content: string;
  destinations: Array<{ platform: string }>; status: string; scheduledFor: string | null;
  error: string | null; publishedUrls?: string[];
}): Record<string, unknown> {
  return {
    zernioPostId: p.zernioPostId,
    externalId: p.externalId,
    source: p.source,
    content: p.content.slice(0, 500),
    platforms: p.destinations.map((d) => d.platform),
    status: p.status,
    scheduledFor: p.scheduledFor ?? '',
    publishedUrls: p.publishedUrls ?? [],
    error: p.error ?? '',
    updatedAt: new Date().toISOString(),
  };
}

async function miroirPostModule(userId: string, workspaceId: string, localId: string, data: Record<string, unknown>): Promise<void> {
  try {
    const existant = await restSelect<{ module_record_id: string | null }>(
      'bgc_social_posts',
      `id=eq.${encodeURIComponent(localId)}&select=module_record_id&limit=1`,
    );
    const recordId = existant[0]?.module_record_id;
    if (recordId) {
      await rpc('bg_update_module_record', { p_user_id: userId, p_record_id: recordId, p_data: data });
    } else {
      const dedupe = str(data.zernioPostId, 80) ? `zernio:${str(data.zernioPostId, 80)}` : null;
      const cree = await rpc<string>('bg_create_scoped_module_record', {
        p_user_id: userId, p_workspace_id: workspaceId, p_category: 'bg2_social_posts',
        p_data: data, p_dedupe_key: dedupe,
      });
      if (cree) await rpc('bgc_social_post_set_module_record', { p_local_id: localId, p_module_record_id: cree });
    }
  } catch { /* le miroir Business Grow est best-effort, la table serveur fait foi */ }
}

// ---------------------------------------------------------------------
// Sondes fournisseurs (réelles, bornées)
// ---------------------------------------------------------------------

interface ResultatSonde { ok: boolean; message: string; externalLabel?: string }

async function sonde(provider: string, f: Record<string, string>): Promise<ResultatSonde> {
  try {
    switch (provider) {
      case 'woocommerce': {
        const cible = urlFournisseur(f.url ?? '');
        if (!cible) return { ok: false, message: 'Adresse de boutique invalide (HTTPS public requis).' };
        const auth = btoa(`${f.consumer_key ?? ''}:${f.consumer_secret ?? ''}`);
        const res = await fetchTimeout(`${cible.base}/wp-json/wc/v3/products?per_page=1`, {
          headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
        });
        if (!res.ok) return { ok: false, message: `WooCommerce a refusé l'accès (HTTP ${res.status}). Vérifiez la clé, le secret et que les permaliens sont activés.` };
        let nom = '';
        try {
          const pub = await fetchTimeout(`${cible.base}/wp-json/`, { headers: { Accept: 'application/json' } }, 6_000);
          if (pub.ok) nom = str(((await pub.json().catch(() => null)) as { name?: string } | null)?.name ?? '', 120);
        } catch { /* le nom public est un bonus, pas un critère */ }
        return { ok: true, message: 'Boutique WooCommerce joignable avec ces clés.', externalLabel: nom || cible.host };
      }
      case 'prestashop': {
        const cible = urlFournisseur(f.url ?? '');
        if (!cible) return { ok: false, message: 'Adresse de boutique invalide (HTTPS public requis).' };
        const auth = btoa(`${f.api_key ?? ''}:`);
        const res = await fetchTimeout(`${cible.base}/api/shops?format=JSON`, {
          headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
        });
        if (!res.ok) return { ok: false, message: `PrestaShop a refusé l'accès (HTTP ${res.status}). Vérifiez la clé webservice et ses permissions de lecture.` };
        return { ok: true, message: 'Boutique PrestaShop joignable avec cette clé.', externalLabel: cible.host };
      }
      case 'telegram': {
        const token = f.bot_token ?? '';
        if (!/^\d{5,}:[A-Za-z0-9_-]{20,}$/.test(token)) return { ok: false, message: 'Format de jeton Telegram inattendu.' };
        const res = await fetchTimeout(`https://api.telegram.org/bot${token}/getMe`, {}, 8_000);
        const body = (await res.json().catch(() => null)) as { ok?: boolean; description?: string; result?: { username?: string } } | null;
        if (!res.ok || !body?.ok) return { ok: false, message: `Telegram a refusé ce jeton${body?.description ? ` : ${body.description}` : ''}.` };
        return { ok: true, message: 'Bot Telegram vérifié.', externalLabel: body.result?.username ? `@${body.result.username}` : undefined };
      }
      case 'paystack': {
        const res = await fetchTimeout('https://api.paystack.co/balance', {
          headers: { Authorization: `Bearer ${f.secret_key ?? ''}` },
        }, 8_000);
        return res.ok
          ? { ok: true, message: 'Clé Paystack acceptée.' }
          : { ok: false, message: `Paystack a refusé cette clé (HTTP ${res.status}).` };
      }
      case 'flutterwave': {
        const res = await fetchTimeout('https://api.flutterwave.com/v3/transactions?limit=1', {
          headers: { Authorization: `Bearer ${f.secret_key ?? ''}` },
        }, 8_000);
        return res.ok
          ? { ok: true, message: 'Clé Flutterwave acceptée.' }
          : { ok: false, message: `Flutterwave a refusé cette clé (HTTP ${res.status}).` };
      }
      case 'zernio': {
        if (!env('ZERNIO_API_KEY')) {
          return { ok: false, message: 'La clé API Zernio (plateforme) n’est pas encore configurée côté serveur SORAHNEX : ajoutez le secret ZERNIO_API_KEY pour activer ce connecteur.' };
        }
        const r = await zernioFetch('/profiles?limit=1');
        if (r.status < 200 || r.status >= 300) return { ok: false, message: messageErreurZernio(r.status, r.body) };
        return { ok: true, message: 'API Zernio joignable avec la clé plateforme.', externalLabel: 'Zernio connecté' };
      }
      case 'jumia':
      case 'takealot':
      case 'chariow':
        return { ok: false, message: 'La sonde automatique de ce fournisseur reste à confirmer sur sa documentation officielle : connexion non enregistrée pour le moment.' };
      default:
        return { ok: false, message: `Fournisseur « ${provider} » non pris en charge par le service.` };
    }
  } catch {
    return { ok: false, message: 'Le fournisseur est injoignable depuis le serveur (réseau ou adresse incorrecte).' };
  }
}

const CHAMPS_SECRETS: Record<string, string[]> = {
  woocommerce: ['consumer_secret'],
  prestashop: ['api_key'],
  telegram: ['bot_token'],
  paystack: ['secret_key'],
  flutterwave: ['secret_key', 'webhook_hash'],
  jumia: ['api_secret'],
  takealot: ['api_key'],
  chariow: ['api_key'],
};

// ---------------------------------------------------------------------
// Synchro WooCommerce → commandes Business Grow (idempotente)
// ---------------------------------------------------------------------

const WC_STATUS: Record<string, string> = {
  pending: 'brouillon', processing: 'en_preparation', 'on-hold': 'en_preparation',
  completed: 'livre', shipped: 'expedie', cancelled: 'annule', refunded: 'annule', failed: 'annule',
};

interface WcOrder {
  id: number; number?: string; status?: string; currency?: string; date_created?: string;
  billing?: { first_name?: string; last_name?: string; email?: string };
  line_items?: Array<{ id?: number; name?: string; quantity?: number; price?: string; product_id?: number }>;
}

async function syncWooCommerce(userId: string, workspaceId: string, conn: Awaited<ReturnType<typeof lireConnection>>): Promise<{ records: number; message: string }> {
  if (!conn) throw new Error('connection not found');
  const urlBase = str(conn.metadata.url ?? '');
  const cible = urlFournisseur(urlBase);
  if (!cible) throw new Error('URL de boutique invalide');
  const [ck, cs] = await Promise.all([
    rpc<string>('bgc_vault_get', { p_connection_id: conn.id, p_kind: 'consumer_key' }),
    rpc<string>('bgc_vault_get', { p_connection_id: conn.id, p_kind: 'consumer_secret' }),
  ]);
  const key = typeof ck === 'string' ? ck : '';
  const secret = typeof cs === 'string' ? cs : '';
  if (!secret) throw new Error('Identifiants boutique absents du coffre');
  const auth = btoa(`${key}:${secret}`);
  const res = await fetchTimeout(`${cible.base}/wp-json/wc/v3/orders?per_page=50&orderby=date&order=desc`, {
    headers: { Authorization: `Basic ${auth}`, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`WooCommerce a refusé la liste des commandes (HTTP ${res.status})`);
  const orders = (await res.json().catch(() => [])) as WcOrder[];
  let records = 0;
  for (const o of orders.slice(0, 50)) {
    const client = [o.billing?.first_name, o.billing?.last_name].filter(Boolean).join(' ').trim();
    const data: Record<string, unknown> = {
      number: `WC-${o.number ?? o.id}`,
      contactId: '',
      quoteId: '',
      status: WC_STATUS[o.status ?? ''] ?? 'brouillon',
      orderedAt: (o.date_created ?? '').slice(0, 10),
      expectedAt: '',
      notes: client ? `Client boutique : ${client}${o.billing?.email ? ` (${o.billing.email})` : ''}` : 'Commande synchronisée depuis WooCommerce',
      currency: (o.currency ?? '').toUpperCase() || 'XOF',
      lines: (o.line_items ?? []).slice(0, 60).map((li, i) => ({
        id: `wc-${o.id}-${li.id ?? i}`,
        productId: li.product_id ? String(li.product_id) : '',
        description: str(li.name ?? 'Article', 200),
        quantity: Math.max(0, Number(li.quantity ?? 0) || 0),
        unitPrice: Math.max(0, Number(li.price ?? 0) || 0),
        discountPct: 0, taxPct: 0,
      })),
      invoiceId: '',
    };
    try {
      const id = await rpc<string>('bg_create_scoped_module_record', {
        p_user_id: userId, p_workspace_id: workspaceId,
        p_category: 'bg_module_sales_orders', p_data: data,
        p_dedupe_key: `woocommerce:${o.id}`,
      });
      if (id) records++;
    } catch { /* doublon dédupliqué ou erreur unitaire : la synchro continue */ }
  }
  return { records, message: `${records} commande(s) synchronisée(s) depuis WooCommerce.` };
}

// ---------------------------------------------------------------------
// Webhooks PSP signés (Paystack / Flutterwave)
// ---------------------------------------------------------------------

async function hmacHex(algo: string, secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: algo }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function traiterWebhook(req: Request, raw: string, provider: string, connectionId: string): Promise<Response> {
  const conn = await lireConnection(connectionId);
  if (!conn || conn.provider !== provider || conn.status === 'disconnected') {
    return erreur(404, 'connection_not_found', 'Connexion inconnue pour ce webhook.');
  }
  let signatureValide = false;
  let eventKey = '';
  try {
    const payload = JSON.parse(raw) as Record<string, unknown>;
    const data = (payload.data ?? {}) as Record<string, unknown>;
    if (provider === 'paystack') {
      const secret = await rpc<string>('bgc_vault_get', { p_connection_id: conn.id, p_kind: 'secret_key' });
      const attendue = await hmacHex('SHA-512', typeof secret === 'string' ? secret : '', raw);
      const recue = req.headers.get('x-paystack-signature') ?? '';
      signatureValide = recue.length === attendue.length && recue.toLowerCase() === attendue;
      eventKey = `paystack:${str(data.id ?? data.reference ?? payload.event ?? '')}`;
    } else if (provider === 'flutterwave') {
      const hash = await rpc<string>('bgc_vault_get', { p_connection_id: conn.id, p_kind: 'webhook_hash' });
      const recu = req.headers.get('verif-hash') ?? '';
      signatureValide = typeof hash === 'string' && hash.length > 0 && recu === hash;
      eventKey = `flutterwave:${str(data.id ?? data.tx_ref ?? payload.event ?? '')}`;
    }
  } catch { signatureValide = false; }
  if (!signatureValide) return erreur(401, 'invalid_signature', 'Signature de webhook invalide.');
  if (!eventKey || eventKey.endsWith(':')) return json(200, { ok: true, ignored: 'no_event_key' });
  const payloadHash = await hmacHex('SHA-256', 'sorahnex-connect-dedupe', raw).catch(() => '');
  const nouveau = await rpc<boolean>('bgc_webhook_seen', {
    p_workspace_id: conn.workspace_id, p_provider: provider,
    p_event_key: eventKey.slice(0, 200), p_payload_hash: payloadHash.slice(0, 100),
  }).catch(() => false);
  await journaliser(conn.user_id, conn.workspace_id, conn.id, provider, 'webhook', true,
    nouveau ? `Événement ${eventKey} reçu et vérifié.` : `Doublon ignoré : ${eventKey}.`);
  return json(200, { ok: true, duplicate: !nouveau });
}

// ---------------------------------------------------------------------
// Webhook Zernio v2 (Standard Webhooks, routage par externalId)
// ---------------------------------------------------------------------

const STATUTS_POST_CONNUS = new Set(['draft', 'scheduled', 'publishing', 'published', 'partial', 'failed', 'pending_approval', 'cancelled']);

async function traiterWebhookZernio(req: Request, raw: string): Promise<Response> {
  const secret = env('ZERNIO_WEBHOOK_SECRET');
  if (!secret) return erreur(503, 'webhook_not_configured', 'Secret webhook Zernio non configuré côté serveur (ZERNIO_WEBHOOK_SECRET).');
  const webhookId = req.headers.get('webhook-id') ?? '';
  const timestamp = req.headers.get('webhook-timestamp') ?? '';
  const signature = req.headers.get('webhook-signature') ?? '';
  const valide = await verifierSignatureZernio({
    secret, webhookId, webhookTimestamp: timestamp, signatureHeader: signature,
    rawBody: raw, nowSeconds: Math.floor(Date.now() / 1000),
  }).catch(() => false);
  if (!valide) return erreur(401, 'invalid_signature', 'Signature de webhook Zernio invalide.');

  let event: Record<string, unknown>;
  try { event = JSON.parse(raw) as Record<string, unknown>; }
  catch { return erreur(400, 'invalid_json', 'Corps JSON illisible.'); }
  const type = str(event.type ?? event.event ?? '', 80);
  const eventId = str(event.id ?? webhookId, 100);
  const data = (event.data ?? {}) as Record<string, unknown>;
  const obj = (data.object ?? {}) as Record<string, unknown>;

  if (type === 'webhook.test') return json(200, { ok: true, test: true });

  // Résolution du workspace : externalId (= workspace_id) d'abord.
  let workspaceId = str((data.profile as Record<string, unknown> | undefined)?.externalId ?? '', 80);
  let conn: ConnectionRow | null = null;
  if (workspaceId) conn = await connexionWorkspace(workspaceId, 'zernio');
  if (!conn) {
    const platforms = (obj.platforms ?? []) as Array<Record<string, unknown>>;
    const accountId = str(platforms[0]?.accountId ?? '', 80);
    if (accountId) {
      const rows = await restSelect<{ workspace_id: string }>(
        'bgc_social_accounts', `zernio_account_id=eq.${encodeURIComponent(accountId)}&select=workspace_id&limit=1`,
      );
      workspaceId = str(rows[0]?.workspace_id ?? '', 80);
      if (workspaceId) conn = await connexionWorkspace(workspaceId, 'zernio');
    }
  }
  if (!workspaceId || !conn) return json(200, { ok: true, ignored: 'workspace_non_resolu' });

  const payloadHash = await hmacHex('SHA-256', 'sorahnex-connect-dedupe', raw).catch(() => '');
  const nouveau = await rpc<boolean>('bgc_webhook_seen', {
    p_workspace_id: workspaceId, p_provider: 'zernio',
    p_event_key: cleEvenementZernio(eventId), p_payload_hash: payloadHash.slice(0, 100),
  }).catch(() => false);
  if (!nouveau) return json(200, { ok: true, duplicate: true });

  const userId = conn.user_id;
  if (type.startsWith('post.')) {
    const postId = str(obj.id, 80);
    const platforms = (obj.platforms ?? []) as Array<Record<string, unknown>>;
    const urls = platforms.map((p) => str(p.platformPostUrl ?? p.url, 500)).filter(Boolean);
    const errPlat = platforms.find((p) => p.error || p.errorMessage);
    const erreurTexte = str(obj.error ?? errPlat?.error ?? errPlat?.errorMessage ?? '', 500) || null;
    let status = str(obj.status, 40);
    if (!STATUTS_POST_CONNUS.has(status)) {
      status = type === 'post.published' || type === 'post.platform.published' ? 'published'
        : type === 'post.partial' ? 'partial'
        : type === 'post.failed' || type === 'post.platform.failed' ? 'failed' : 'publishing';
    }
    if (postId) {
      await rpc('bgc_social_post_set_status', {
        p_zernio_post_id: postId, p_status: status, p_error: erreurTexte, p_published_urls: urls,
      }).catch(() => null);
      const rows = await restSelect<PostLocalRow>(
        'bgc_social_posts',
        `zernio_post_id=eq.${encodeURIComponent(postId)}&workspace_id=eq.${encodeURIComponent(workspaceId)}&select=id,zernio_post_id,external_id,source,content,media,destinations,scheduled_for,status,error,module_record_id,payload&limit=1`,
      );
      const local = rows[0];
      if (local) {
        const dests = (Array.isArray(local.destinations) ? local.destinations : []) as Array<{ platform: string }>;
        await miroirPostModule(userId, workspaceId, local.id, donneesMiroirPost({
          zernioPostId: postId, externalId: local.external_id, source: local.source,
          content: local.content, destinations: dests, status,
          scheduledFor: local.scheduled_for, error: erreurTexte, publishedUrls: urls,
        }));
      }
    }
  } else if (type.startsWith('account.') || type.startsWith('connection.')) {
    const profileId = str(conn.metadata.profileId ?? '', 80);
    if (profileId) await zernioResyncComptes(userId, workspaceId, conn.id, profileId).catch(() => []);
  }
  await journaliser(userId, workspaceId, conn.id, 'zernio', 'webhook', true, `Événement Zernio ${type} traité.`);
  return json(200, { ok: true });
}

// ---------------------------------------------------------------------
// Actions Zernio navigateur (JWT + confirmation explicite côté serveur)
// ---------------------------------------------------------------------

async function actionZernio(act: string, claims: { sub: string }, body: Record<string, unknown>, req: Request): Promise<Response> {
  const workspaceId = str(body.workspaceId ?? '', 64);
  const requireWorkspace = (): string => {
    if (!workspaceId) throw new ErreurCodee('missing_workspace', 400, 'Espace de travail manquant.');
    return workspaceId;
  };

  if (act === 'zernio.status') {
    if (!env('ZERNIO_API_KEY')) return json(200, { ok: true, configured: false });
    const r = await zernioFetch('/profiles?limit=1');
    if (r.status < 200 || r.status >= 300) {
      return json(200, { ok: true, configured: true, reachable: false, message: messageErreurZernio(r.status, r.body) });
    }
    return json(200, { ok: true, configured: true, reachable: true });
  }

  const ws = requireWorkspace();

  if (act === 'zernio.profile.ensure') {
    const { profileId } = await zernioProfilAssure(claims.sub, ws, str(body.label ?? '', 120));
    const comptes = await zernioResyncComptes(claims.sub, ws, (await connexionWorkspace(ws, 'zernio'))?.id ?? '', profileId).catch(() => []);
    await journaliser(claims.sub, ws, null, 'zernio', 'connect', true, 'Profil Zernio de l’entreprise activé.');
    return json(200, { ok: true, profileId, accounts: comptes });
  }

  if (act === 'zernio.accounts.list') {
    const { profileId, connectionId } = await zernioProfilAssure(claims.sub, ws, '');
    const comptes = await zernioResyncComptes(claims.sub, ws, connectionId, profileId);
    return json(200, { ok: true, profileId, accounts: comptes });
  }

  if (act === 'zernio.connect.start') {
    const platform = str(body.platform ?? '', 30) as ZernioPlatformSlug;
    if (!isZernioPlatformSlug(platform)) return erreur(422, 'invalid_platform', 'Plateforme inconnue.');
    if (!isZernioPlatformConnectable(platform)) {
      // Reddit (blocage tiers) et Snapchat (bêta fermée, vérifié 29/12/2026) :
      // jamais présentés comme connectables, refusés ici aussi par principe.
      return erreur(422, 'platform_unavailable', platform === 'snapchat'
        ? 'Snapchat est en bêta fermée chez Zernio : connexion pas encore ouverte. Nous l’activerons dès son ouverture.'
        : 'Reddit est temporairement indisponible chez Zernio (Reddit bloque les applications tierces) : connexion impossible pour le moment.');
    }
    const { profileId } = await zernioProfilAssure(claims.sub, ws, '');
    const origin = env('ZERNIO_REDIRECT_URL') || req.headers.get('origin') || '';
    const payload: Record<string, unknown> = { platform, profileId, hostedSelection: true };
    // Retour OAuth : atterrir directement sur l'espace Réseaux sociaux
    // (Phase 4) — le panneau y actualise les comptes à l'ouverture.
    if (origin.startsWith('https://')) payload.redirectUrl = `${origin.replace(/\/+$/, '')}/app/business/connect?tab=social`;
    const r = await zernioFetch('/connections', { method: 'POST', body: payload, idempotencyKey: uuid() });
    exigerOkZernio(r);
    // `authUrl` est le champ documenté ; les équivalents sont lus par
    // défense (flux par identifiants Bluesky/Telegram) plutôt que d'échouer.
    const authUrl = str(r.body?.authUrl ?? r.body?.url ?? r.body?.hostedUrl ?? r.body?.selectionUrl ?? '', 2000);
    if (!authUrl) return erreur(502, 'zernio_error', 'Zernio n’a pas renvoyé de lien de connexion.');
    await journaliser(claims.sub, ws, null, 'zernio', 'connect', true, `Lien de connexion ${platform} généré.`);
    return json(200, { ok: true, authUrl, connectionId: str(r.body?.id ?? '', 80), status: str(r.body?.status ?? '', 60) });
  }

  if (act === 'zernio.accounts.disconnect') {
    const accountId = str(body.accountId ?? '', 80);
    if (!accountId) return erreur(400, 'missing_account', 'Compte manquant.');
    if (!(await compteAppartientWorkspace(ws, accountId))) return erreur(404, 'account_not_found', 'Ce compte n’appartient pas à votre entreprise.');
    const r = await zernioFetch(`/accounts/${encodeURIComponent(accountId)}`, { method: 'DELETE', idempotencyKey: uuid() });
    if (r.status !== 200 && r.status !== 202 && r.status !== 204 && r.status !== 404) exigerOkZernio(r);
    await rpc('bgc_social_account_set_status', {
      p_workspace_id: ws, p_zernio_account_id: accountId, p_status: 'disconnected',
    }).catch(() => null);
    await journaliser(claims.sub, ws, null, 'zernio', 'disconnect', true, 'Compte social déconnecté chez Zernio.');
    return json(200, { ok: true });
  }

  if (act === 'zernio.posts.create') {
    if (body.confirmed !== true) {
      return erreur(403, 'confirmation_required', 'Publication refusée : confirmation explicite de l’utilisateur requise (le serveur ne publie jamais sans elle).');
    }
    const conn = await connexionWorkspace(ws, 'zernio');
    if (!conn) return erreur(404, 'no_profile', 'Profil Zernio introuvable : activez d’abord vos réseaux sociaux.');
    const destinationsRaw = (body.destinations ?? []) as Array<Record<string, unknown>>;
    const destinations = destinationsRaw.map((d) => ({
      platform: str(d.platform, 30), accountId: str(d.accountId, 80),
      // Texte propre à la destination (`customContent` officiel) : adaptation
      // par plateforme sans republier un second post.
      customContent: str(d.customContent ?? '', 10_000) || undefined,
    }));
    for (const d of destinations) {
      if (!(await compteAppartientWorkspace(ws, d.accountId))) {
        return erreur(403, 'account_not_owned', `Le compte ${d.platform} sélectionné n’appartient pas à votre entreprise.`);
      }
    }
    const mediaItems = ((body.mediaItems ?? []) as Array<Record<string, unknown>>)
      .map((m) => ({ type: (str(m.type, 10) === 'video' ? 'video' : 'image') as 'image' | 'video', url: str(m.url, 2000) }))
      .filter((m) => m.url.startsWith('https://'));
    const modeRaw = str(body.mode ?? 'now', 20);
    const mode = modeRaw === 'scheduled' ? 'scheduled' : modeRaw === 'draft' ? 'draft' : 'now';
    const idempotencyKey = str(body.idempotencyKey ?? '', 120) || uuid();
    let corps: Record<string, unknown>;
    try {
      corps = construireCorpsPost({
        content: str(body.content ?? '', 10_000),
        mediaItems: mediaItems.length ? mediaItems : undefined,
        destinations, mode,
        scheduledFor: str(body.scheduledFor ?? '', 60) || undefined,
        timezone: str(body.timezone ?? '', 60) || undefined,
        externalId: idempotencyKey.slice(0, 255),
      });
    } catch (e) {
      return erreur(422, 'invalid_post', e instanceof Error ? e.message : 'Publication invalide.');
    }
    const r = await zernioFetch('/posts', { method: 'POST', body: corps, idempotencyKey });
    let zernioPostId = '';
    let duplicate = false;
    if (r.status === 409) {
      const details = ((r.body?.error as Record<string, unknown> | undefined)?.details ?? {}) as Record<string, unknown>;
      zernioPostId = str(details.existingPostId ?? '', 80);
      duplicate = true;
      if (!zernioPostId) {
        return erreur(409, 'duplicate_content', messageErreurZernio(409, r.body));
      }
    } else {
      exigerOkZernio(r);
      zernioPostId = str(r.body?.id ?? '', 80);
    }
    const statusLocal = duplicate ? 'publishing' : str(r.body?.status ?? '', 40) || (mode === 'draft' ? 'draft' : mode === 'scheduled' ? 'scheduled' : 'publishing');
    const localId = await rpc<string>('bgc_social_post_upsert', {
      p_user_id: claims.sub, p_workspace_id: ws, p_connection_id: conn.id,
      p_external_id: idempotencyKey, p_zernio_post_id: zernioPostId || null,
      p_source: str(body.source ?? 'connect', 20) || 'connect',
      p_content: str(body.content ?? '', 10_000),
      p_media: mediaItems, p_destinations: destinations,
      p_scheduled_for: mode === 'scheduled' ? str(body.scheduledFor ?? '', 60) : null,
      p_status: statusLocal, p_error: null,
      p_payload: { corps },
    });
    await miroirPostModule(claims.sub, ws, localId, donneesMiroirPost({
      zernioPostId, externalId: idempotencyKey, source: str(body.source ?? 'connect', 20) || 'connect',
      content: str(body.content ?? '', 10_000), destinations, status: statusLocal,
      scheduledFor: mode === 'scheduled' ? str(body.scheduledFor ?? '', 60) : null, error: null,
    }));
    await journaliser(claims.sub, ws, conn.id, 'zernio', 'sync', true,
      duplicate ? 'Publication déjà existante chez Zernio (doublon évité).' : `Publication ${statusLocal === 'draft' ? 'enregistrée en brouillon' : statusLocal === 'scheduled' ? 'programmée' : 'envoyée'} vers ${destinations.length} compte(s).`, 1);
    // `warnings` officiels de la réponse (texte proche d'une limite, média
    // au-delà d'un quota…) : le post est créé, l'interface les affiche.
    const warnings = Array.isArray(r.body?.warnings) ? r.body.warnings : [];
    return json(200, { ok: true, postId: zernioPostId, localId, status: statusLocal, duplicate, warnings });
  }

  if (act === 'zernio.posts.validate') {
    // Vérification par destination SANS rien créer (POST /v2/posts/validations,
    // même corps que la création — doc officielle vérifiée le 29/12/2026).
    // Aucune confirmation requise : rien n'est publié ni enregistré.
    const connV = await connexionWorkspace(ws, 'zernio');
    if (!connV) return erreur(404, 'no_profile', 'Profil Zernio introuvable : activez d’abord vos réseaux sociaux.');
    const destinationsRawV = (body.destinations ?? []) as Array<Record<string, unknown>>;
    const destinationsV = destinationsRawV.map((d) => ({
      platform: str(d.platform, 30), accountId: str(d.accountId, 80),
      customContent: str(d.customContent ?? '', 10_000) || undefined,
    }));
    for (const d of destinationsV) {
      if (!(await compteAppartientWorkspace(ws, d.accountId))) {
        return erreur(403, 'account_not_owned', `Le compte ${d.platform} sélectionné n’appartient pas à votre entreprise.`);
      }
    }
    const mediaItemsV = ((body.mediaItems ?? []) as Array<Record<string, unknown>>)
      .map((m) => ({ type: (str(m.type, 10) === 'video' ? 'video' : 'image') as 'image' | 'video', url: str(m.url, 2000) }))
      .filter((m) => m.url.startsWith('https://'));
    const modeRawV = str(body.mode ?? 'now', 20);
    const modeV = modeRawV === 'scheduled' ? 'scheduled' : modeRawV === 'draft' ? 'draft' : 'now';
    let corpsV: Record<string, unknown>;
    try {
      corpsV = construireCorpsPost({
        content: str(body.content ?? '', 10_000),
        mediaItems: mediaItemsV.length ? mediaItemsV : undefined,
        destinations: destinationsV, mode: modeV,
        scheduledFor: str(body.scheduledFor ?? '', 60) || undefined,
        timezone: str(body.timezone ?? '', 60) || undefined,
      });
    } catch (e) {
      return erreur(422, 'invalid_post', e instanceof Error ? e.message : 'Publication invalide.');
    }
    const r = await zernioFetch('/posts/validations', { method: 'POST', body: corpsV });
    exigerOkZernio(r);
    return json(200, {
      ok: true, valid: r.body?.valid === true,
      issues: r.body?.issues ?? [], destinations: r.body?.destinations ?? [],
    });
  }

  if (act === 'zernio.posts.list') {
    const rows = await restSelect<Record<string, unknown>>(
      'bgc_social_posts',
      `workspace_id=eq.${encodeURIComponent(ws)}&order=created_at.desc&limit=50&select=id,zernio_post_id,external_id,source,content,media,destinations,scheduled_for,status,error,created_at,updated_at`,
    );
    return json(200, { ok: true, posts: rows });
  }

  if (act === 'zernio.posts.refresh') {
    const local = await lirePostLocal(ws, str(body.localId ?? '', 80));
    if (!local?.zernio_post_id) return erreur(404, 'post_not_found', 'Publication locale introuvable.');
    const r = await zernioFetch(`/posts/${encodeURIComponent(local.zernio_post_id)}`);
    exigerOkZernio(r);
    const status = str(r.body?.status ?? local.status, 40);
    const platforms = (r.body?.platforms ?? []) as Array<Record<string, unknown>>;
    const urls = platforms.map((p) => str(p.platformPostUrl ?? p.url, 500)).filter(Boolean);
    const errPlat = platforms.find((p) => p.error || p.errorMessage);
    const erreurTexte = str(errPlat?.error ?? errPlat?.errorMessage ?? '', 500) || null;
    await rpc('bgc_social_post_set_status', {
      p_zernio_post_id: local.zernio_post_id, p_status: status, p_error: erreurTexte, p_published_urls: urls,
    });
    const dests = (Array.isArray(local.destinations) ? local.destinations : []) as Array<{ platform: string }>;
    await miroirPostModule(claims.sub, ws, local.id, donneesMiroirPost({
      zernioPostId: local.zernio_post_id, externalId: local.external_id, source: local.source,
      content: local.content, destinations: dests, status,
      scheduledFor: local.scheduled_for, error: erreurTexte, publishedUrls: urls,
    }));
    return json(200, { ok: true, status, publishedUrls: urls });
  }

  if (act === 'zernio.posts.retry') {
    // Endpoint officiel (vérifié 29/12/2026, docs.zernio.com/v2/posts/
    // create-post-retry) : POST /v2/posts/{postId}/retries relance les
    // destinations échouées d'un post failed/partial (202 + job). Sans
    // `platforms`, toutes les destinations échouées sont réessayées.
    // Recréer le post republierait ce qui a déjà réussi : à éviter (doc).
    const local = await lirePostLocal(ws, str(body.localId ?? '', 80));
    if (!local) return erreur(404, 'post_not_found', 'Publication locale introuvable.');
    if (!local.zernio_post_id) {
      return erreur(422, 'post_never_sent', 'Cette publication n’a jamais été envoyée à Zernio : il n’y a rien à relancer. Envoyez-la depuis le compositeur.');
    }
    const plateformesFiltrees = ((body.platforms ?? []) as unknown[])
      .map((p) => str(p, 30))
      .filter((p) => isZernioPlatformSlug(p));
    const corpsRetry: Record<string, unknown> = plateformesFiltrees.length
      ? { platforms: plateformesFiltrees.map((platform) => ({ platform })) }
      : {};
    const r = await zernioFetch(`/posts/${encodeURIComponent(local.zernio_post_id)}/retries`, { method: 'POST', body: corpsRetry });
    if (r.status === 409) {
      return erreur(409, 'retry_refused', 'Relance refusée par Zernio (409) : la publication n’est pas dans un état relançable (déjà publiée ou programmée), ou un contenu identique est déjà actif sur le même compte.');
    }
    exigerOkZernio(r);
    const jobId = str(r.body?.id ?? '', 120);
    const resultPostId = str((r.body?.result as Record<string, unknown> | undefined)?.postId ?? '', 80);
    await rpc('bgc_social_post_set_status', {
      p_zernio_post_id: local.zernio_post_id, p_status: 'publishing', p_error: null, p_published_urls: [],
    }).catch(() => null);
    const destsRetry = (Array.isArray(local.destinations) ? local.destinations : []) as Array<{ platform: string }>;
    await miroirPostModule(claims.sub, ws, local.id, donneesMiroirPost({
      zernioPostId: resultPostId || local.zernio_post_id, externalId: local.external_id, source: local.source,
      content: local.content, destinations: destsRetry, status: 'publishing',
      scheduledFor: null, error: null,
    })).catch(() => null);
    await journaliser(claims.sub, ws, null, 'zernio', 'sync', true, 'Destinations échouées relancées chez Zernio (POST /v2/posts/{id}/retries).', 1);
    return json(200, { ok: true, postId: resultPostId || local.zernio_post_id, jobId });
  }

  if (act === 'zernio.media.prepare') {
    const filename = str(body.filename ?? 'media', 200) || 'media';
    const contentType = str(body.contentType ?? 'application/octet-stream', 80);
    const r = await zernioFetch('/media/uploads', {
      method: 'POST', body: { filename, contentType }, idempotencyKey: uuid(),
    });
    exigerOkZernio(r);
    return json(200, {
      ok: true, uploadId: str(r.body?.id ?? '', 200),
      uploadUrl: str(r.body?.uploadUrl ?? '', 2000), url: str(r.body?.url ?? '', 2000),
    });
  }

  if (act === 'zernio.media.complete') {
    const uploadId = str(body.uploadId ?? '', 200);
    if (!uploadId) return erreur(400, 'missing_upload', 'Upload manquant.');
    const r = await zernioFetch(`/media/uploads/${encodeURIComponent(uploadId)}/complete`, { method: 'POST', body: {} });
    exigerOkZernio(r);
    return json(200, { ok: true, url: str(r.body?.url ?? '', 2000), status: str(r.body?.status ?? '', 40) });
  }

  if (act === 'zernio.analytics.posts') {
    // GET /v2/metrics/posts (doc officielle vérifiée le 29/12/2026) : UNE
    // seule portée — `accountId` OU `profileId` (+ `platform` possible avec
    // profileId uniquement). Fenêtre par défaut Zernio : 90 jours.
    const { profileId } = await zernioProfilAssure(claims.sub, ws, '');
    const limitBrut = Number(body.limit ?? 50);
    const limit = Number.isFinite(limitBrut) ? Math.min(100, Math.max(1, Math.trunc(limitBrut))) : 50;
    const params = new URLSearchParams({ limit: String(limit) });
    const accountId = str(body.accountId ?? '', 80);
    if (accountId) {
      if (!(await compteAppartientWorkspace(ws, accountId))) {
        return erreur(404, 'account_not_found', 'Ce compte n’appartient pas à votre entreprise.');
      }
      params.set('accountId', accountId);
    } else {
      params.set('profileId', profileId);
      const plateformeFiltre = str(body.platform ?? '', 30);
      if (plateformeFiltre && isZernioPlatformSlug(plateformeFiltre)) params.set('platform', plateformeFiltre);
    }
    const dateValide = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);
    const fromDate = str(body.fromDate ?? '', 10);
    const toDate = str(body.toDate ?? '', 10);
    if (dateValide(fromDate)) params.set('fromDate', fromDate);
    if (dateValide(toDate)) params.set('toDate', toDate);
    const r = await zernioFetch(`/metrics/posts?${params.toString()}`);
    exigerOkZernio(r);
    return json(200, { ok: true, data: r.body?.data ?? r.body ?? {} });
  }

  if (act === 'zernio.inbox.conversations') {
    const { profileId } = await zernioProfilAssure(claims.sub, ws, '');
    const limitBrut = Number(body.limit ?? 20);
    const limit = Number.isFinite(limitBrut) ? Math.min(100, Math.max(1, Math.trunc(limitBrut))) : 20;
    const r = await zernioFetch(`/conversations?profileId=${encodeURIComponent(profileId)}&status=active&limit=${limit}`);
    exigerOkZernio(r);
    return json(200, { ok: true, conversations: r.body?.data ?? [] });
  }

  if (act === 'zernio.inbox.reply') {
    if (body.confirmed !== true) {
      return erreur(403, 'confirmation_required', 'Réponse refusée : confirmation explicite de l’utilisateur requise.');
    }
    const conversationId = str(body.conversationId ?? '', 120);
    const message = str(body.message ?? '', 5000);
    if (!conversationId || !message) return erreur(400, 'missing_fields', 'Conversation et message requis.');
    // Garde d'appartenance (Phase 4) : toutes les entreprises partagent
    // l'organisation Zernio de la plateforme — la conversation doit figurer
    // dans la boîte du profil de CE workspace avant tout envoi, sinon 404.
    const { profileId: profilReply } = await zernioProfilAssure(claims.sub, ws, '');
    const listeReply = await zernioFetch(`/conversations?profileId=${encodeURIComponent(profilReply)}&status=active&limit=100`);
    exigerOkZernio(listeReply);
    const convsReply = (listeReply.body?.data ?? []) as Array<Record<string, unknown>>;
    if (!convsReply.some((c) => str(c.id ?? '', 200) === conversationId)) {
      return erreur(404, 'conversation_not_found', 'Conversation introuvable dans votre boîte de réception.');
    }
    const r = await zernioFetch('/messages', {
      method: 'POST', body: { conversationId, message }, idempotencyKey: uuid(),
    });
    exigerOkZernio(r);
    await journaliser(claims.sub, ws, null, 'zernio', 'sync', true, 'Réponse envoyée dans la boîte de réception.');
    return json(200, { ok: true });
  }

  // --- Commentaires (Phase 4, doc officielle vérifiée le 29/12/2026) -----
  // L'id composite v2 est {accountId}:{platformPostId}:{platformCommentId}
  // (chaque partie URL-encodée) : le premier segment désigne le compte
  // lecteur. L'appartenance au workspace se vérifie dessus AVANT tout envoi
  // (un commentaire publicitaire TikTok {adId}:tiktok:… ne correspond à
  // aucun compte du workspace et est donc refusé ici, proprement).
  const compteDuCommentaire = (commentId: string): string => {
    const premier = commentId.split(':')[0] ?? '';
    try { return decodeURIComponent(premier); } catch { return premier; }
  };

  if (act === 'zernio.comments.list') {
    const accountId = str(body.accountId ?? '', 80);
    if (!accountId) return erreur(400, 'missing_account', 'Compte manquant.');
    if (!(await compteAppartientWorkspace(ws, accountId))) {
      return erreur(404, 'account_not_found', 'Ce compte n’appartient pas à votre entreprise.');
    }
    const postId = str(body.postId ?? '', 200);
    const params = new URLSearchParams({ accountId, limit: '50' });
    if (postId) params.set('postId', postId);
    const r = await zernioFetch(`/comments?${params.toString()}`);
    exigerOkZernio(r);
    return json(200, { ok: true, comments: r.body?.data ?? [] });
  }

  if (act === 'zernio.comments.reply' || act === 'zernio.comments.privateReply') {
    // Réponse publique dans le fil, ou réponse privée à l'auteur (Facebook /
    // Instagram uniquement côté Meta : une seule fois, sous 7 jours, et un
    // refus 400 consomme la réponse privée — jamais de retry aveugle).
    if (body.confirmed !== true) {
      return erreur(403, 'confirmation_required', 'Réponse refusée : confirmation explicite de l’utilisateur requise.');
    }
    const commentId = str(body.commentId ?? '', 800);
    const text = str(body.text ?? body.message ?? '', 5000);
    if (!commentId || !text) return erreur(400, 'missing_fields', 'Commentaire et texte de réponse requis.');
    if (!(await compteAppartientWorkspace(ws, compteDuCommentaire(commentId)))) {
      return erreur(404, 'comment_not_found', 'Commentaire introuvable parmi vos comptes connectés.');
    }
    const chemin = act === 'zernio.comments.privateReply' ? 'private-replies' : 'replies';
    const r = await zernioFetch(`/comments/${encodeURIComponent(commentId)}/${chemin}`, {
      method: 'POST', body: { text }, idempotencyKey: uuid(),
    });
    exigerOkZernio(r);
    await journaliser(claims.sub, ws, null, 'zernio', 'sync', true,
      act === 'zernio.comments.privateReply'
        ? 'Réponse privée envoyée à l’auteur d’un commentaire.'
        : 'Réponse publiée dans un fil de commentaires.');
    return json(200, { ok: true, replyId: str(r.body?.id ?? '', 400) });
  }

  return erreur(400, 'unknown_action', `Action Zernio « ${act} » inconnue.`);
}

// ---------------------------------------------------------------------
// Routeur
// ---------------------------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const url = new URL(req.url);
  const action = str(url.searchParams.get('action') ?? '');
  const rawBody = await req.text().catch(() => '');
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(rawBody || '{}') as Record<string, unknown>; } catch { body = {}; }
  const act = action || str(body.action ?? '');
  const provider = str(url.searchParams.get('provider') ?? body.provider ?? '', 40);
  const fieldsRaw = (body.fields ?? {}) as Record<string, unknown>;
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(fieldsRaw)) fields[k] = str(v, 4000);
  const workspaceId = str(body.workspaceId ?? '', 64);
  const connectionId = str(url.searchParams.get('connection') ?? body.connectionId ?? '', 64);

  try {
    // --- Webhook Zernio entrant (aucun JWT : signature Standard Webhooks) ---
    if (act === 'zernio.webhook' || (provider === 'zernio' && url.pathname.includes('webhook'))) {
      return await traiterWebhookZernio(req, rawBody);
    }
    // --- Webhook PSP entrant (aucun JWT : signature HMAC) ---
    if (act === 'webhook.receive' || (url.pathname.endsWith('/webhook') && provider)) {
      if (!connectionId) return erreur(400, 'missing_connection', 'Paramètre connection manquant dans l\'URL du webhook.');
      return await traiterWebhook(req, rawBody, provider, connectionId);
    }

    const authHeader = req.headers.get('Authorization') ?? '';
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const isServiceRole = bearer.length > 0 && SERVICE_KEY.length > 0 && bearer === SERVICE_KEY;

    if (act === 'sync.all') {
      if (!isServiceRole) return erreur(401, 'unauthorized', 'Clé de service requise.');
      return json(200, { ok: true, note: 'sync.all : balayage des connexions actives à brancher au déploiement (pg_cron).' });
    }

    const claims = bearer ? await verifierJwt(bearer) : null;
    if (!claims) return erreur(401, 'unauthorized', 'Session invalide ou expirée. Reconnectez-vous puis réessayez.');

    if (act === 'connector.test') {
      const r = await sonde(provider, fields);
      return json(200, { ok: r.ok, message: r.message, ...(r.ok ? { externalLabel: r.externalLabel } : { error: { code: 'probe_failed', message: r.message } }) });
    }

    if (act.startsWith('zernio.')) {
      return await actionZernio(act, claims, body, req);
    }

    if (!workspaceId) return erreur(400, 'missing_workspace', 'Espace de travail manquant.');

    if (act === 'connector.save') {
      if (provider === 'zernio') {
        // Clé plateforme : aucun secret marchand. On assure le profil Zernio
        // du workspace (externalId = workspace_id) et on enregistre la
        // connexion serveur ; l'interface miroir les métadonnées non sensibles.
        cleZernio();
        const { profileId } = await zernioProfilAssure(claims.sub, workspaceId, str(body.label ?? '', 120));
        await journaliser(claims.sub, workspaceId, null, 'zernio', 'connect', true, 'Profil Zernio de l’entreprise activé.');
        return json(200, { ok: true, externalLabel: 'Profil Zernio actif', profileId });
      }
      const r = await sonde(provider, fields);
      if (!r.ok) return erreur(422, 'probe_failed', r.message);
      const id = await rpc<string>('bgc_connection_upsert', {
        p_user_id: claims.sub, p_workspace_id: workspaceId, p_provider: provider,
        p_label: str(body.label ?? provider, 120), p_status: 'connected',
        p_external_label: r.externalLabel ?? null,
        p_metadata: { url: str(fields.url ?? '', 300) },
      });
      for (const kind of CHAMPS_SECRETS[provider] ?? []) {
        if (fields[kind]) await rpc('bgc_vault_set', { p_connection_id: id, p_kind: kind, p_secret: fields[kind] });
      }
      if (provider === 'woocommerce' && fields.consumer_key) {
        await rpc('bgc_vault_set', { p_connection_id: id, p_kind: 'consumer_key', p_secret: fields.consumer_key });
      }
      await journaliser(claims.sub, workspaceId, id, provider, 'connect', true, r.message);
      return json(200, { ok: true, connectionId: id, externalLabel: r.externalLabel });
    }

    if (act === 'connector.disconnect') {
      // Identifiant explicite, ou résolution par (workspace, provider) : le
      // miroir local de l'interface ne conserve pas l'id serveur, la
      // révocation doit rester possible depuis « Mes connexions ».
      let conn = connectionId ? await lireConnection(connectionId) : null;
      if (!conn && !connectionId && provider) conn = await connexionWorkspace(workspaceId, provider);
      if (!conn || conn.workspace_id !== workspaceId) return erreur(404, 'connection_not_found', 'Connexion introuvable dans cet espace.');
      if (conn.provider === 'zernio') {
        // Déconnexion des comptes chez Zernio d'abord (best-effort, journalisé),
        // puis révocation locale. Les secrets plateforme ne sont pas touchés.
        const profileId = str(conn.metadata.profileId ?? '', 80);
        if (profileId && env('ZERNIO_API_KEY')) {
          const comptes = await restSelect<{ zernio_account_id: string }>(
            'bgc_social_accounts',
            `workspace_id=eq.${encodeURIComponent(workspaceId)}&select=zernio_account_id`,
          );
          for (const c of comptes) {
            await zernioFetch(`/accounts/${encodeURIComponent(c.zernio_account_id)}`, { method: 'DELETE', idempotencyKey: uuid() }).catch(() => null);
          }
        }
      } else {
        await rpc('bgc_vault_purge', { p_connection_id: conn.id });
      }
      await rpc('bgc_connection_set_status', {
        p_user_id: claims.sub, p_workspace_id: workspaceId,
        p_connection_id: conn.id, p_status: 'disconnected', p_error: null,
      });
      await journaliser(claims.sub, workspaceId, conn.id, conn.provider, 'disconnect', true,
        conn.provider === 'zernio' ? 'Comptes sociaux déconnectés chez Zernio et connexion révoquée côté SORAHNEX.' : 'Connexion révoquée et secrets purgés du coffre.');
      return json(200, { ok: true });
    }

    if (act === 'connector.sync') {
      const conn = await lireConnection(connectionId);
      if (!conn || conn.workspace_id !== workspaceId) return erreur(404, 'connection_not_found', 'Connexion introuvable dans cet espace.');
      if (conn.provider !== 'woocommerce') {
        return erreur(422, 'sync_not_ready', 'La synchronisation automatique de ce fournisseur arrive avec son adaptateur (Phase 1). La connexion et le test sont, eux, fonctionnels.');
      }
      const r = await syncWooCommerce(claims.sub, workspaceId, conn);
      await journaliser(claims.sub, workspaceId, conn.id, conn.provider, 'sync', true, r.message, r.records);
      return json(200, { ok: true, records: r.records, message: r.message });
    }

    return erreur(400, 'unknown_action', `Action « ${act} » inconnue.`);
  } catch (e) {
    if (e instanceof ErreurCodee) return erreur(e.status, e.code, e.message);
    const msg = e instanceof Error ? e.message : 'Erreur interne';
    return erreur(500, 'internal', `Le service a échoué : ${msg.slice(0, 300)}`);
  }
});
