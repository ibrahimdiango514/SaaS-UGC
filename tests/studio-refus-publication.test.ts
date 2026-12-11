import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Refus d'un modèle non publié, côté base.
 *
 * Prouve que même un appel direct (Edge contourné, RPC appelée à la main) ne
 * peut pas obtenir de devis ni démarrer une tâche pour un modèle qui n'est pas
 * activé, vérifié, accessible, et couvert par le calcul de crédits courant.
 *
 * PGlite ne vaut pas Supabase : la RLS et les rôles réels ne sont pas testés.
 */

const lire = (nom: string) => readFileSync(`supabase/migrations/${nom}.sql`, 'utf8');
const MODEL = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const WS = '44444444-4444-4444-8444-444444444444';

async function base(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create schema saas_ugc; create schema ugc_private; create schema auth;
    create role anon; create role authenticated; create role service_role;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
    create function ugc_private.studio_billing_mode() returns text language sql as $$select 'credits'$$;
    create function ugc_private.studio_spec_hash(p uuid) returns text language sql as $$select 'hash-'||p::text$$;
    create function public.studio_runtime_access() returns jsonb language sql as $$
      select jsonb_build_object('user_id','${USER}','workspace_id','${WS}','credits',100,'plan','credits')$$;
    create function public.reelora_consume_quota(p_kind text, p_reference_id uuid default null, p_metadata jsonb default '{}'::jsonb)
      returns jsonb language plpgsql as $$begin raise exception 'quota_must_not_be_used_in_credits_mode'; end$$;

    create table saas_ugc.ugc_wallets(user_id uuid primary key, available_balance bigint default 0, reserved_balance bigint default 0);
    insert into saas_ugc.ugc_wallets values ('${USER}',100,0);
    create table saas_ugc.ugc_credit_ledger(
      id uuid primary key default gen_random_uuid(), user_id uuid, operation_type text,
      available_delta bigint, reserved_delta bigint, idempotency_key text, description text,
      metadata jsonb default '{}'::jsonb, created_at timestamptz default now(),
      unique(user_id, idempotency_key));
    create function ugc_private.apply_wallet_delta(
      p_user uuid, p_op text, p_available bigint, p_reserved bigint,
      p_key text, p_description text, p_metadata jsonb default '{}'::jsonb) returns uuid language plpgsql as $$
    declare v_id uuid; begin
      if exists (select 1 from saas_ugc.ugc_credit_ledger where user_id=p_user and idempotency_key=p_key) then return gen_random_uuid(); end if;
      update saas_ugc.ugc_wallets set available_balance=available_balance+p_available, reserved_balance=reserved_balance+p_reserved
       where user_id=p_user and available_balance+p_available>=0 and reserved_balance+p_reserved>=0;
      if not found then raise exception 'insufficient_balance'; end if;
      insert into saas_ugc.ugc_credit_ledger(user_id,operation_type,available_delta,reserved_delta,idempotency_key,description,metadata)
        values (p_user,p_op,p_available,p_reserved,p_key,p_description,p_metadata) returning id into v_id;
      return v_id; end $$;

    create table saas_ugc.studio_ai_models(
      id uuid primary key, provider_key text, provider_model_id text unique, display_name text, category text,
      description text, provider_enabled boolean default true, coming_soon boolean default false,
      public_catalog_present boolean default true, account_access text default 'available',
      metadata jsonb default '{}'::jsonb, updated_at timestamptz default now());
    create table saas_ugc.studio_runtime_configs(
      model_id uuid primary key, credits integer, max_cost_usd numeric, quota_kind text default 'video',
      output_kind text default 'media', allowed_plans text[] default '{}', enabled boolean default false,
      adapter text default 'muapi_prediction_v1', estimate_path text, revision integer default 1,
      billing text not null default 'metered', verified_hash text, verified_at timestamptz,
      updated_at timestamptz default now());
    create table saas_ugc.studio_runtime_quotes(
      id uuid primary key default gen_random_uuid(), user_id uuid, model_id uuid,
      params jsonb default '{}', spec_hash text, config_revision integer, credits integer,
      estimated_usd numeric, expires_at timestamptz default now()+interval '10 minutes');
    create table saas_ugc.studio_runtime_jobs(
      id uuid primary key default gen_random_uuid(), user_id uuid, workspace_id uuid, quote_id uuid unique,
      request_key uuid, model_id uuid, status text, credits integer, estimated_usd numeric, actual_usd numeric,
      quota_kind text, output_kind text, outputs jsonb default '[]', provider_id text, error_code text,
      created_at timestamptz default now(), updated_at timestamptz default now(),
      reservation_deadline timestamptz default now()+interval '20 minutes', unique(user_id,request_key));
    create table saas_ugc.studio_runtime_limits(id boolean primary key default true, enabled boolean default true, daily_usd numeric default 50);
    insert into saas_ugc.studio_runtime_limits(id,enabled,daily_usd) values (true,true,50);
  `);
  await db.exec(lire('20261209120300_studio_dynamic_quote_cache'));
  await db.exec(`
    insert into saas_ugc.studio_ai_models(id,provider_key,provider_model_id,display_name,category)
      values ('${MODEL}','muapi','modele-test','Modèle test','Text to Video');
    insert into saas_ugc.studio_runtime_configs(model_id,credits,max_cost_usd,quota_kind,enabled,revision,billing,verified_hash,verified_at)
      values ('${MODEL}',60,1.20,'video',true,1,'metered','hash-${MODEL}',now());
  `);
  return db;
}

async function echec(db: PGlite, sql: string, params: unknown[] = []): Promise<string> {
  try { await db.query(sql, params); return ''; } catch (error) { return String(error); }
}

const devis = `select public.studio_runtime_issue_quote('${USER}','${MODEL}','{}'::jsonb, $1, 'hash-${MODEL}', 1) r`;

describe('modèle non publié — aucune génération par appel direct', () => {
  it('refuse un devis quand la configuration est désactivée', async () => {
    const db = await base();
    await db.exec(`set test.role='service_role'`);
    await db.exec(`update saas_ugc.studio_runtime_configs set enabled=false where model_id='${MODEL}'`);
    expect(await echec(db, devis, [1.0])).toContain('quote_unavailable');
    await db.close();
  });

  it('refuse un devis sans validation technique', async () => {
    const db = await base();
    await db.exec(`set test.role='service_role'`);
    await db.exec(`update saas_ugc.studio_runtime_configs set verified_at=null where model_id='${MODEL}'`);
    expect(await echec(db, devis, [1.0])).toContain('quote_unavailable');
    await db.close();
  });

  it('refuse un devis au-dessus du plafond, nul ou gratuit incohérent', async () => {
    const db = await base();
    await db.exec(`set test.role='service_role'`);
    expect(await echec(db, devis, [2.5])).toContain('quote_unavailable');
    expect(await echec(db, devis, [0])).toContain('quote_unavailable');
    await db.exec(`update saas_ugc.studio_runtime_configs set billing='free' where model_id='${MODEL}'`);
    expect(await echec(db, devis, [1.0])).toContain('quote_unavailable');
    await db.close();
  });

  it('calcule les crédits depuis le coût, puis refuse le démarrage si l’accès tombe', async () => {
    const db = await base();
    await db.exec(`set test.role='service_role'`);
    const quote = (await db.query<{ r: { quote_id: string; credits: number } }>(devis, [1.0])).rows[0].r;
    // 1,00 USD → plafond(1,01 / 0,064516129) = 16 crédits.
    expect(Number(quote.credits)).toBe(16);

    await db.exec(`set test.uid='${USER}'`);
    await db.exec(`set test.role='authenticated'`);
    await db.exec(`update saas_ugc.studio_ai_models set account_access='unconfirmed' where id='${MODEL}'`);
    const message = await echec(db,
      `select public.studio_runtime_start($1, gen_random_uuid())`, [quote.quote_id]);
    expect(message).toContain('model_unavailable');

    const jobs = await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_jobs`);
    expect(jobs.rows[0].n).toBe(0);
    await db.close();
  });

  it('refuse un devis dont les crédits ont été modifiés', async () => {
    const db = await base();
    await db.exec(`set test.role='service_role'`);
    const quote = (await db.query<{ r: { quote_id: string } }>(devis, [1.0])).rows[0].r;
    await db.exec(`update saas_ugc.studio_runtime_quotes set credits=1 where id='${quote.quote_id}'`);
    await db.exec(`set test.uid='${USER}'`);
    await db.exec(`set test.role='authenticated'`);
    const message = await echec(db, `select public.studio_runtime_start($1, gen_random_uuid())`, [quote.quote_id]);
    expect(message).toContain('model_unavailable');
    await db.close();
  });

  it('démarre un devis valide et réserve exactement ses crédits', async () => {
    const db = await base();
    await db.exec(`set test.role='service_role'`);
    const quote = (await db.query<{ r: { quote_id: string } }>(devis, [1.0])).rows[0].r;
    await db.exec(`set test.uid='${USER}'`);
    await db.exec(`set test.role='authenticated'`);
    const started = (await db.query<{ r: { id: string; new: boolean } }>(
      `select public.studio_runtime_start($1, gen_random_uuid()) r`, [quote.quote_id])).rows[0].r;
    expect(started.new).toBe(true);
    const wallet = (await db.query<{ available_balance: number; reserved_balance: number }>(
      `select available_balance, reserved_balance from saas_ugc.ugc_wallets where user_id='${USER}'`)).rows[0];
    expect(Number(wallet.available_balance)).toBe(84);
    expect(Number(wallet.reserved_balance)).toBe(16);
    await db.close();
  });
});
