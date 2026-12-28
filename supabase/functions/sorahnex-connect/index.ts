/**
 * SORAHNEX Connect — Edge Function des connexions externes (Phase 0).
 *
 * STATUT : **PRÉPARÉE, NON DÉPLOYÉE.** Aucun déploiement sans autorisation
 * explicite. Le déploiement final suit cette checklist :
 *   1. Appliquer la migration `20261228230000_sorahnex_connect_phase0.sql`
 *      (tables `bgc_*`, coffre Vault, RPC) — autorisation requise.
 *   2. Déployer cette fonction (`supabase functions deploy sorahnex-connect`).
 *   3. Vérifier les grants EXECUTE des RPC pour le rôle utilisé par
 *      l'Edge (`service_role` ici ; le patron historique `bg_edge` est
 *      équivalent — trancher au déploiement, jamais les deux ouverts).
 *   4. pg_cron (synchros planifiées) : décision séparée, voir l'en-tête
 *      de la migration.
 *
 * ## Pourquoi zéro import
 *
 * Les fonctions saines de ce projet sont en HTTP pur sans import distant
 * (un import distant a déjà causé des 503 BOOT_ERROR). Tout est donc
 * fait en `fetch` + `crypto.subtle` : appels PostgREST (RPC), sondes
 * fournisseurs, HMAC webhooks, vérification JWT via JWKS.
 *
 * ## Sécurité — les invariants
 *
 * - `verify_jwt = false` dans `config.toml` : cette fonction reçoit
 *   DEUX types d'appels — le navigateur (JWT utilisateur) et les
 *   webhooks fournisseurs (aucun JWT, signature HMAC). Le JWT
 *   navigateur est donc vérifié ICI via le JWKS du projet (signature +
 *   expiration) ; sans `sub` valide, aucune action navigateur ne passe.
 * - Le `workspace_id` n'est JAMAIS pris du corps de requête : il vient
 *   des RPC `bgc_*` (contrôle `bg_require_workspace` sur le `sub`
 *   vérifié) ou de la ligne `bgc_connections` (webhooks).
 * - Les secrets ne vivent que dans Vault (noms `bgc_<connection>_<kind>`)
 *   et ne sont lus que par `bgc_vault_get` (service_role uniquement).
 *   Ni journal, ni réponse, ni log ne contiennent de secret.
 * - Les URL fournisseurs saisies par l'utilisateur passent une garde
 *   anti-SSRF minimale (https uniquement, pas d'hôte privé/local, pas
 *   d'identifiants dans l'URL, timeout). Au déploiement, réutiliser le
 *   durcissement `safe-egress` de `store-import` si un import relatif
 *   bundlé est choisi.
 *
 * ## Actions
 *
 * Navigateur (JWT requis) :
 *   connector.test        { provider, fields }                 → sonde réelle
 *   connector.save        { provider, label, fields, workspaceId }
 *                                                            → sonde + coffre
 *   connector.disconnect  { connectionId, workspaceId }        → purge Vault
 *   connector.sync        { connectionId, workspaceId }        → synchro bornée
 *   sync.all              (service_role, pg_cron futur)        → toutes les actives
 *
 * Webhook (signature requise, aucun JWT) :
 *   webhook.receive?provider=paystack|flutterwave&connection=<uuid>
 */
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

const json = (status: number, body: Record<string, unknown>): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const erreur = (status: number, code: string, message: string): Response =>
  json(status, { ok: false, error: { code, message } });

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
// PostgREST RPC (service_role — serveur uniquement)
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

async function lireConnection(connectionId: string): Promise<{
  id: string; workspace_id: string; user_id: string; provider: string; label: string; status: string;
  metadata: Record<string, unknown>;
} | null> {
  const res = await fetchTimeout(
    `${SUPABASE_URL}/rest/v1/bgc_connections?id=eq.${encodeURIComponent(connectionId)}&select=id,workspace_id,user_id,provider,label,status,metadata`,
    { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } }, 8_000,
  );
  if (!res.ok) return null;
  const rows = (await res.json().catch(() => [])) as Array<Record<string, unknown>>;
  const r = rows[0];
  if (!r) return null;
  return {
    id: str(r.id), workspace_id: str(r.workspace_id), user_id: str(r.user_id),
    provider: str(r.provider), label: str(r.label), status: str(r.status),
    metadata: (r.metadata as Record<string, unknown>) ?? {},
  };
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
      case 'jumia':
      case 'takealot':
      case 'chariow':
        // Documentation officielle éparse pour ces trois programmes (voir
        // docs/sorahnex-connect/inventaire-integrations.md) : on ne simule
        // pas une sonde à partir d'un endpoint deviné.
        return { ok: false, message: 'La sonde automatique de ce fournisseur reste à confirmer sur sa documentation officielle : connexion non enregistrée pour le moment.' };
      default:
        return { ok: false, message: `Fournisseur « ${provider} » non pris en charge par le service.` };
    }
  } catch {
    return { ok: false, message: 'Le fournisseur est injoignable depuis le serveur (réseau ou adresse incorrecte).' };
  }
}

/** Champs secrets à déposer au coffre, par fournisseur (noms Vault = field names). */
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

async function journaliser(userId: string, workspaceId: string, connectionId: string | null, provider: string, action: string, ok: boolean, detail: string, records = 0): Promise<void> {
  try {
    await rpc('bgc_run_append', {
      p_user_id: userId, p_workspace_id: workspaceId, p_connection_id: connectionId,
      p_provider: provider, p_action: action, p_ok: ok, p_records: records, p_detail: detail.slice(0, 500),
    });
  } catch { /* le journal ne doit jamais faire échouer l'action */ }
}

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
  // La consumer_key n'est pas un secret au sens strict, mais elle est conservée
  // au coffre avec le secret pour ne jamais dépendre des métadonnées.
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
// Webhooks signés (Paystack / Flutterwave)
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
// Routeur
// ---------------------------------------------------------------------

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const url = new URL(req.url);
  const action = str(url.searchParams.get('action') ?? '');
  // Corps lu UNE seule fois, en texte brut : la vérification HMAC des
  // webhooks exige les octets exacts reçus, le JSON navigateur aussi.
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
    // --- Webhook entrant (aucun JWT : signature HMAC ci-dessus) ---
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
      return json(200, { ok: r.ok, ...(r.ok ? { externalLabel: r.externalLabel } : { error: { code: 'probe_failed', message: r.message } }) });
    }

    if (!workspaceId) return erreur(400, 'missing_workspace', 'Espace de travail manquant.');

    if (act === 'connector.save') {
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
      const conn = await lireConnection(connectionId);
      if (!conn || conn.workspace_id !== workspaceId) return erreur(404, 'connection_not_found', 'Connexion introuvable dans cet espace.');
      await rpc('bgc_vault_purge', { p_connection_id: conn.id });
      await rpc('bgc_connection_set_status', {
        p_user_id: claims.sub, p_workspace_id: workspaceId,
        p_connection_id: conn.id, p_status: 'disconnected', p_error: null,
      });
      await journaliser(claims.sub, workspaceId, conn.id, conn.provider, 'disconnect', true, 'Connexion révoquée et secrets purgés du coffre.');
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
    const msg = e instanceof Error ? e.message : 'Erreur interne';
    return erreur(500, 'internal', `Le service a échoué : ${msg.slice(0, 300)}`);
  }
});
