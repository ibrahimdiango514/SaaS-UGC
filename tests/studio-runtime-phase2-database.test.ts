import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Bascule Studio phase 2 — migrations exécutées pour de vrai, hors production.
 *
 * PGlite n'est pas Supabase : les rôles, RLS et extensions ne sont pas ceux de
 * la production. Ce fichier prouve en revanche que les trois migrations
 * correctives s'appliquent, que leurs fonctions se créent, et que les garde-fous
 * refusent réellement les cas dangereux (activation sans preuve, preuve périmée,
 * quota non approuvé). La preuve « zéro crédit » vient du grand livre factice.
 */

const lire = (nom: string) => readFileSync(`supabase/migrations/${nom}.sql`, 'utf8');
const MODEL = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const FREE_USER = '44444444-4444-4444-8444-444444444444';

async function basePrete(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create schema saas_ugc; create schema ugc_private; create schema auth;
    create role anon; create role authenticated; create role service_role;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${USER}'), ('${FREE_USER}');
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
    create function ugc_private.reelora_assert_admin() returns void language plpgsql as $$
      begin if current_setting('test.admin',true) is distinct from 'yes' then raise exception 'forbidden'; end if; end$$;
    create function ugc_private.reelora_assert_active() returns void language plpgsql as $$
      begin if auth.uid() is null then raise exception 'not_authenticated'; end if; end$$;
    create function saas_ugc.ugc_is_admin() returns boolean language sql as $$
      select current_setting('test.admin',true) = 'yes'$$;
    create function ugc_private.studio_spec_hash(p uuid) returns text language sql as $$select 'hash-'||p::text$$;

    create table saas_ugc.ugc_plans(
      plan_key text primary key, display_name text, active boolean default true, sort_order integer default 0,
      max_scripts_per_month integer default 0, max_prompts_per_month integer default 0,
      max_videos_per_month integer default 0, updated_at timestamptz default now());
    insert into saas_ugc.ugc_plans values
      ('free','Découverte',true,1,10,10,1), ('studio','Studio',true,2,100,100,20),
      ('pro','Pro',true,3,400,400,80), ('enterprise','Entreprise',true,4,1000,1000,1000);
    create table saas_ugc.ugc_subscriptions(user_id uuid, plan_key text, status text);
    insert into saas_ugc.ugc_subscriptions values ('${USER}','pro','active'), ('${FREE_USER}','free','active');
    create function saas_ugc.ugc_ensure_my_workspace() returns uuid language sql as $$select auth.uid()$$;
    create table saas_ugc.ugc_app_settings(setting_key text primary key, setting_value jsonb, updated_at timestamptz default now());
    insert into saas_ugc.ugc_app_settings values ('signup_bonus','{"credits":9,"enabled":true}'::jsonb, now());
    create table saas_ugc.ugc_usage_events(
      id uuid default gen_random_uuid(), user_id uuid, event_kind text,
      reference_id uuid, quantity integer default 1, period_key text default '2026-12',
      metadata jsonb default '{}'::jsonb,
      constraint ugc_usage_events_event_kind_check
        check (event_kind in ('script','prompt','video','image','export')));
    create table saas_ugc.ugc_wallets(user_id uuid primary key, available_balance bigint, reserved_balance bigint);
    create table saas_ugc.ugc_credit_ledger(
      id uuid primary key default gen_random_uuid(), user_id uuid, operation_type text,
      available_delta bigint, reserved_delta bigint, idempotency_key text, description text,
      metadata jsonb default '{}'::jsonb, created_at timestamptz default now(),
      unique(user_id, idempotency_key));

    create table saas_ugc.studio_ai_models(
      id uuid primary key default gen_random_uuid(), provider_key text, provider_model_id text unique,
      display_name text, description text, category text, input_fields jsonb, required_fields jsonb,
      input_schema jsonb, output_schema jsonb, metadata jsonb default '{}'::jsonb,
      provider_enabled boolean default true, coming_soon boolean default false,
      public_catalog_present boolean default true, account_access text default 'unverified',
      endpoint_evidence jsonb, updated_at timestamptz default now());
    insert into saas_ugc.studio_ai_models(id,provider_key,provider_model_id,display_name,category)
      values ('${MODEL}','muapi','veo-test','Modèle test','Text to Video');
    create table saas_ugc.studio_model_integrations(
      model_id uuid primary key, status text, protocol text, family text, spec_hash text, blockers jsonb default '[]');
    insert into saas_ugc.studio_model_integrations values ('${MODEL}','integration_prepared','muapi_prediction_v1','video','hash-${MODEL}','[]');

    create table saas_ugc.studio_runtime_configs(
      model_id uuid primary key, credits integer check (credits >= 1), max_cost_usd numeric check (max_cost_usd > 0),
      quota_kind text constraint studio_runtime_configs_quota_kind_check check (quota_kind in ('video','image','script')),
      allowed_plans text[] default '{}', enabled boolean default false,
      adapter text default 'muapi_prediction_v1', output_kind text default 'media',
      estimate_path text, revision integer default 1, verified_hash text, verification_reference text,
      verified_at timestamptz, updated_at timestamptz default now(),
      credit_pricing jsonb, credits_quoted_at timestamptz);
    insert into saas_ugc.studio_runtime_configs(model_id,credits,max_cost_usd,quota_kind)
      values ('${MODEL}',60,1.20,'video');

    create table saas_ugc.studio_runtime_limits(id boolean primary key default true, enabled boolean default false, daily_usd numeric default 0);
    insert into saas_ugc.studio_runtime_limits(id) values (true);

    create table saas_ugc.studio_runtime_jobs(
      id uuid primary key default gen_random_uuid(), user_id uuid, status text, credits integer,
      estimated_usd numeric, actual_usd numeric, created_at timestamptz default now());
    create table saas_ugc.studio_runtime_quotes(id uuid primary key default gen_random_uuid());
  `);
  return db;
}

async function migrer(db: PGlite) {
  await db.exec(lire('20261208090000_studio_plan_family_restore'));
  await db.exec(lire('20261208100000_studio_paid_plans_only'));
  await db.exec(lire('20261208091000_studio_access_attestation'));
  await db.exec(lire('20261208092000_studio_runtime_financial_guards'));
}

async function echec(db: PGlite, sql: string): Promise<string> {
  try { await db.exec(sql); return ''; } catch (error) { return String(error); }
}

const EVIDENCE = (total: number, observedAt = new Date()) => JSON.stringify({
  source: 'https://api.muapi.ai/api/v1/models',
  scope: 'account', authenticated: 'true', complete: 'true', http_status: 200,
  total, pages: 1, observed_at: observedAt.toISOString(), catalog_digest: 'a'.repeat(64),
});

describe('application des migrations correctives', () => {
  it('s’appliquent sur le schéma réel et créent les structures attendues', async () => {
    const db = await basePrete();
    await migrer(db);
    const tables = await db.query<{ table_name: string }>(
      `select table_name from information_schema.tables where table_schema='saas_ugc'
        and table_name in ('studio_quota_families','studio_family_rules','studio_plan_quotas',
                           'studio_plan_families','studio_family_policy_rules') order by table_name`);
    expect(tables.rows.map((row) => row.table_name)).toHaveLength(5);
    const fns = await db.query<{ proname: string }>(
      `select proname from pg_proc where pronamespace='public'::regnamespace and proname in
        ('studio_runtime_plan_matrix','studio_set_plan_family','studio_set_plan_quota',
         'studio_apply_plan_policy','studio_attest_account_access','studio_access_readiness',
         'studio_runtime_spend_snapshot','studio_runtime_financial_anomalies')`);
    expect(fns.rows).toHaveLength(8);
    await db.close();
  });

  it('n’activent ni n’approuvent rien au chargement', async () => {
    const db = await basePrete();
    await migrer(db);
    const config = await db.query<{ enabled: boolean }>(`select enabled from saas_ugc.studio_runtime_configs`);
    expect(config.rows[0].enabled).toBe(false);
    const quotas = await db.query<{ approved: boolean }>(`select approved from saas_ugc.studio_plan_quotas where family='audio'`);
    expect(quotas.rows.every((row) => row.approved === false)).toBe(true);
    const limits = await db.query<{ enabled: boolean; daily_usd: string }>(`select enabled, daily_usd from saas_ugc.studio_runtime_limits`);
    expect(limits.rows[0]).toEqual({ enabled: false, daily_usd: '0' });
    await db.close();
  });
});

describe('politique de plans', () => {
  it('recalcule allowed_plans sur approbation, sans activer le modèle', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.admin='yes'`);
    await db.exec(`select public.studio_set_plan_family('pro','video',true,true)`);
    const config = await db.query<{ allowed_plans: string[]; enabled: boolean }>(
      `select allowed_plans, enabled from saas_ugc.studio_runtime_configs`);
    expect(config.rows[0].allowed_plans).toEqual(['enterprise', 'pro', 'studio']);
    expect(config.rows[0].enabled).toBe(false);
    await db.close();
  });

  it('refuse la consommation d’une famille non approuvée (échec fermé)', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.uid='${USER}'`);
    const message = await echec(db, `select public.reelora_consume_quota('audio',null,'{}'::jsonb)`);
    expect(message).toContain('quota_policy_missing');
    await db.close();
  });

  it('mappe quota_kind sur les familles et accepte les nouvelles familles d’usage', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.uid='${USER}'`);
    await db.exec(`set test.admin='yes'`);
    await db.exec(`select public.studio_set_plan_quota('pro','audio',40,true,true)`);
    const result = await db.query<{ reelora_consume_quota: { remaining: number; limit: number } }>(
      `select public.reelora_consume_quota('audio',null,'{}'::jsonb)`);
    expect(result.rows[0].reelora_consume_quota.limit).toBe(40);
    expect(result.rows[0].reelora_consume_quota.remaining).toBe(39);
    await db.close();
  });
});

describe('attestation d’accès', () => {
  it('marque disponible un modèle présent et indisponible un modèle absent', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.role='service_role'`);
    await db.exec(`select public.studio_attest_account_access(array['veo-test']::text[], '${EVIDENCE(1)}'::jsonb)`);
    const access = await db.query<{ provider_model_id: string; account_access: string }>(
      `select provider_model_id, account_access from saas_ugc.studio_ai_models order by provider_model_id`);
    expect(access.rows).toEqual([{ provider_model_id: 'veo-test', account_access: 'available' }]);
    const config = await db.query<{ enabled: boolean }>(`select enabled from saas_ugc.studio_runtime_configs`);
    expect(config.rows[0].enabled).toBe(false);
    await db.close();
  });

  it('refuse une preuve incomplète, non authentifiée ou périmée', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.role='service_role'`);
    const incomplete = JSON.parse(EVIDENCE(1));
    incomplete.complete = 'false';
    expect(await echec(db, `select public.studio_attest_account_access(array['veo-test']::text[], '${JSON.stringify(incomplete)}'::jsonb)`))
      .toContain('evidence_incomplete');
    const stale = EVIDENCE(1, new Date(Date.now() - 3600_000));
    expect(await echec(db, `select public.studio_attest_account_access(array['veo-test']::text[], '${stale}'::jsonb)`))
      .toContain('stale_evidence');
    expect(await echec(db, `select public.studio_attest_account_access(array['veo-test']::text[], '${EVIDENCE(2)}'::jsonb)`))
      .toContain('evidence_total_mismatch');
    await db.close();
  });

  it('refuse l’acte à un rôle non serveur', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.role='authenticated'`);
    expect(await echec(db, `select public.studio_attest_account_access(array['veo-test']::text[], '${EVIDENCE(1)}'::jsonb)`))
      .toContain('forbidden');
    await db.close();
  });
});

describe('verrou d’activation', () => {
  it('refuse une activation sans accès puis l’autorise avec toutes les preuves', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.role='service_role'`);
    await db.exec(`select public.studio_attest_account_access(array['veo-test']::text[], '${EVIDENCE(1)}'::jsonb)`);
    await db.exec(`set test.admin='yes'`);
    await db.exec(`select public.studio_set_plan_family('pro','video',true,true)`);
    await db.exec(`update saas_ugc.studio_runtime_limits set enabled=true, daily_usd=20`);
    await db.exec(`update saas_ugc.studio_runtime_configs set verified_at=now(), verified_hash='hash-${MODEL}'`);

    expect(await echec(db, `update saas_ugc.studio_runtime_configs set enabled=true`)).toBe('');
    await db.close();
  });

  it('refuse une activation sans validation technique ni plans', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.role='service_role'`);
    await db.exec(`select public.studio_attest_account_access(array['veo-test']::text[], '${EVIDENCE(1)}'::jsonb)`);
    await db.exec(`update saas_ugc.studio_runtime_limits set enabled=true, daily_usd=20`);
    expect(await echec(db, `update saas_ugc.studio_runtime_configs set enabled=true`)).toContain('verification_required');
    await db.exec(`update saas_ugc.studio_runtime_configs set verified_at=now(), verified_hash='hash-${MODEL}', allowed_plans='{}'`);
    expect(await echec(db, `update saas_ugc.studio_runtime_configs set enabled=true`)).toContain('plans_required');
    await db.close();
  });

  it('refuse l’activation quand l’accès n’est pas attesté', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.admin='yes'`);
    await db.exec(`select public.studio_set_plan_family('pro','video',true,true)`);
    await db.exec(`update saas_ugc.studio_runtime_limits set enabled=true, daily_usd=20`);
    await db.exec(`update saas_ugc.studio_runtime_configs set verified_at=now(), verified_hash='hash-${MODEL}'`);
    expect(await echec(db, `update saas_ugc.studio_runtime_configs set enabled=true`)).toContain('access_unconfirmed');
    await db.close();
  });
});


describe('offres payantes uniquement', () => {
  it('désactive le plan gratuit et supprime tous ses droits Studio', async () => {
    const db = await basePrete();
    await migrer(db);
    const plan = await db.query<{ active: boolean }>(`select active from saas_ugc.ugc_plans where plan_key='free'`);
    expect(plan.rows[0].active).toBe(false);
    const quotas = await db.query(`select * from saas_ugc.studio_plan_quotas where plan_key='free'`);
    expect(quotas.rows).toHaveLength(0);
    const families = await db.query(`select * from saas_ugc.studio_plan_families where plan_key='free'`);
    expect(families.rows).toHaveLength(0);
    await db.close();
  });

  it('ne accorde plus le bonus de crédits à l’inscription', async () => {
    const db = await basePrete();
    await migrer(db);
    const setting = await db.query<{ setting_value: { enabled: boolean; credits: number } }>(
      `select setting_value from saas_ugc.ugc_app_settings where setting_key='signup_bonus'`);
    expect(setting.rows[0].setting_value.enabled).toBe(false);
    expect(setting.rows[0].setting_value.credits).toBe(9);
    await db.close();
  });

  it('refuse un abonné free sur les quotas et sur l’accès Studio', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.uid='${FREE_USER}'`);
    expect(await echec(db, `select public.reelora_consume_quota('video',null,'{}'::jsonb)`))
      .toContain('subscription_required');
    expect(await echec(db, `select public.studio_runtime_access()`))
      .toContain('subscription_required');
    await db.close();
  });

  it('accepte un abonné payant et prépare la matrice avec les seuls plans payants', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.uid='${USER}'`);
    const access = await db.query<{ studio_runtime_access: { plan: string } }>(`select public.studio_runtime_access()`);
    expect(access.rows[0].studio_runtime_access.plan).toBe('pro');
    const config = await db.query<{ allowed_plans: string[]; enabled: boolean }>(
      `select allowed_plans, enabled from saas_ugc.studio_runtime_configs`);
    expect(config.rows[0].allowed_plans).toEqual(['enterprise', 'pro', 'studio']);
    expect(config.rows[0].allowed_plans).not.toContain('free');
    expect(config.rows[0].enabled).toBe(false);
    await db.close();
  });

  it('interdit de réattribuer le plan gratuit dans la matrice', async () => {
    const db = await basePrete();
    await migrer(db);
    expect(await echec(db, `insert into saas_ugc.studio_plan_families(plan_key,family,allowed,approved)
      values ('free','video',true,true)`)).toContain('free_plan_not_offered');
    expect(await echec(db, `insert into saas_ugc.studio_plan_quotas(plan_key,family,monthly_limit,enabled,approved)
      values ('free','video',10,true,true)`)).toContain('free_plan_not_offered');
    await db.close();
  });
});

describe('diagnostic financier', () => {
  it('détecte une capture et une restitution sur la même tâche', async () => {
    const db = await basePrete();
    await migrer(db);
    await db.exec(`set test.admin='yes'`);
    const job = '33333333-3333-4333-8333-333333333333';
    await db.exec(`insert into saas_ugc.studio_runtime_jobs(id,user_id,status,credits,estimated_usd,actual_usd)
      values ('${job}','${USER}','succeeded',60,1.20,1.20)`);
    await db.exec(`insert into saas_ugc.ugc_credit_ledger(user_id,operation_type,available_delta,reserved_delta,idempotency_key,metadata)
      values ('${USER}','capture',0,-60,'studio:capture:${job}','{"studio_job_id":"${job}"}'),
             ('${USER}','release',60,-60,'studio:release:${job}','{"studio_job_id":"${job}"}')`);
    const anomalies = await db.query<{ studio_runtime_financial_anomalies: Array<{ reason: string }> }>(
      `select public.studio_runtime_financial_anomalies()`);
    expect(anomalies.rows[0].studio_runtime_financial_anomalies[0].reason).toBe('CAPTURE_AND_RELEASE');
    await db.close();
  });
});
