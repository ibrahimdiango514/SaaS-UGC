/**
 * Handler de l'Edge Function `storefront` — pur, sans réseau ni base.
 *
 * Le contrat testé ici :
 *  - public : aucune donnée d'owner, aucun JWT, même 404 pour « inexistant »
 *    et « non publié » ;
 *  - owner : Bearer requis, membership vérifié par le serveur, aucune donnée
 *    autre que celle scopée au workspace ;
 *  - validation : forme de la requête AVANT tout appel SQL (id, quantité, slug) ;
 *  - CORS : préflight lisible, origine autorisée pour owner.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  createStorefrontHandler, type StorefrontStore, type StorefrontDependencies,
} from '../supabase/functions/storefront/handler';

const WS = '11111111-1111-4111-8111-111111111111';
const PID = '22222222-2222-4222-8222-222222222222';
const OID = '33333333-3333-4333-8333-333333333333';

function jsonRequest(action: string, values: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
  return new Request('https://edge.test/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://saas-ugc-growth.netlify.app', ...headers },
    body: JSON.stringify({ action, ...values }),
  });
}

function makeDeps(overrides: Partial<StorefrontDependencies> = {}, storeOverrides: Partial<StorefrontStore> = {}) {
  const store: StorefrontStore = {
    publicGet: vi.fn(async (_slug: string) => ({ store: { name: 'Boutique' }, products: [] })),
    publicCreateOrder: vi.fn(async (_slug: string, _customer: Record<string, unknown>, _lines: unknown[], _key?: string | null) => ({ number: 'CMD-2026-000001', total: 1500, currency: 'XOF', status: 'nouvelle', createdAt: '2026-12-25T00:00:00Z' })),
    ownerGet: vi.fn(async (_u: string, _w: string) => ({ storefront: null, products: [], orderCount: 0 })),
    ownerIdentitySave: vi.fn(async (_u: string, _w: string, _d: Record<string, unknown>) => ({ storefront: { id: 'x' } })),
    ownerPublish: vi.fn(async (_u: string, _w: string, _p: boolean) => ({ published: true, publishedAt: '2026-12-25T00:00:00Z' })),
    ownerProductSave: vi.fn(async (_u: string, _w: string, _d: Record<string, unknown>, _p: string | null) => ({ product: { id: PID, name: 'Savon' } })),
    ownerProductDelete: vi.fn(async (_u: string, _w: string, _p: string) => true),
    ownerOrdersList: vi.fn(async (_u: string, _w: string, _l: number) => ({ orders: [] })),
    ownerOrderGet: vi.fn(async (_u: string, _w: string, _o: string) => ({ order: { id: OID }, history: [] })),
    ownerOrderStatus: vi.fn(async (_u: string, _w: string, _o: string, _s: string, _n: string | null) => ({ order: { id: OID, status: 'confirmee' } })),
    ...storeOverrides,
  };
  const dependencies: StorefrontDependencies = {
    store,
    getUserId: vi.fn(async () => 'user-1'),
    allowedOrigins: ['https://saas-ugc-growth.netlify.app'],
    ...overrides,
  };
  return { handler: createStorefrontHandler(dependencies), store };
}

describe('Handler storefront — public', () => {
  it('retourne le catalogue sans aucune authentification', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest('storefront.public.get', { slug: 'boutique-test' }));
    expect(response.status).toBe(200);
    const payload = await response.json() as { data: { store: { name: string } } };
    expect(payload.data.store.name).toBe('Boutique');
    expect(store.publicGet).toHaveBeenCalledWith('boutique-test');
    // CORS ouvert pour la boutique publique.
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('*');
  });

  it('renvoie 404 identique pour slug inconnu et boutique dépubliée', async () => {
    const { handler } = makeDeps({}, {
      publicGet: vi.fn(async () => { throw new Error('NOT_FOUND'); }),
    });
    const inconnu = await handler(jsonRequest('storefront.public.get', { slug: 'boutique-inexistante' }));
    const depubliée = await handler(jsonRequest('storefront.public.get', { slug: 'ma-boutique-depublique' }));
    expect(inconnu.status).toBe(404);
    expect(depubliée.status).toBe(404);
    const a = await inconnu.json() as unknown;
    const b = await depubliée.json() as unknown;
    // Même message, même code : pas de fuite d'existence.
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it('refuse un slug invalide AVANT tout appel base', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest('storefront.public.get', { slug: 'INVALIDE!!!' }));
    expect(response.status).toBe(404);
    expect(store.publicGet).not.toHaveBeenCalled();
  });

  it('valide la commande : quantité hors bornes → 400 sans appel base', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest('storefront.public.orders.create', {
      slug: 'boutique-test',
      customer: { name: 'Client' },
      lines: [{ productId: PID, quantity: 0 }],
    }));
    expect(response.status).toBe(400);
    expect(store.publicCreateOrder).not.toHaveBeenCalled();
  });

  it('laisse le serveur recalculer le total : le client n’envoie que produit + quantité', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest('storefront.public.orders.create', {
      slug: 'boutique-test',
      customer: { name: 'Client', email: 'client@test.fr' },
      // Les champs total/prix du client sont volontairement ignorés.
      lines: [{ productId: PID, quantity: 2, price: 1, total: 1 }],
    }));
    expect(response.status).toBe(201);
    expect(store.publicCreateOrder).toHaveBeenCalledTimes(1);
    const publicCreateOrder = store.publicCreateOrder as ReturnType<typeof vi.fn>;
    const [, customer, lines] = publicCreateOrder.mock.calls[0] as [string, Record<string, unknown>, Array<{ productId: string; quantity: number }>];
    expect(customer.name).toBe('Client');
    // Seules le produit et la quantité, jamais de prix/total d’origine client.
    expect(lines).toEqual([{ productId: PID.toLowerCase(), quantity: 2 }]);
  });

  it('transmet la clé d’idempotence au serveur (retry sans doublon)', async () => {
    const { handler, store } = makeDeps();
    const key = 'a3f9b21e-8b5a-4c2d-9e1f-5c6d7e8f9a0b';
    const response = await handler(jsonRequest('storefront.public.orders.create', {
      slug: 'boutique-test',
      customer: { name: 'Client' },
      lines: [{ productId: PID, quantity: 1 }],
      idempotencyKey: key,
    }));
    expect(response.status).toBe(201);
    const publicCreateOrder = store.publicCreateOrder as ReturnType<typeof vi.fn>;
    const args = publicCreateOrder.mock.calls[0] as unknown[];
    expect(args[3]).toBe(key);
  });

  it('refuse une clé d’idempotence mal formée AVANT tout appel base', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest('storefront.public.orders.create', {
      slug: 'boutique-test',
      customer: { name: 'Client' },
      lines: [{ productId: PID, quantity: 1 }],
      idempotencyKey: 'pas-une-clé-valide!!!',
    }));
    expect(response.status).toBe(400);
    expect(store.publicCreateOrder).not.toHaveBeenCalled();
  });

  it('sans clé, renvoie null à la base', async () => {
    const { handler, store } = makeDeps();
    await handler(jsonRequest('storefront.public.orders.create', {
      slug: 'boutique-test',
      customer: { name: 'Client' },
      lines: [{ productId: PID, quantity: 1 }],
    }));
    const publicCreateOrder = store.publicCreateOrder as ReturnType<typeof vi.fn>;
    const args = publicCreateOrder.mock.calls[0] as unknown[];
    expect(args[3]).toBeNull();
  });
});

describe('Handler storefront — owner', () => {
  it('refuse sans Bearer', async () => {
    const { handler } = makeDeps();
    const response = await handler(jsonRequest('storefront.get', { workspaceId: WS }));
    expect(response.status).toBe(401);
  });

  it('refuse une session invalide', async () => {
    const { handler } = makeDeps({ getUserId: vi.fn(async () => null) });
    const response = await handler(jsonRequest(
      'storefront.get',
      { workspaceId: WS },
      { Authorization: 'Bearer invalide' },
    ));
    expect(response.status).toBe(401);
  });

  it('scope l’appel au workspace et au user du jeton, jamais au client', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest(
      'storefront.get',
      { workspaceId: WS, userId: 'fuite-client' },
      { Authorization: 'Bearer jeton' },
    ));
    expect(response.status).toBe(200);
    expect(store.ownerGet).toHaveBeenCalledWith('user-1', WS);
  });

  it('refuse un workspaceId invalide', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest(
      'storefront.get',
      { workspaceId: 'pas-un-uuid' },
      { Authorization: 'Bearer jeton' },
    ));
    expect(response.status).toBe(400);
    expect(store.ownerGet).not.toHaveBeenCalled();
  });

  it('refuse un statut de commande hors liste', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest(
      'storefront.orders.status',
      { workspaceId: WS, orderId: OID, status: 'brouillon' },
      { Authorization: 'Bearer jeton' },
    ));
    expect(response.status).toBe(400);
    expect(store.ownerOrderStatus).not.toHaveBeenCalled();
  });

  it('transmet le workspaceId + orderId au service de statut', async () => {
    const { handler, store } = makeDeps();
    const response = await handler(jsonRequest(
      'storefront.orders.status',
      { workspaceId: WS, orderId: OID, status: 'confirmee', note: 'ok' },
      { Authorization: 'Bearer jeton' },
    ));
    expect(response.status).toBe(200);
    expect(store.ownerOrderStatus).toHaveBeenCalledWith('user-1', WS, OID, 'confirmee', 'ok');
  });
});

describe('Handler storefront — protocole', () => {
  it('répond à une préflight sans authentification', async () => {
    const { handler } = makeDeps();
    const response = await handler(new Request('https://edge.test/', {
      method: 'OPTIONS',
      headers: { Origin: 'https://site.example' },
    }));
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });

  it('refuse une autre méthode', async () => {
    const { handler } = makeDeps();
    const response = await handler(new Request('https://edge.test/', { method: 'GET' }));
    expect(response.status).toBe(405);
  });

  it('refuse une action inconnue', async () => {
    const { handler } = makeDeps();
    const response = await handler(jsonRequest('storefront.admin', { workspaceId: WS }));
    expect(response.status).toBe(400);
  });

  it('refuse une origine non autorisée pour les actions owner', async () => {
    const { handler } = makeDeps();
    const response = await handler(jsonRequest(
      'storefront.get',
      { workspaceId: WS },
      { Origin: 'https://site-malveillant.example', Authorization: 'Bearer jeton' },
    ));
    expect(response.status).toBe(403);
  });
});
