/**
 * Cycle financier SORAHNEX Studio — fournisseur SIMULÉ, base PGlite isolée.
 *
 * Aucun appel réseau réel, aucune génération MuAPI, aucun crédit du compte de
 * production. Les migrations runtime réelles sont exécutées dans PGlite et les
 * appels de l'Edge Function sont reliés aux RPC SQL par un fetch de test :
 *   devis serveur → réservation → soumission simulée → capture/restitution ;
 *   timeout, réponse invalide, double soumission, requête simultanée,
 *   expiration du devis, annulation fournisseur et échec Storage.
 * Chaque scénario vérifie le solde ET le journal (somme des deltas = solde).
 */
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHandler } from '../supabase/functions/studio-runtime/handler';

const BASE = 'https://project.supabase.co';
const UID = '11111111-1111-4111-8111-111111111111';
const WS = '22222222-2222-4222-8222-222222222222';
const MODEL = '66666666-6666-4666-8666-666666666666';
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const INITIAL = 100;

const read = (name: string) => readFileSync(`supabase/migrations/${name}.sql`, 'utf8');
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json' },
});

const MIGRATIONS = [
  '20261120010940_studio_universal_catalog',
  '20261120035256_studio_runtime',
  '20261120035400_studio_runtime_claim_fix',
  '20261120041508_studio_family_progress',
  '20261120044000_studio_direct_media_adapter',
  '20261120050000_studio_catalog_truth',
  '20261120053000_studio_structured_media',
  '20261120054000_studio_text_adapter',
  '20261120230000_studio_quota_plan_policy',
  '20261121000000_studio_family_policy_lot16',
  '20261209120000_studio_credits_access',
  '20261209120100_studio_library_files',
  '20261209120200_studio_extension_jobs',
  '20261209120300_studio_dynamic_quote_cache',
  '20261211170000_studio_config_billing',
  '20261211180000_studio_commercial_catalog',
  '20261216130000_studio_pricing_markup_categories',
  '20261216130100_studio_runtime_availability_unlock',
  '20261216150000_studio_runtime_model_by_id',
];

let db: PGlite;

async function resetFinancialState() {
  await db.exec(`
    delete from saas_ugc.ugc_credit_ledger;
    delete from saas_ugc.ugc_usage_events;
    delete from saas_ugc.studio_runtime_jobs;
    delete from saas_ugc.studio_runtime_quotes;
    delete from saas_ugc.studio_quote_cache;
    delete from saas_ugc.studio_runtime_requests;
    delete from public.vyora_files;
    delete from storage.objects;
    update saas_ugc.ugc_wallets set available_balance=${INITIAL}, reserved_balance=0 where user_id='${UID}';
    update saas_ugc.studio_runtime_limits set enabled=true;
    update saas_ugc.studio_runtime_configs set enabled=true where model_id='${MODEL}';
  `);
}

function roleFor(init?: RequestInit): 'service_role' | 'authenticated' {
  const headers = (init?.headers ?? {}) as Record<string, string>;
  const auth = headers.Authorization ?? headers.authorization ?? '';
  return auth === 'Bearer service-key' ? 'service_role' : 'authenticated';
}

type ProviderControls = {
  estimate?: () => Response;
  submit?: () => Promise<Response> | Response;
  result?: () => Response;
  storageUpload?: () => Response;
  submits: number;
  results: number;
  uploads: number;
};

function makeHandler(controls: ProviderControls) {
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url === `${BASE}/auth/v1/user`) {
      return json({ id: UID });
    }
    if (url.startsWith(`${BASE}/rest/v1/rpc/`)) {
      const name = url.split('/').pop()!;
      const raw = typeof init?.body === 'string' ? init.body : '{}';
      const args = JSON.parse(raw) as Record<string, unknown>;
      const keys = Object.keys(args);
      const role = roleFor(init);
      await db.exec(`set test.role='${role}'; set test.uid='${UID}'`);
      const placeholders = keys.map((key, index) => {
        const value = args[key];
        return `${key} => $${index + 1}${value !== null && typeof value === 'object' ? '::jsonb' : ''}`;
      }).join(', ');
      const values = keys.map((key) => {
        const value = args[key];
        return value !== null && typeof value === 'object' ? JSON.stringify(value) : value;
      });
      try {
        const result = await db.query<{ result: unknown }>(
          `select public.${name}(${placeholders}) as result`, values,
        );
        return json(result.rows[0]?.result ?? null);
      } catch (error) {
        const message = String((error as Error).message ?? error).replace(/^ERROR:\s*/, '').split('\n')[0].trim();
        return json({ message }, 409);
      }
    }
    if (url.startsWith(`${BASE}/storage/v1/object/sign/ugc-assets/`)) {
      return json({ signedURL: '/object/sign/ugc-assets/x?token=t' });
    }
    if (url.startsWith(`${BASE}/storage/v1/object/ugc-assets/`) && method === 'POST') {
      controls.uploads += 1;
      if (controls.storageUpload) return controls.storageUpload();
      const path = decodeURIComponent(url.slice(`${BASE}/storage/v1/object/ugc-assets/`.length));
      const bytes = init?.body instanceof Uint8Array ? init.body : PNG;
      const headers = (init?.headers ?? {}) as Record<string, string>;
      const mime = headers['Content-Type'] ?? 'image/png';
      await db.query(`delete from storage.objects where bucket_id='ugc-assets' and name=$1`, [path]);
      await db.query(`insert into storage.objects(bucket_id,name,metadata) values ('ugc-assets',$1,$2::jsonb)`,
        [path, JSON.stringify({ size: String(bytes.length), mimetype: mime })]);
      return json({ path });
    }
    if (url.startsWith(`${BASE}/storage/v1/object/ugc-assets/`) && method === 'DELETE') {
      return json({});
    }
    if (url.startsWith('https://api.muapi.ai/') && url.endsWith('/estimate-cost')) {
      return controls.estimate ? controls.estimate() : json({ cost_usd: 0.5, currency: 'USD' });
    }
    if (url.startsWith('https://api.muapi.ai/') && url.includes('/predictions/') && url.endsWith('/result')) {
      controls.results += 1;
      return controls.result ? controls.result() : json({ status: 'processing' });
    }
    if (url.startsWith('https://api.muapi.ai/')) {
      controls.submits += 1;
      return controls.submit ? controls.submit() : json({ request_id: 'pred-test-1' });
    }
    throw new Error(`fetch inattendu: ${method} ${url}`);
  }) as unknown as typeof fetch;
  const handler = createHandler({
    env: (key) => ({
      SUPABASE_URL: BASE, SUPABASE_SERVICE_ROLE_KEY: 'service-key',
      SUPABASE_ANON_KEY: 'anon-key', MUAPI_API_KEY: 'muapi-test-key',
    } as Record<string, string>)[key] ?? '',
    fetcher,
    download: vi.fn(async () => PNG),
  });
  const call = async (action: string, body: Record<string, unknown> = {}) => {
    const response = await handler(new Request('https://edge.test', {
      method: 'POST', headers: { Authorization: 'Bearer user-token' },
      body: JSON.stringify({ action, ...body }),
    }));
    return { status: response.status, body: await response.json() as Record<string, any> };
  };
  return { call, fetcher, controls };
}

function controls(overrides: Partial<ProviderControls> = {}): ProviderControls {
  return { submits: 0, results: 0, uploads: 0, ...overrides };
}

async function wallet() {
  const row = (await db.query<{ available_balance: string; reserved_balance: string }>(
    `select available_balance, reserved_balance from saas_ugc.ugc_wallets where user_id=$1`, [UID])).rows[0];
  return { available: Number(row.available_balance), reserved: Number(row.reserved_balance) };
}

async function ledger() {
  const rows = (await db.query<{ operation_type: string; available_delta: string; reserved_delta: string }>(
    `select operation_type, available_delta, reserved_delta from saas_ugc.ugc_credit_ledger where user_id=$1 order by created_at, id`, [UID])).rows;
  return rows.map((row) => ({
    op: row.operation_type, available: Number(row.available_delta), reserved: Number(row.reserved_delta),
  }));
}

/** Le solde doit toujours égaler INITIAL + somme des deltas du journal. */
async function expectCoherent(walletExpected: { available: number; reserved: number }) {
  const balance = await wallet();
  const entries = await ledger();
  expect(balance).toEqual(walletExpected);
  expect(entries.reduce((sum, entry) => sum + entry.available, INITIAL)).toBe(balance.available);
  expect(entries.reduce((sum, entry) => sum + entry.reserved, 0)).toBe(balance.reserved);
  expect(balance.available).toBeGreaterThanOrEqual(0);
  expect(balance.reserved).toBeGreaterThanOrEqual(0);
  const usages = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.ugc_usage_events`)).rows[0].n;
  expect(usages).toBe(0);
  return entries;
}

async function newQuote(
  call: (action: string, body?: Record<string, unknown>) => Promise<{ status: number; body: Record<string, any> }>,
  expectedBalance = INITIAL,
) {
  const quote = await call('quote', { model_id: 'veo-test', params: { prompt: 'Scène de test' } });
  expect(quote.status, JSON.stringify(quote.body)).toBe(200);
  expect(quote.body).toMatchObject({ credits: 7, balance: expectedBalance });
  expect(quote.body.pricing).toMatchObject({ credits: 7, price_xof: 700 });
  return quote.body.quote_id as string;
}

async function submitJob(call: (action: string, body?: Record<string, unknown>) => Promise<{ status: number; body: Record<string, any> }>, quoteId: string, key: string) {
  return call('start', { quote_id: quoteId, request_key: key });
}

async function forceDue(jobId: string) {
  await db.query(`update saas_ugc.studio_runtime_jobs set poll_after=now()-interval '1 second' where id=$1`, [jobId]);
}

async function expireReservations() {
  await db.exec(`set test.role='service_role'`);
  await db.query(`select public.studio_runtime_expire()`);
}

const KEY = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create schema saas_ugc; create schema ugc_private; create schema auth; create schema storage; create schema cron;
    create role anon; create role authenticated; create role service_role;
    create table auth.users(id uuid primary key);
    insert into auth.users values ('${UID}');
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
    create function ugc_private.reelora_assert_admin() returns void language plpgsql as $$
      begin if current_setting('test.admin',true) is distinct from 'yes' then raise exception 'forbidden'; end if; end$$;
    create function ugc_private.reelora_assert_active() returns void language plpgsql as $$
      begin if auth.uid() is null then raise exception 'not_authenticated'; end if; end$$;
    create function ugc_private.reelora_assert_vyora_customer() returns void language plpgsql as $$
      begin if auth.uid() is null then raise exception 'not_authenticated'; end if; end$$;
    create function ugc_private.can_edit_workspace(p uuid) returns boolean language sql as $$select p=auth.uid()$$;
    create function ugc_private.is_workspace_member(p uuid) returns boolean language sql as $$select p=auth.uid()$$;
    create function saas_ugc.ugc_ensure_my_workspace() returns uuid language sql as $$
      select case when auth.uid()='${UID}'::uuid then '${WS}'::uuid else auth.uid() end$$;
    create function saas_ugc.ugc_is_admin() returns boolean language sql as $$select current_setting('test.admin',true)='yes'$$;
    create function cron.schedule(text,text,text) returns integer language sql as $$select 1$$;

    create table saas_ugc.ugc_plans(
      plan_key text primary key, display_name text, active boolean default true, sort_order integer default 0,
      max_scripts_per_month integer default 0, max_prompts_per_month integer default 0,
      max_videos_per_month integer default 0, updated_at timestamptz default now());
    insert into saas_ugc.ugc_plans(plan_key,display_name,active) values
      ('free','Découverte',false),('studio','Studio',true),('pro','Pro',true),('enterprise','Entreprise',true);
    create table saas_ugc.ugc_subscriptions(user_id uuid, plan_key text, status text, current_period_end timestamptz);
    insert into saas_ugc.ugc_subscriptions values ('${UID}','pro','active',now()+interval '1 month');
    create table saas_ugc.ugc_app_settings(setting_key text primary key, setting_value jsonb, updated_at timestamptz default now());
    create table saas_ugc.ugc_wallets(user_id uuid primary key, available_balance bigint default 0, reserved_balance bigint default 0);
    insert into saas_ugc.ugc_wallets values ('${UID}',${INITIAL},0);
    create table saas_ugc.ugc_credit_ledger(
      id uuid primary key default gen_random_uuid(), user_id uuid, operation_type text,
      available_delta bigint, reserved_delta bigint, idempotency_key text, description text,
      metadata jsonb default '{}'::jsonb, created_at timestamptz default now(),
      unique(user_id, idempotency_key));
    create table saas_ugc.ugc_usage_events(
      id uuid default gen_random_uuid(), user_id uuid, event_kind text, reference_id uuid,
      quantity integer default 1, period_key text default '2026-12', metadata jsonb default '{}'::jsonb);
    create function public.reelora_consume_quota(p_kind text, p_reference_id uuid default null, p_metadata jsonb default '{}'::jsonb)
      returns jsonb language plpgsql as $$begin
        perform ugc_private.reelora_assert_active();
        insert into saas_ugc.ugc_usage_events(user_id,event_kind,reference_id,metadata)
          values (auth.uid(),p_kind,p_reference_id,coalesce(p_metadata,'{}'::jsonb));
        return '{}'::jsonb;
      end$$;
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
        values (p_user,p_op,p_available,p_reserved,p_key,p_description,p_metadata) returning id into v_id;
      return v_id;
    end$$;

    create table storage.objects(bucket_id text, name text, metadata jsonb default '{}'::jsonb, created_at timestamptz default now());
    create table public.vyora_files(
      id uuid primary key default gen_random_uuid(),
      workspace_id uuid not null, owner_id uuid not null default auth.uid(),
      project_id uuid, conversation_id uuid,
      original_name text not null, storage_path text not null unique,
      mime_type text not null, extension text not null, size_bytes bigint not null,
      kind text not null, reference_role text, preview_kind text, checksum_sha256 text,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now());
    create table saas_ugc.studio_ai_model_details(model_id uuid, status text);
    create table saas_ugc.studio_ai_detail_events(model_id uuid, event_type text, status text, http_status integer, occurred_at timestamptz);
  `);
  for (const name of MIGRATIONS) {
    await db.exec(read(name));
    if (name === '20261120010940_studio_universal_catalog') {
      await db.exec(`alter table saas_ugc.studio_ai_models add column if not exists endpoint_evidence jsonb;
        alter table saas_ugc.studio_ai_models add column if not exists provider_pricing jsonb;`);
    }
  }
  await db.exec(`set test.role='service_role'; set test.uid='${UID}';`);
  await db.query(`
    insert into saas_ugc.studio_ai_models(id,provider_key,provider_model_id,display_name,description,category,input_schema,provider_enabled,coming_soon,public_catalog_present,account_access,endpoint_evidence)
    values ($1,'muapi','veo-test','Modèle test','Test',$2,$3::jsonb,true,false,true,'available',$4::jsonb)
  `, [MODEL, 'Text to Video', JSON.stringify({
    schemas: { input_data: { type: 'object', endpoint_url: 'veo-test', required: ['prompt'],
      properties: { prompt: { type: 'string' } } } },
  }), JSON.stringify({ endpoint: '/api/v1/veo-test' })]);
  const hash = (await db.query<{ h: string }>(`select ugc_private.studio_spec_hash($1) h`, [MODEL])).rows[0].h;
  await db.query(`
    insert into saas_ugc.studio_runtime_configs(model_id,credits,max_cost_usd,quota_kind,allowed_plans,enabled,adapter,output_kind,estimate_path,revision,verified_hash,verified_at,billing)
    values ($1,7,1.20,'video','{}',true,'muapi_prediction_v1','media','/api/v1/models/veo-test/estimate-cost',1,$2,now(),'metered')
  `, [MODEL, hash]);
  await db.query(`insert into saas_ugc.studio_runtime_limits(id,enabled,daily_usd) values (true,true,50)
    on conflict (id) do update set enabled=true, daily_usd=50`);
  await db.query(`
    insert into saas_ugc.studio_commercial_models(model_id,category_key,tier,visibility,commercial_name,sort_order)
    values ($1,'video-generation','standard','published','Modèle test',10)
  `, [MODEL]);
});

afterAll(async () => { await db.close(); });

beforeEach(async () => {
  await resetFinancialState();
});

describe('cycle financier simulé — réservation et capture', () => {
  it('refuse les paramètres de prix injectés par le client sans créer de devis', async () => {
    const { call } = makeHandler(controls());
    const forged = await call('quote', {
      model_id: 'veo-test',
      params: { prompt: 'Scène', credits: 0, price_xof: 0, cost_usd: 0.01 },
    });
    expect(forged.status).toBe(400);
    expect(forged.body.error.code).toBe('PARAMETER_INVALID');
    const quotes = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_quotes`)).rows[0].n;
    expect(quotes).toBe(0);
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toEqual([]);
  });

  it('réserve les crédits, capture après succès simulé et enregistre le résultat', async () => {
    const c = controls({
      result: () => json({ status: 'completed', outputs: ['https://cdn.example.com/result.png'], currency: 'USD', cost: 0.5 }),
    });
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const started = await submitJob(call, quote, KEY(1));
    expect(started.status).toBe(200);
    const jobId = started.body.job_id as string;
    expect(c.submits).toBe(1);
    expect(await expectCoherent({ available: 93, reserved: 7 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
    ]);

    // Suivi : le fournisseur simulé a réussi, le fichier est stocké et enregistré.
    await forceDue(jobId);
    const status = await call('status', { job_id: jobId });
    expect(status.body).toMatchObject({ job_id: jobId, status: 'succeeded', credits: 7 });
    expect(await expectCoherent({ available: 93, reserved: 0 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
      { op: 'capture', available: 0, reserved: -7 },
    ]);
    const files = await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files where job_id=$1`, [jobId]);
    expect(files.rows[0].n).toBe(1);
  });

  it('restitue intégralement après un échec fournisseur simulé', async () => {
    const c = controls({ result: () => json({ status: 'failed' }) });
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const jobId = (await submitJob(call, quote, KEY(2))).body.job_id as string;
    await expectCoherent({ available: 93, reserved: 7 });
    await forceDue(jobId);
    const status = await call('status', { job_id: jobId });
    expect(status.body).toMatchObject({ status: 'failed', error_code: 'PROVIDER_FAILED' });
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
      { op: 'release', available: 7, reserved: -7 },
    ]);
  });
});

describe('pannes et réponses fournisseur contrôlées', () => {
  it('timeout à la soumission : tâche incertaine, réservation conservée puis restituée à l’expiration', async () => {
    const timeout = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    const c = controls({ submit: () => { throw timeout; } });
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const started = await submitJob(call, quote, KEY(3));
    expect(started.status).toBe(200);
    const jobId = started.body.job_id as string;
    const job = (await db.query<{ status: string; error_code: string }>(
      `select status, error_code from saas_ugc.studio_runtime_jobs where id=$1`, [jobId])).rows[0];
    expect(job).toEqual({ status: 'uncertain', error_code: 'SUBMISSION_UNCERTAIN' });
    await expectCoherent({ available: 93, reserved: 7 });
    await db.query(`update saas_ugc.studio_runtime_jobs set reservation_deadline=now()-interval '1 second' where id=$1`, [jobId]);
    await expireReservations();
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
      { op: 'release', available: 7, reserved: -7 },
    ]);
    const final = (await db.query<{ status: string }>(`select status from saas_ugc.studio_runtime_jobs where id=$1`, [jobId])).rows[0];
    expect(final.status).toBe('expired');
    // Une tâche terminale ne peut plus capturer.
    await db.exec(`set test.role='service_role'`);
    const late = (await db.query<{ r: boolean }>(
      `select public.studio_runtime_finish($1,'succeeded','[{"kind":"text","text":"tard"}]',0.5) r`, [jobId])).rows[0].r;
    expect(late).toBe(false);
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toHaveLength(2);
  });

  it('réponse fournisseur invalide à la soumission : incertaine, jamais capturée sans preuve', async () => {
    const c = controls({ submit: () => new Response('pas-du-json', { status: 200 }) });
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const jobId = (await submitJob(call, quote, KEY(4))).body.job_id as string;
    const job = (await db.query<{ status: string; error_code: string }>(
      `select status, error_code from saas_ugc.studio_runtime_jobs where id=$1`, [jobId])).rows[0];
    expect(job).toEqual({ status: 'uncertain', error_code: 'SUBMISSION_UNCERTAIN' });
    expect(await expectCoherent({ available: 93, reserved: 7 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
    ]);
    await db.query(`update saas_ugc.studio_runtime_jobs set reservation_deadline=now()-interval '1 second' where id=$1`, [jobId]);
    await expireReservations();
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toHaveLength(2);
  });

  it('réponse fournisseur invalide au résultat : la tâche reste en cours, pas de capture', async () => {
    const c = controls({ result: () => json({ status: 'inconnu', outputs: ['https://cdn.example.com/a.png'] }) });
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const jobId = (await submitJob(call, quote, KEY(5))).body.job_id as string;
    await forceDue(jobId);
    const status = await call('status', { job_id: jobId });
    expect(status.body).toMatchObject({ job_id: jobId, status: 'processing' });
    expect(await expectCoherent({ available: 93, reserved: 7 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
    ]);
    await db.query(`update saas_ugc.studio_runtime_jobs set reservation_deadline=now()-interval '1 second' where id=$1`, [jobId]);
    await expireReservations();
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toHaveLength(2);
  });

  it('annulation fournisseur (statut cancelled) : restitution, aucun débit', async () => {
    const c = controls({ result: () => json({ status: 'cancelled' }) });
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const jobId = (await submitJob(call, quote, KEY(6))).body.job_id as string;
    await forceDue(jobId);
    const status = await call('status', { job_id: jobId });
    expect(status.body).toMatchObject({ job_id: jobId, status: 'failed' });
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
      { op: 'release', available: 7, reserved: -7 },
    ]);
  });
});

describe('idempotence et concurrence', () => {
  it('double soumission (même devis, même clé) : une seule réservation, une seule requête fournisseur', async () => {
    const c = controls();
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const first = await submitJob(call, quote, KEY(7));
    const second = await submitJob(call, quote, KEY(7));
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.job_id).toBe(first.body.job_id);
    expect(c.submits).toBe(1);
    expect(await expectCoherent({ available: 93, reserved: 7 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
    ]);
    const jobs = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_jobs`)).rows[0].n;
    expect(jobs).toBe(1);
  });

  it('requête simultanée sur le même devis avec deux clés : une seule tâche, un seul débit', async () => {
    const c = controls();
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const [a, b] = await Promise.all([
      submitJob(call, quote, KEY(8)),
      submitJob(call, quote, KEY(9)),
    ]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(a.body.job_id).toBe(b.body.job_id);
    expect(c.submits).toBe(1);
    expect(await expectCoherent({ available: 93, reserved: 7 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
    ]);
    const jobs = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_jobs`)).rows[0].n;
    expect(jobs).toBe(1);
  });

  it('refuse une quatrième tâche simultanée sans débiter', async () => {
    const c = controls({ submit: () => json({ request_id: 'pred-test-1' }) });
    const { call } = makeHandler(c);
    const started: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const quote = await newQuote(call, INITIAL - 7 * i);
      const job = await submitJob(call, quote, KEY(20 + i));
      expect(job.status).toBe(200);
      started.push(job.body.job_id as string);
    }
    await expectCoherent({ available: 79, reserved: 21 });
    const quote4 = await newQuote(call, 79);
    const fourth = await submitJob(call, quote4, KEY(30));
    expect(fourth.status).toBe(409);
    expect(fourth.body.error.code).toBe('CONCURRENCY_LIMIT');
    expect(await expectCoherent({ available: 79, reserved: 21 })).toHaveLength(3);
    expect(started).toHaveLength(3);
  });
});

describe('expiration et échec Storage', () => {
  it('refuse un devis expiré sans aucune réservation', async () => {
    const c = controls();
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    await db.query(`update saas_ugc.studio_runtime_quotes set expires_at=now()-interval '1 second' where id=$1`, [quote]);
    const started = await submitJob(call, quote, KEY(10));
    expect(started.status).toBe(409);
    expect(started.body.error.code).toBe('QUOTE_EXPIRED');
    expect(c.submits).toBe(0);
    expect(await expectCoherent({ available: INITIAL, reserved: 0 })).toEqual([]);
  });

  it('échec d’enregistrement Storage : la tâche reste en cours, aucun débit, le nouvel essai capture une seule fois', async () => {
    let failUpload = true;
    const c = controls({
      result: () => json({ status: 'completed', outputs: ['https://cdn.example.com/result.png'], currency: 'USD', cost: 0.5 }),
      storageUpload: () => (failUpload
        ? json({ message: 'storage down' }, 500)
        : json({ path: 'ok' })),
    });
    const { call } = makeHandler(c);
    const quote = await newQuote(call);
    const jobId = (await submitJob(call, quote, KEY(11))).body.job_id as string;

    await forceDue(jobId);
    const first = await call('status', { job_id: jobId });
    expect(first.status).toBe(200);
    expect(first.body.status).toBe('processing');
    // Aucune capture, aucun fichier enregistré, crédits toujours réservés.
    expect(await expectCoherent({ available: 93, reserved: 7 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
    ]);
    const filesAfterFailure = (await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files`)).rows[0].n;
    expect(filesAfterFailure).toBe(0);

    // Le prochain passage relit le résultat et stocke le fichier avec succès
    // (le chemin Storage par défaut crée l'objet et son entrée de test).
    failUpload = false;
    delete c.storageUpload;
    await forceDue(jobId);
    const second = await call('status', { job_id: jobId });
    expect(second.body.status).toBe('succeeded');
    expect(await expectCoherent({ available: 93, reserved: 0 })).toEqual([
      { op: 'reserve', available: -7, reserved: 7 },
      { op: 'capture', available: 0, reserved: -7 },
    ]);
    const files = (await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files where job_id=$1`, [jobId])).rows[0].n;
    expect(files).toBe(1);
    // Un passage supplémentaire ne recapture pas.
    await forceDue(jobId);
    await call('status', { job_id: jobId });
    expect(await expectCoherent({ available: 93, reserved: 0 })).toHaveLength(2);
  });
});
