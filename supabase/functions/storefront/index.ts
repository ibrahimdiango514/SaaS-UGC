/**
 * Point d'entrée déployé de l'Edge Function `storefront`.
 *
 * Toute la logique testable est dans `handler.ts` (pur, sans Deno). Ce fichier
 * ne fait que brancher l'environnement : authentification GoTrue, base
 * PostgreSQL. Le secret d'authentification ne sort jamais d'ici.
 *
 * ## Identité des actions publiques
 * Les actions publiques (`storefront.public.get`, `storefront.public.orders.create`)
 * n'exigent AUCUN JWT : elles ne citent que le slug et ne renvoient que des
 * données publiées. Elles sont enregistrées ici et en base (SECURITY DEFINER),
 * jamais en accès direct.
 *
 * ## Pourquoi verify_jwt = false
 * La fonction sert la boutique publique sans session : le gateway Supabase ne
 * peut pas exiger un Bearer JWT pour les actions publiques. La frontière se
 * retrouve ICI — chaque action owner exige un Bearer valide et l'accès
 * workspace vérifié SHAPE : `bg_assert_workspace_access` dans chaque fonction
 * SQL. Seul le chemin public reste ouvert.
 */
import postgres from 'npm:postgres@3.4.5';
import { createStorefrontHandler, type StorefrontStore } from './handler.ts';
import { buildAllowedOrigins } from '../../../src/lib/origin-allowlist.ts';

function env(name: string): string {
  return (globalThis as unknown as { Deno?: { env?: { get(k: string): string | undefined } } })
    .Deno?.env?.get(name) ?? '';
}

const SUPABASE_URL = env('SUPABASE_URL');
const ANON_KEY = env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY');
const DATABASE_URL = env('STOREFRONT_DATABASE_URL') || env('SUPABASE_DB_URL');

const ALLOWED_ORIGINS = buildAllowedOrigins(env('VYORA_ALLOWED_ORIGINS'));

const sql = DATABASE_URL
  ? postgres(DATABASE_URL, {
      max: 2,
      idle_timeout: 20,
      connect_timeout: 10,
      ssl: 'require',
      prepare: false,
      connection: { application_name: 'sorahnex-storefront-edge' },
    })
  : null;

function requiredSql() {
  if (!sql) throw new Error('STOREFRONT_DATABASE_URL / SUPABASE_DB_URL absent : la fonction ne peut pas joindre la base.');
  return sql;
}

function asJsonValue(value: unknown): any {
  return value;
}

/** Authentification GoTrue : vérifie le JWT et renvoie l'id utilisateur. */
async function authUserId(authorization: string): Promise<string | null> {
  if (!SUPABASE_URL || !ANON_KEY) return null;
  const result = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: ANON_KEY, Authorization: authorization },
    signal: AbortSignal.timeout(10_000),
  });
  if (result.status === 401 || result.status === 403) return null;
  if (!result.ok) throw new Error('Supabase Auth request failed.');
  const json = await result.json() as { id?: string };
  return typeof json.id === 'string' ? json.id : null;
}

const store: StorefrontStore = {
  async publicGet(slug) {
    const [row] = await requiredSql()<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_public_get(${slug}) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async publicCreateOrder(slug, customer, lines, idempotencyKey) {
    const db = requiredSql();
    const [row] = await db<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_public_create_order(
        ${slug}, ${db.json(asJsonValue(customer))}, ${db.json(asJsonValue(lines))}, ${idempotencyKey ?? null}
      ) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async ownerGet(userId, workspaceId) {
    const [row] = await requiredSql()<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_owner_get(${userId}::uuid, ${workspaceId}::uuid) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async ownerIdentitySave(userId, workspaceId, data) {
    const db = requiredSql();
    const [row] = await db<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_owner_identity_save(
        ${userId}::uuid, ${workspaceId}::uuid, ${db.json(asJsonValue(data))}
      ) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async ownerPublish(userId, workspaceId, published) {
    const [row] = await requiredSql()<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_owner_publish(${userId}::uuid, ${workspaceId}::uuid, ${published}) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async ownerProductSave(userId, workspaceId, data, productId) {
    const db = requiredSql();
    const [row] = await db<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_owner_product_save(
        ${userId}::uuid, ${workspaceId}::uuid, ${db.json(asJsonValue(data))}, ${productId}::uuid
      ) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async ownerProductDelete(userId, workspaceId, productId) {
    const [row] = await requiredSql()<{ deleted: boolean }[]>`
      select saas_business.storefront_owner_product_delete(
        ${userId}::uuid, ${workspaceId}::uuid, ${productId}::uuid
      ) as deleted
    `;
    return row.deleted as boolean;
  },

  async ownerOrdersList(userId, workspaceId, limit) {
    const [row] = await requiredSql()<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_owner_orders_list(${userId}::uuid, ${workspaceId}::uuid, ${limit}::integer) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async ownerOrderGet(userId, workspaceId, orderId) {
    const [row] = await requiredSql()<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_owner_order_get(${userId}::uuid, ${workspaceId}::uuid, ${orderId}::uuid) as result
    `;
    return row.result as Record<string, unknown>;
  },

  async ownerOrderStatus(userId, workspaceId, orderId, status, note) {
    const [row] = await requiredSql()<{ result: Record<string, unknown> }[]>`
      select saas_business.storefront_owner_order_status(
        ${userId}::uuid, ${workspaceId}::uuid, ${orderId}::uuid, ${status}, ${note}
      ) as result
    `;
    return row.result as Record<string, unknown>;
  },
};

Deno.serve(createStorefrontHandler({
  store,
  getUserId: authUserId,
  allowedOrigins: ALLOWED_ORIGINS,
}));
