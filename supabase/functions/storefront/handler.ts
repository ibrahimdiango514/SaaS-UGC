/**
 * Edge Function `storefront` — handler pur (sans Deno, sans base).
 *
 * Deux surfaces :
 *   - publics (aucun JWT, public et borné) : `storefront.public.get`,
 *     `storefront.public.orders.create` ;
 *   - propriétaires (JWT + membership workspace, même motif que business-grow) :
 *     `storefront.get`, `storefront.identity.save`, `storefront.publish`,
 *     `storefront.products.save`, `storefront.products.delete`,
 *     `storefront.orders.list`, `storefront.orders.get`, `storefront.orders.status`.
 *
 * Le handler ne fait AUCUNE requête SQL directe : il appelle le `store` injecté
 * (créé par `index.ts`), ce qui le rend testable sans base ni réseau.
 *
 * Les réponses publiques sont IDENTIQUES pour « inexistant » et « non publié » :
 * jamais de fuite sur l'existence d'une boutique ni de son état.
 */

export type StorefrontAction =
  | 'storefront.public.get'
  | 'storefront.public.orders.create'
  | 'storefront.get'
  | 'storefront.identity.save'
  | 'storefront.publish'
  | 'storefront.products.save'
  | 'storefront.products.delete'
  | 'storefront.orders.list'
  | 'storefront.orders.get'
  | 'storefront.orders.status';

/** Actions publiques : pas de JWT, réponses CORS ouvertes (catalogue public). */
const PUBLIC_ACTIONS = new Set<StorefrontAction>([
  'storefront.public.get',
  'storefront.public.orders.create',
]);

/** Actions owner : JWT + membership, même discipline que business-grow. */
const OWNER_ACTIONS = new Set<StorefrontAction>([
  'storefront.get',
  'storefront.identity.save',
  'storefront.publish',
  'storefront.products.save',
  'storefront.products.delete',
  'storefront.orders.list',
  'storefront.orders.get',
  'storefront.orders.status',
]);

export interface StorefrontStore {
  publicGet(slug: string): Promise<Record<string, unknown>>;
  publicCreateOrder(slug: string, customer: Record<string, unknown>, lines: unknown[], idempotencyKey?: string | null): Promise<Record<string, unknown>>;
  ownerGet(userId: string, workspaceId: string): Promise<Record<string, unknown>>;
  ownerIdentitySave(userId: string, workspaceId: string, data: Record<string, unknown>): Promise<Record<string, unknown>>;
  ownerPublish(userId: string, workspaceId: string, published: boolean): Promise<Record<string, unknown>>;
  ownerProductSave(userId: string, workspaceId: string, data: Record<string, unknown>, productId: string | null): Promise<Record<string, unknown>>;
  ownerProductDelete(userId: string, workspaceId: string, productId: string): Promise<boolean>;
  ownerOrdersList(userId: string, workspaceId: string, limit: number): Promise<Record<string, unknown>>;
  ownerOrderGet(userId: string, workspaceId: string, orderId: string): Promise<Record<string, unknown>>;
  ownerOrderStatus(userId: string, workspaceId: string, orderId: string, status: string, note: string | null): Promise<Record<string, unknown>>;
}

export interface StorefrontDependencies {
  store: StorefrontStore;
  getUserId(authorization: string): Promise<string | null>;
  allowedOrigins: string[];
}

const jsonHeaders = { 'Content-Type': 'application/json; charset=utf-8' };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ORDER_STATUSES = ['nouvelle', 'confirmee', 'en_preparation', 'expediee', 'livree', 'annulee'] as const;
const IDEM_KEY_RE = /^[A-Za-z0-9-]{8,64}$/;

function string(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function isPublicAction(action: string): boolean {
  return PUBLIC_ACTIONS.has(action as StorefrontAction);
}

function isValidAction(action: string): boolean {
  return PUBLIC_ACTIONS.has(action as StorefrontAction) || OWNER_ACTIONS.has(action as StorefrontAction);
}

function failure(code: string, message: string, details?: Record<string, unknown>) {
  return { error: { code, message, ...(details ?? {}) } };
}

function response(body: unknown, status: number, origin: string | null, allowedOrigins: string[], isPublic: boolean, options: { forceAllowOrigin?: boolean } = {}): Response {
  const headers = new Headers(jsonHeaders);
  if (origin) {
    if (isPublic) {
      // Catalogue public : autorisé de partout, sans identifiants.
      headers.set('Access-Control-Allow-Origin', '*');
    } else if (isOriginAllowed(origin, allowedOrigins) || options.forceAllowOrigin) {
      headers.set('Access-Control-Allow-Origin', origin);
    }
    headers.set('Vary', 'Origin');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

function isOriginAllowed(origin: string | null, allowedOrigins: string[]): boolean {
  if (!origin) return false;
  if (allowedOrigins.includes(origin)) return true;
  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }
  for (const pattern of allowedOrigins) {
    if (!pattern.includes('*')) continue;
    try {
      const templated = pattern.replaceAll('*', 'xwildcardx');
      const parsedPattern = new URL(templated);
      if (parsedOrigin.protocol !== parsedPattern.protocol || parsedOrigin.port !== parsedPattern.port) continue;
      const escapedHost = parsedPattern.hostname
        .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
        .replaceAll('xwildcardx', '[a-z0-9-]+');
      if (new RegExp(`^${escapedHost}$`, 'i').test(parsedOrigin.hostname)) return true;
    } catch {
      continue;
    }
  }
  return false;
}

function dataResponse(body: unknown, status: number, origin: string | null, allowedOrigins: string[], isPublic: boolean): Response {
  return response({ data: body }, status, origin, allowedOrigins, isPublic);
}

/** Codes métier SQL → (code HTTP, message public). */
const SQL_ERROR_MAP: Record<string, { code: string; message: string; status: number }> = {
  NOT_FOUND: { code: 'NOT_FOUND', message: 'La boutique est introuvable.', status: 404 },
  INVALID_SLUG: { code: 'INVALID_SLUG', message: 'Identifiant de boutique invalide (3 à 60 caractères : lettres, chiffres, tirets).', status: 400 },
  SLUG_TAKEN: { code: 'SLUG_TAKEN', message: 'Cet identifiant de boutique est déjà utilisé.', status: 409 },
  INVALID_NAME: { code: 'INVALID_NAME', message: 'Nom de boutique invalide (2 à 160 caractères).', status: 400 },
  INVALID_COLORS: { code: 'INVALID_COLORS', message: 'Couleurs invalides (format #RRGGBB attendu).', status: 400 },
  INVALID_PRESENTATION: { code: 'INVALID_PRESENTATION', message: 'Présentation invalide.', status: 400 },
  INVALID_DATA: { code: 'INVALID_DATA', message: 'Données invalides.', status: 400 },
  INVALID_PRODUCT_NAME: { code: 'INVALID_PRODUCT_NAME', message: 'Nom du produit invalide (2 à 200 caractères).', status: 400 },
  INVALID_PRODUCT: { code: 'INVALID_PRODUCT', message: 'Produit invalide.', status: 400 },
  INVALID_PRICE: { code: 'INVALID_PRICE', message: 'Prix invalide.', status: 400 },
  INVALID_IMAGES: { code: 'INVALID_IMAGES', message: 'Photos invalides (max 10, chemin valide).', status: 400 },
  INVALID_STATUS: { code: 'INVALID_STATUS', message: 'Statut de produit ou de commande invalide.', status: 400 },
  INVALID_AVAILABILITY: { code: 'INVALID_AVAILABILITY', message: 'Disponibilité invalide.', status: 400 },
  PRODUCT_NOT_AVAILABLE: { code: 'PRODUCT_NOT_AVAILABLE', message: 'Produit introuvable ou masqué.', status: 400 },
  PRODUCT_UNAVAILABLE: { code: 'PRODUCT_UNAVAILABLE', message: 'Produit indisponible (rupture).', status: 400 },
  PRODUCT_NOT_ORDERABLE: { code: 'PRODUCT_NOT_ORDERABLE', message: 'Ce produit ne se commande pas en ligne (prix sur demande).', status: 400 },
  INVALID_QUANTITY: { code: 'INVALID_QUANTITY', message: 'Quantité invalide (1 à 99).', status: 400 },
  INVALID_LINES: { code: 'INVALID_LINES', message: 'Lignes de commande invalides ou trop nombreuses (max 20).', status: 400 },
  INVALID_IDEMPOTENCY_KEY: { code: 'INVALID_IDEMPOTENCY_KEY', message: 'Clé de commande invalide.', status: 400 },
  INVALID_CUSTOMER_NAME: { code: 'INVALID_CUSTOMER_NAME', message: 'Nom du client invalide (2 à 200 caractères).', status: 400 },
  INVALID_CUSTOMER_EMAIL: { code: 'INVALID_CUSTOMER_EMAIL', message: 'Adresse e-mail invalide.', status: 400 },
  INVALID_CUSTOMER: { code: 'INVALID_CUSTOMER', message: 'Informations client invalides.', status: 400 },
  STATUS_FINAL: { code: 'STATUS_FINAL', message: 'Cette commande est clôturée.', status: 400 },
  SAME_STATUS: { code: 'SAME_STATUS', message: 'Ce statut est déjà le statut courant.', status: 400 },
  INVALID_TRANSITION: { code: 'INVALID_TRANSITION', message: 'Transition de statut non autorisée.', status: 400 },
  INVALID_NOTE: { code: 'INVALID_NOTE', message: 'Note invalide (max 500 caractères).', status: 400 },
};

function mapSqlError(cause: unknown): { code: string; message: string; status: number } {
  const raw = String(cause instanceof Error ? cause.message : cause ?? '');
  const upper = raw.toUpperCase();
  if (upper.includes('WORKSPACE ACCESS DENIED')) {
    return { code: 'FORBIDDEN', message: 'Pas d’accès à cette boutique.', status: 403 };
  }
  for (const [code, mapped] of Object.entries(SQL_ERROR_MAP)) {
    if (upper.includes(code)) return mapped;
  }
  return { code: 'STOREFRONT_ERROR', message: 'La boutique a rencontré une erreur.', status: 500 };
}

/** Validation de la forme d'une requête publique d'ordre avant appel SQL. */
function validatePublicOrderBody(body: Record<string, unknown>): string | null {
  const slug = body.slug;
  if (typeof slug !== 'string' || !SLUG_RE.test(slug.trim().toLowerCase())) return 'slug invalide';
  const customer = object(body.customer);
  const name = string(customer.name, 200);
  if (name.length < 2) return 'nom du client invalide';
  const email = string(customer.email, 200);
  if (email && !EMAIL_RE.test(email)) return 'e-mail du client invalide';
  // Clé d'idempotence : optionnelle, mais stricte et bornée si présente.
  const key = body.idempotencyKey;
  if (key !== undefined && key !== null && key !== '') {
    if (typeof key !== 'string' || !IDEM_KEY_RE.test(key)) return 'clé de commande invalide';
  }
  const lines = body.lines;
  if (!Array.isArray(lines) || lines.length < 1 || lines.length > 20) return 'lignes invalides';
  for (const line of lines) {
    const item = object(line);
    const productId = string(item.productId, 64);
    if (!UUID_RE.test(productId)) return 'produit invalide';
    const quantity = item.quantity;
    const qty = typeof quantity === 'number' ? quantity : Number(quantity);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) return 'quantité invalide';
  }
  return null;
}

function publicOrderPayload(body: Record<string, unknown>): { slug: string; customer: Record<string, unknown>; lines: Record<string, unknown>[]; idempotencyKey: string | null } | null {
  const slug = string(body.slug, 60).toLowerCase();
  const customer = object(body.customer);
  const lines = Array.isArray(body.lines) ? body.lines : [];
  const safeLines = lines.map((line) => {
    const item = object(line);
    const qty = typeof item.quantity === 'number' ? item.quantity : Number(item.quantity);
    return { productId: string(item.productId, 64).toLowerCase(), quantity: qty };
  });
  const key = body.idempotencyKey;
  const idempotencyKey = typeof key === 'string' && IDEM_KEY_RE.test(key) ? key : null;
  return {
    slug,
    customer: {
      name: string(customer.name, 200),
      email: string(customer.email, 200).toLowerCase(),
      phone: string(customer.phone, 60),
      address: string(customer.address, 500),
      note: string(customer.note, 2000),
    },
    lines: safeLines,
    idempotencyKey,
  };
}

function publicGetPayload(body: Record<string, unknown>): { slug: string } | null {
  const slug = string(body.slug, 60).toLowerCase();
  if (!SLUG_RE.test(slug)) return null;
  return { slug };
}

function uuid(value: unknown): string | null {
  const candidate = string(value, 64);
  return UUID_RE.test(candidate) ? candidate.toLowerCase() : null;
}

export function createStorefrontHandler(dependencies: StorefrontDependencies) {
  return async (request: Request): Promise<Response> => {
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      // Préflight : toujours lisible, aucune donnée.
      const headers = new Headers(jsonHeaders);
      headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type');
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Access-Control-Max-Age', '86400');
      if (origin) {
        headers.set('Access-Control-Allow-Origin', '*');
        headers.set('Vary', 'Origin');
      }
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') {
      return response(failure('METHOD_NOT_ALLOWED', 'Méthode non autorisée.'), 405, origin, dependencies.allowedOrigins, false);
    }

    let body: Record<string, unknown>;
    try {
      body = object(await request.json());
    } catch {
      return response(failure('INVALID_BODY', 'Corps JSON invalide.'), 400, origin, dependencies.allowedOrigins, false);
    }

    const rawAction = string(body.action, 60);
    if (!isValidAction(rawAction)) {
      return response(failure('UNKNOWN_ACTION', 'Opération de boutique inconnue.'), 400, origin, dependencies.allowedOrigins, false);
    }
    const isPublic = isPublicAction(rawAction);

    // Origine non autorisée : refus AVANT authentification et accès au store.
    if (origin && !isPublic && !isOriginAllowed(origin, dependencies.allowedOrigins)) {
      return response(
        failure('ORIGIN_NOT_ALLOWED', 'Origine non autorisée.'),
        403, origin, dependencies.allowedOrigins, false, { forceAllowOrigin: true },
      );
    }

    // -- Public ---------------------------------------------------------------
    if (rawAction === 'storefront.public.get') {
      const payload = publicGetPayload(body);
      if (!payload) {
        return response(failure('NOT_FOUND', 'La boutique est introuvable.'), 404, origin, dependencies.allowedOrigins, true);
      }
      try {
        const data = await dependencies.store.publicGet(payload.slug);
        return dataResponse(data, 200, origin, dependencies.allowedOrigins, true);
      } catch (cause) {
        const error = mapSqlError(cause);
        return response(failure(error.code, error.message), error.status, origin, dependencies.allowedOrigins, true);
      }
    }

    if (rawAction === 'storefront.public.orders.create') {
      const invalid = validatePublicOrderBody(body);
      if (invalid) {
        return response(failure('INVALID_ORDER_BODY', 'Commande invalide.'), 400, origin, dependencies.allowedOrigins, true);
      }
      const payload = publicOrderPayload(body)!;
      try {
        const data = await dependencies.store.publicCreateOrder(payload.slug, payload.customer, payload.lines, payload.idempotencyKey);
        return dataResponse(data, 201, origin, dependencies.allowedOrigins, true);
      } catch (cause) {
        const error = mapSqlError(cause);
        return response(failure(error.code, error.message), error.status, origin, dependencies.allowedOrigins, true);
      }
    }

    // -- Owner ----------------------------------------------------------------
    const authorization = request.headers.get('Authorization') ?? '';
    if (!authorization.startsWith('Bearer ')) {
      return response(failure('UNAUTHENTICATED', 'Authentification requise.'), 401, origin, dependencies.allowedOrigins, false);
    }

    let userId: string | null;
    try {
      userId = await dependencies.getUserId(authorization);
    } catch {
      return response(failure('AUTH_SERVICE_UNAVAILABLE', 'Le service d’authentification est temporairement indisponible.'), 503, origin, dependencies.allowedOrigins, false);
    }
    if (!userId) {
      return response(failure('UNAUTHENTICATED', 'Session SORAHNEX invalide ou expirée.'), 401, origin, dependencies.allowedOrigins, false);
    }

    const workspaceId = uuid(body.workspaceId);
    if (!workspaceId) {
      return response(failure('INVALID_WORKSPACE', 'Entreprise requise.'), 400, origin, dependencies.allowedOrigins, false);
    }
    const productId = uuid(body.productId);
    const orderId = uuid(body.orderId);
    const limitRaw = string(body.limit, 10);
    const limit = limitRaw && /^\d{1,3}$/.test(limitRaw) ? Math.min(Math.max(Number(limitRaw), 1), 200) : 100;

    try {
      let data: unknown;
      switch (rawAction) {
        case 'storefront.get':
          data = await dependencies.store.ownerGet(userId, workspaceId);
          break;
        case 'storefront.identity.save': {
          const identityData = object(body.data);
          if (!identityData || Object.keys(identityData).length === 0) {
            return response(failure('INVALID_DATA', 'Données d’identité invalides.'), 400, origin, dependencies.allowedOrigins, false);
          }
          data = await dependencies.store.ownerIdentitySave(userId, workspaceId, identityData);
          break;
        }
        case 'storefront.publish': {
          const published = body.published === true;
          data = await dependencies.store.ownerPublish(userId, workspaceId, published);
          break;
        }
        case 'storefront.products.save': {
          const productData = object(body.data);
          if (!productData || Object.keys(productData).length === 0) {
            return response(failure('INVALID_DATA', 'Produit invalide.'), 400, origin, dependencies.allowedOrigins, false);
          }
          data = await dependencies.store.ownerProductSave(userId, workspaceId, productData, productId);
          break;
        }
        case 'storefront.products.delete': {
          if (!productId) return response(failure('INVALID_PRODUCT', 'Produit invalide.'), 400, origin, dependencies.allowedOrigins, false);
          const deleted = await dependencies.store.ownerProductDelete(userId, workspaceId, productId);
          if (!deleted) return response(failure('NOT_FOUND', 'Produit introuvable.'), 404, origin, dependencies.allowedOrigins, false);
          data = { deleted: true };
          break;
        }
        case 'storefront.orders.list':
          data = await dependencies.store.ownerOrdersList(userId, workspaceId, limit);
          break;
        case 'storefront.orders.get': {
          if (!orderId) return response(failure('INVALID_ORDER', 'Commande invalide.'), 400, origin, dependencies.allowedOrigins, false);
          data = await dependencies.store.ownerOrderGet(userId, workspaceId, orderId);
          break;
        }
        case 'storefront.orders.status': {
          const status = string(body.status, 24);
          if (!ORDER_STATUSES.includes(status as (typeof ORDER_STATUSES)[number])) {
            return response(failure('INVALID_STATUS', 'Statut de commande invalide.'), 400, origin, dependencies.allowedOrigins, false);
          }
          if (!orderId) return response(failure('INVALID_ORDER', 'Commande invalide.'), 400, origin, dependencies.allowedOrigins, false);
          const note = string(body.note, 500);
          data = await dependencies.store.ownerOrderStatus(userId, workspaceId, orderId, status, note || null);
          break;
        }
        default:
          return response(failure('UNKNOWN_ACTION', 'Opération de boutique inconnue.'), 400, origin, dependencies.allowedOrigins, false);
      }
      return dataResponse(data, 200, origin, dependencies.allowedOrigins, false);
    } catch (cause) {
      const error = mapSqlError(cause);
      return response(
        failure(error.code, error.message),
        error.status,
        origin,
        dependencies.allowedOrigins,
        false,
      );
    }
  };
}
