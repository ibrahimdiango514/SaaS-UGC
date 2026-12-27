/**
 * Client de la boutique SORAHNEX — public et owner.
 *
 * Deux surfaces, deux chemins :
 *   - PUR PUBLIC (pas de session, pas de token) : `storefrontPublic` lit la
 *     vitrine au slug et crée une commande. Il n'a jamais accès aux données
 *     owner ni à aucune donnée de workspace.
 *   - OWNER (session requise) : `storefrontOwner` passe par le même relais
 *     same-origin que Grow, avec le Bearer de session — le serveur re-vérifie
 *     JWT + membership workspace (bg_assert_workspace_access).
 *
 * ## Transports
 * Le navigateur appelle toujours un chemin same-origin (`/api/storefront`). En
 * développement, le serveur Vite le proxifie vers la fonction Supabase locale
 * (voir vite.config.ts). Ne jamais appeler `*.supabase.co` depuis le navigateur
 * sur le site hébergé, et jamais exposer de clé serveur.
 */
import { supabase, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../../lib/supabase';

const RELAY_PATH = '/api/storefront';
const DIRECT_URL = (import.meta.env.VITE_SUPABASE_URL?.trim() || '').replace(/\/+$/, '');

export class StorefrontApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status?: number,
    /** Détails structurés renvoyés par le serveur (hors code/message). */
    readonly details: Readonly<Record<string, unknown>> | null = null,
  ) {
    super(message);
    this.name = 'StorefrontApiError';
  }
}

function isNetlifyHost(): boolean {
  return typeof window !== 'undefined'
    && window.location.hostname.toLowerCase().endsWith('.netlify.app');
}

function parseResponse<T>(payload: unknown, status: number): T {
  if (!payload || typeof payload !== 'object') {
    throw new StorefrontApiError('Réponse de la boutique invalide.', 'INVALID_RESPONSE', status);
  }
  const response = payload as Record<string, unknown>;
  if (status < 200 || status >= 300 || response.error) {
    const detail = response.error && typeof response.error === 'object'
      ? response.error as Record<string, unknown>
      : {};
    throw new StorefrontApiError(
      typeof detail.message === 'string' ? detail.message : 'La boutique a rencontré une erreur.',
      typeof detail.code === 'string' ? detail.code : 'STOREFRONT_REQUEST_FAILED',
      status,
      Object.fromEntries(Object.entries(detail).filter(([key]) => key !== 'code' && key !== 'message')),
    );
  }
  if (!('data' in response)) {
    throw new StorefrontApiError('Réponse de la boutique invalide.', 'INVALID_RESPONSE', status);
  }
  return response.data as T;
}

async function post(action: string, values: Record<string, unknown>, accessToken?: string): Promise<unknown> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_PUBLISHABLE_KEY,
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  // Direct seulement sur un autre hébergement que Netlify et hors dev Vite :
  // le navigateur appelle alors la fonction Supabase directement (clé publiable
  // + Bearer si session). Hormis ce cas, le relais same-origin sert tout.
  const useDirect = !isNetlifyHost() && !import.meta.env.DEV && DIRECT_URL.length > 0;
  const url = useDirect ? `${DIRECT_URL}/functions/v1/storefront` : RELAY_PATH;

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, ...values }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new StorefrontApiError(
      'Impossible de joindre la boutique depuis cet appareil. Vérifiez votre connexion puis réessayez.',
      'STOREFRONT_UNREACHABLE',
    );
  }

  const payload = await response.json().catch(() => null);
  return parseResponse<unknown>(payload, response.status);
}

// ---------------------------------------------------------------------------
// Données
// ---------------------------------------------------------------------------

/** Libellé de prix lisible : prix entier XOF, ou « sur demande » (null). */
export interface StorefrontColors {
  primary?: string;
  accent?: string;
}

export interface StorefrontPresentation {
  currency?: string;
}

export interface StorefrontProductView {
  id: string;
  name: string;
  description: string;
  price: number | null;
  category: string;
  images: string[];
  status?: string;
  availability: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StorefrontStorefrontView {
  id: string;
  slug: string;
  name: string;
  headline: string;
  description: string;
  logoPath: string | null;
  bannerPath: string | null;
  contactEmail: string;
  contactPhone: string;
  colors: StorefrontColors | null;
  presentation: StorefrontPresentation | null;
  published: boolean;
  publishedAt: string | null;
  createdAt?: string;
  updatedAt?: string;
}

/** Vue publique : mêmes champs que le serveur renvoie (sans identité owner). */
export interface StorefrontPublicView {
  store: {
    name: string;
    headline: string;
    description: string;
    logoPath: string | null;
    bannerPath: string | null;
    contactEmail: string;
    contactPhone: string;
    colors: StorefrontColors | null;
    presentation: StorefrontPresentation | null;
    publishedAt: string;
    categories: string[];
    productCount: number;
  };
  products: StorefrontProductView[];
}

export interface StorefrontPublicOrderResult {
  number: string;
  total: number;
  currency: string;
  status: string;
  createdAt: string;
  /** true si le serveur a renvoyé une commande déjà créée pour la même clé. */
  idempotent?: boolean;
}

export interface StorefrontOrderLinePayload {
  productId: string;
  quantity: number;
}

/** Vue owner complète renvoyée par `storefront.get` et `storefront.identity.save`. */
export interface StorefrontOwnerView {
  storefront: StorefrontStorefrontView | null;
  products: StorefrontProductView[];
  orderCount: number;
  newOrders?: number;
}

export interface StorefrontIdentityResult {
  storefront: StorefrontStorefrontView;
}

export interface StorefrontPublishResult {
  published: boolean;
  publishedAt: string | null;
}

export interface StorefrontOrderLineOwner {
  productId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  subtotal: number;
}

export interface StorefrontOrderOwner {
  id: string;
  number: string;
  status: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  customerAddress: string;
  customerNote: string;
  items?: StorefrontOrderLineOwner[];
  total: number;
  currency: string;
  lineCount: number;
  createdVia: string;
  createdAt: string;
  updatedAt: string;
}

export interface StorefrontOrdersListView {
  orders: StorefrontOrderOwner[];
}

export interface StorefrontOrderHistoryEntry {
  id: string;
  status: string;
  note: string | null;
  createdAt: string;
}

export interface StorefrontOrderGetView {
  order: StorefrontOrderOwner;
  history: StorefrontOrderHistoryEntry[];
}

/** Convertit un chemin d'image storage en URL publique du bucket `storefront-assets`. */
export function storefrontImageUrl(path: string): string {
  return `${SUPABASE_URL}/storage/v1/object/public/storefront-assets/${path}`;
}

/** Produits sélectionnables pour la commande : visibles et disponibles, prix connu. */
export function orderableProducts(products: StorefrontProductView[]): StorefrontProductView[] {
  return (products ?? []).filter(
    (p) => p.status !== 'hidden' && p.availability === 'available' && typeof p.price === 'number' && p.price > 0,
  );
}

// ---------------------------------------------------------------------------
// Public — sans session
// ---------------------------------------------------------------------------

export const storefrontPublic = {
  get: (slug: string) => post('storefront.public.get', { slug }) as Promise<StorefrontPublicView>,
  createOrder: (
    slug: string,
    customer: { name: string; email?: string; phone?: string; address?: string; note?: string },
    lines: StorefrontOrderLinePayload[],
    idempotencyKey?: string,
  ) => post('storefront.public.orders.create', { slug, customer, lines, ...(idempotencyKey ? { idempotencyKey } : {}) }) as Promise<StorefrontPublicOrderResult>,
};

// ---------------------------------------------------------------------------
// Owner — session requise
// ---------------------------------------------------------------------------

async function requireSession(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw new StorefrontApiError(error.message, 'SESSION_ERROR');
  if (!data.session) throw new StorefrontApiError('Connectez-vous pour gérer la boutique.', 'UNAUTHENTICATED', 401);
  return data.session.access_token;
}

export const storefrontOwner = {
  get: (workspaceId: string) =>
    requireSession().then((token) =>
      post('storefront.get', { workspaceId }, token) as Promise<StorefrontOwnerView>),

  saveIdentity: (workspaceId: string, data: Record<string, unknown>) =>
    requireSession().then((token) =>
      post('storefront.identity.save', { workspaceId, data }, token) as Promise<StorefrontIdentityResult>),

  setPublished: (workspaceId: string, published: boolean) =>
    requireSession().then((token) =>
      post('storefront.publish', { workspaceId, published }, token) as Promise<StorefrontPublishResult>),

  saveProduct: (workspaceId: string, data: Record<string, unknown>, productId?: string | null) =>
    requireSession().then((token) =>
      post('storefront.products.save', { workspaceId, data, ...(productId ? { productId } : {}) }, token) as Promise<{ product: StorefrontProductView }>),

  deleteProduct: (workspaceId: string, productId: string) =>
    requireSession().then((token) =>
      post('storefront.products.delete', { workspaceId, productId }, token) as Promise<{ deleted: boolean }>),

  listOrders: (workspaceId: string, limit = 100) =>
    requireSession().then((token) =>
      post('storefront.orders.list', { workspaceId, limit: String(limit) }, token) as Promise<StorefrontOrdersListView>),

  getOrder: (workspaceId: string, orderId: string) =>
    requireSession().then((token) =>
      post('storefront.orders.get', { workspaceId, orderId }, token) as Promise<StorefrontOrderGetView>),

  setOrderStatus: (workspaceId: string, orderId: string, status: string, note: string | null = null) =>
    requireSession().then((token) =>
      post('storefront.orders.status', { workspaceId, orderId, status, ...(note ? { note } : {}) }, token) as Promise<{ order: StorefrontOrderOwner }>),
};
