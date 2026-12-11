import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Accès Studio en mode crédits — migration `20261209120000` exécutée pour de vrai.
 *
 * Ce que ce fichier prouve :
 *   * un utilisateur SANS abonnement entre dans Studio (plus de
 *     `subscription_required`) et voit son solde ;
 *   * les quotas renvoient le portefeuille, pas des limites mensuelles ;
 *   * une génération est refusée si le solde est insuffisant, avant tout débit ;
 *   * une génération possible réserve les crédits sans consommer de quota ;
 *   * l'activation d'un modèle n'exige plus de liste de plans en mode crédits.
 *
 * PGlite n'est pas Supabase : les rôles réels et la RLS ne sont pas testés ici.
 */

const lire = (nom: string) => readFileSync(`supabase/migrations/${nom}.sql`, 'utf8');

const MODEL = '11111111-1111-4111-8111-111111111111';
const RICHE = '22222222-2222-4222-8222-222222222222';
const PAUVRE = '33333333-3333-4333-8333-333333333333';

async function basePrete(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create schema saas_ugc; create schema ugc_private; create schema auth;
    create role anon; create role authenticated; create role service_role;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
    create function ugc_private.reelora_assert_active() returns void language plpgsql as $$
      begin if auth.uid() is null then raise exception 'not_authenticated'; end if; end$$;
    create function ugc_private.reelora_assert_admin() returns void language plpgsql as $$begin end$$;
    create function ugc_private.studio_spec_hash(p uuid) returns text language sql as $$select 'hash-'||p::text$$;
    create function saas_ugc.ugc_ensure_my_workspace() returns uuid language sql as $$select auth.uid()$$;

    create table saas_ugc.ugc_plans(
      plan_key text primary key, display_name text, active boolean default true, sort_order integer default 0,
      max_scripts_per_month integer default 0, max_prompts_per_month integer default 0,
      max_videos_per_month integer default 0, updated_at timestamptz default now());
    insert into saas_ugc.ugc_plans(plan_key,display_name,active) values
      ('free','Découverte',false), ('studio','Studio',true), ('pro','Pro',true), ('enterprise','Entreprise',true);

    create table saas_ugc.ugc_subscriptions(user_id uuid, plan_key text, status text);
    create table saas_ugc.ugc_app_settings(setting_key text primary key, setting_value jsonb, updated_at timestamptz default now());
    create table saas_ugc.ugc_wallets(user_id uuid primary key, available_balance bigint default 0, reserved_balance bigint default 0);
    insert into saas_ugc.ugc_wallets values ('${RICHE}',100,0), ('${PAUVRE}',3,0);

    create table saas_ugc.ugc_credit_ledger(
      id uuid primary key default gen_random_uuid(), user_id uuid, operation_type text,
      available_delta bigint, reserved_delta bigint, idempotency_key text, description text,
      metadata jsonb default '{}'::jsonb, created_at timestamptz default now(),
      unique(user_id, idempotency_key));

    create function ugc_private.apply_wallet_delta(
      p_user uuid, p_op text, p_available bigint, p_reserved bigint,
      p_key text, p_description text, p_metadata jsonb default '{}'::jsonb
    ) returns uuid language plpgsql as $$
    declare v_id uuid;
    begin
      if exists (select 1 from saas_ugc.ugc_credit_ledger where user_id=p_user and idempotency_key=p_key) then
        return gen_random_uuid();
      end if;
      update saas_ugc.ugc_wallets
         set available_balance = available_balance + p_available,
             reserved_balance = reserved_balance + p_reserved
       where user_id = p_user and available_balance + p_available >= 0 and reserved_balance + p_reserved >= 0;
      if not found then raise exception 'insufficient_balance'; end if;
      insert into saas_ugc.ugc_credit_ledger(user_id,operation_type,available_delta,reserved_delta,idempotency_key,description,metadata)
        values (p_user,p_op,p_available,p_reserved,p_key,p_description,p_metadata)
        returning id into v_id;
      return v_id;
    end $$;

    create table saas_ugc.ugc_usage_events(
      id uuid default gen_random_uuid(), user_id uuid, event_kind text, reference_id uuid,
      quantity integer default 1, period_key text default '2026-12', metadata jsonb default '{}'::jsonb);
    create table saas_ugc.studio_quota_families(family text primary key, display_name text, generator text, active boolean default true);
    create table saas_ugc.studio_plan_quotas(
      plan_key text, family text, monthly_limit integer, enabled boolean default false, approved boolean default false,
      primary key (plan_key, family));

    -- En mode crédits, cette fonction ne doit PAS être appelée par Studio.
    create function public.reelora_consume_quota(p_kind text, p_reference_id uuid default null, p_metadata jsonb default '{}'::jsonb)
    returns jsonb language plpgsql as $$begin raise exception 'monthly_quota_must_not_be_used'; end$$;

    create table saas_ugc.studio_ai_models(
      id uuid primary key default gen_random_uuid(), provider_key text, provider_model_id text unique,
      display_name text, category text, provider_enabled boolean default true, coming_soon boolean default false,
      public_catalog_present boolean default true, account_access text default 'available',
      metadata jsonb default '{}'::jsonb, updated_at timestamptz default now());
    insert into saas_ugc.studio_ai_models(id,provider_key,provider_model_id,display_name,category)
      values ('${MODEL}','muapi','veo-test','Modèle test','Text to Video');

    create table saas_ugc.studio_runtime_configs(
      model_id uuid primary key, credits integer, max_cost_usd numeric, quota_kind text default 'video',
      allowed_plans text[] default '{}', enabled boolean default false, adapter text default 'muapi_prediction_v1',
      output_kind text default 'media', estimate_path text, revision integer default 1, verified_hash text,
      verified_at timestamptz, plans_source text default 'policy', updated_at timestamptz default now(),
      credit_pricing jsonb, credits_quoted_at timestamptz);
    insert into saas_ugc.studio_runtime_configs(model_id,credits,max_cost_usd,quota_kind,enabled,verified_hash,verified_at)
      values ('${MODEL}',60,1.20,'video',true,'hash-${MODEL}',now());

    create table saas_ugc.studio_runtime_limits(id boolean primary key default true, enabled boolean default false, daily_usd numeric default 0);
    insert into saas_ugc.studio_runtime_limits(id,enabled,daily_usd) values (true,true,50);

    create table saas_ugc.studio_runtime_quotes(
      id uuid primary key default gen_random_uuid(), user_id uuid, model_id uuid, params jsonb default '{}'::jsonb,
      spec_hash text, config_revision integer, credits integer, estimated_usd numeric,
      expires_at timestamptz default now()+interval '10 minutes');
    create table saas_ugc.studio_runtime_jobs(
      id uuid primary key default gen_random_uuid(), user_id uuid, workspace_id uuid, quote_id uuid unique,
      request_key uuid, model_id uuid, status text, credits integer, estimated_usd numeric, actual_usd numeric,
      quota_kind text, output_kind text, created_at timestamptz default now(),
      reservation_deadline timestamptz default now()+interval '20 minutes', unique(user_id,request_key));
  `);
  return db;
}

async function prete(): Promise<PGlite> {
  const db = await basePrete();
  await db.exec(lire('20261209120000_studio_credits_access'));
  // Le déclencheur existe déjà en production ; on le crée ici après la migration.
  await db.exec(`create trigger studio_runtime_config_guard
    before update of enabled on saas_ugc.studio_runtime_configs
    for each row execute function ugc_private.studio_runtime_config_guard()`);
  return db;
}

async function echec(db: PGlite, sql: string): Promise<string> {
  try { await db.exec(sql); return ''; } catch (error) { return String(error); }
}

async function devis(db: PGlite, user: string, credits: number): Promise<string> {
  const row = await db.query<{ id: string }>(
    `insert into saas_ugc.studio_runtime_quotes(user_id,model_id,spec_hash,config_revision,credits,estimated_usd)
     values ($1,$2,'hash-${MODEL}',1,$3,1.00) returning id`, [user, MODEL, credits]);
  return row.rows[0].id;
}

describe('accès Studio sur crédits, sans abonnement', () => {
  it('ouvre Studio à un utilisateur sans abonnement et renvoie son solde', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${RICHE}'`);
    const access = (await db.query<{ a: { plan: string; mode: string; credits: number } }>(
      `select public.studio_runtime_access() a`)).rows[0].a;
    expect(access.mode).toBe('credits');
    expect(access.plan).toBe('credits');
    expect(Number(access.credits)).toBe(100);
    await db.close();
  });

  it('renvoie le portefeuille au lieu de quotas mensuels', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${RICHE}'`);
    const quotas = (await db.query<{ q: { mode: string; credits: number; items: unknown[]; recharge: { min_xof: number } } }>(
      `select public.studio_runtime_quotas() q`)).rows[0].q;
    expect(quotas.mode).toBe('credits');
    expect(Number(quotas.credits)).toBe(100);
    expect(quotas.items).toEqual([]);
    expect(quotas.recharge.min_xof).toBe(5000);
    await db.close();
  });

  it('refuse une génération quand le solde est insuffisant, sans rien débiter', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${PAUVRE}'`);
    const quote = await devis(db, PAUVRE, 60);
    const start = `select public.studio_runtime_start('${quote}'::uuid, gen_random_uuid())`;
    expect(await echec(db, start)).toContain('insufficient_credits');
    const ledger = await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.ugc_credit_ledger`);
    const jobs = await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_jobs`);
    expect(ledger.rows[0].n).toBe(0);
    expect(jobs.rows[0].n).toBe(0);
    await db.close();
  });

  it('réserve les crédits sans consommer de quota mensuel', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${RICHE}'`);
    const quote = await devis(db, RICHE, 60);
    const started = (await db.query<{ j: { id: string; new: boolean } }>(
      `select public.studio_runtime_start('${quote}'::uuid, gen_random_uuid()) j`)).rows[0].j;
    expect(started.new).toBe(true);
    const wallet = (await db.query<{ available_balance: number; reserved_balance: number }>(
      `select available_balance, reserved_balance from saas_ugc.ugc_wallets where user_id=$1`, [RICHE])).rows[0];
    expect(Number(wallet.available_balance)).toBe(40);
    expect(Number(wallet.reserved_balance)).toBe(60);
    const operations = (await db.query<{ operation_type: string }>(
      `select operation_type from saas_ugc.ugc_credit_ledger where user_id=$1`, [RICHE])).rows.map((r) => r.operation_type);
    expect(operations).toEqual(['reserve']);
    const usages = await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.ugc_usage_events`);
    expect(usages.rows[0].n).toBe(0);
    await db.close();
  });

  it('ne demande plus de liste de plans pour activer un modèle', async () => {
    const db = await prete();
    await db.exec(`update saas_ugc.studio_runtime_configs set enabled=false where model_id='${MODEL}'`);
    expect(await echec(db, `update saas_ugc.studio_runtime_configs set enabled=true where model_id='${MODEL}'`)).toBe('');
    const row = (await db.query<{ enabled: boolean }>(
      `select enabled from saas_ugc.studio_runtime_configs where model_id='${MODEL}'`)).rows[0];
    expect(row.enabled).toBe(true);
    await db.close();
  });

  it('revient à l’ancien verrou si le mode est repassé à `subscription`', async () => {
    const db = await prete();
    await db.exec(`insert into saas_ugc.ugc_app_settings(setting_key,setting_value)
      values ('studio_billing_mode','{"mode":"subscription"}'::jsonb)`);
    await db.exec(`set test.uid='${RICHE}'`);
    expect(await echec(db, `select public.studio_runtime_access()`)).toContain('subscription_required');
    await db.close();
  });
});
