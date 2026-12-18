import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Stabilité du catalogue face aux synchronisations `details` répétées.
 *
 * La migration testée est celle qui est réellement déployée. Les données
 * imitent les deux modèles Extend publiés : accès API, endpoint, schéma,
 * configuration runtime, tarif fournisseur et devis mesuré, mais
 * `verified_at` nul pour l'un des deux (aucune génération payante n'est une
 * condition de publication).
 */
const migration = readFileSync('supabase/migrations/20261218145118_studio_catalog_sync_stability.sql', 'utf8');
const migrationResolution = readFileSync('supabase/migrations/20261218145728_studio_integration_resolution_stability.sql', 'utf8');
const FLUX = '11111111-1111-4111-8111-111111111111';
const DRAFT = '22222222-2222-4222-8222-222222222222';

const resolution = (model: string, docSha: string) => ({
  status: 'resolved', path: model, resolution: 'declared', operation_id: null,
  contract_fingerprint: '', document_sha256: docSha,
  declared_paths: [model], documented_paths: [model],
});
const schema = (model: string, description: string) => ({
  schemas: { input_data: { type: 'object', endpoint_url: model, properties: {
    prompt: { type: 'string' }, video_url: { type: 'string', format: 'uri' },
    note: { type: 'string', description },
  }, required: ['prompt', 'video_url'] } },
});
const pricing = (model: string, cost: number) => ({
  cost_usd: cost, currency: 'USD', billing: 'metered',
  estimate_path: `/api/v1/models/${model}/estimate-cost`,
});
const report = (model: string, over: Record<string, unknown> = {}) => ({
  version: 'muapi-families-7', family: 'video-to-video', protocol: 'muapi_output_media_v1',
  result_field: null, status: 'integration_prepared',
  stages: { endpoint_confirmed: true }, blockers: ['CONSTRAINT_REVIEW_REQUIRED', 'REAL_TEST_PENDING'],
  input_signature: 'sig', openapi_evidence: { source: 'https://api.muapi.ai/openapi.json' },
  endpoint_resolution: resolution(model, 'a'.repeat(64)), ...over,
});

async function database() {
  const db = new PGlite();
  await db.exec(`
    create schema saas_ugc; create schema ugc_private; create schema auth;
    create role anon; create role authenticated; create role service_role;
    create function auth.role() returns text language sql as $$ select current_setting('test.role',true) $$;
    create table saas_ugc.studio_pricing_settings(
      id boolean primary key default true check (id), margin_target numeric not null,
      usd_to_xof numeric not null, credit_value_xof numeric not null, processing_cost_usd numeric not null default 0);
    insert into saas_ugc.studio_pricing_settings values(true, 0.5, 620, 100, 0.02);
    create table saas_ugc.ugc_app_settings(setting_key text primary key, setting_value jsonb);
    create table saas_ugc.studio_runtime_limits(id boolean primary key default true check (id), enabled boolean not null default true);
    insert into saas_ugc.studio_runtime_limits values(true, true);
    create table saas_ugc.studio_ai_models(
      id uuid primary key, provider_key text not null, provider_model_id text not null,
      category text, input_schema jsonb, output_schema jsonb, endpoint_evidence jsonb default '{}'::jsonb,
      provider_pricing jsonb, provider_enabled boolean not null default true, coming_soon boolean not null default false,
      public_catalog_present boolean not null default true, account_access text not null default 'available',
      metadata jsonb default '{}'::jsonb, updated_at timestamptz default now());
    create table saas_ugc.studio_model_integrations(
      model_id uuid primary key, spec_hash text not null, family text, protocol text, adapter_version text,
      status text, stages jsonb default '{}'::jsonb, blockers jsonb default '[]'::jsonb,
      input_signature text, openapi_evidence jsonb default '{}'::jsonb, checked_at timestamptz default now(),
      result_field text);
    create table saas_ugc.studio_runtime_configs(
      model_id uuid primary key, credits integer, max_cost_usd numeric, quota_kind text, output_kind text,
      allowed_plans text[] not null default '{}', billing text default 'metered', adapter text default 'muapi_prediction_v1',
      estimate_path text, enabled boolean not null default false, revision integer not null default 1,
      verified_hash text, verified_at timestamptz, credit_pricing jsonb, updated_at timestamptz default now());
    create table saas_ugc.studio_commercial_catalog_v(id uuid primary key, availability_state text);
    create function saas_ugc.ugc_is_admin() returns boolean language sql as $$ select false $$;
    create function ugc_private.studio_spec_hash(p_id uuid) returns text language sql stable security definer set search_path='' as $$
      select md5(jsonb_build_array(m.input_schema, m.output_schema,
        m.endpoint_evidence->'endpoint', m.endpoint_evidence->'endpoint_url',
        m.endpoint_evidence->'resolution'->>'path', m.endpoint_evidence->'resolution'->>'contract_fingerprint',
        m.provider_enabled, m.coming_soon, m.public_catalog_present, m.category,
        m.metadata->'family', m.metadata->'group_of')::text)
      from saas_ugc.studio_ai_models m where m.id=p_id $$;
    create function ugc_private.studio_credits_for_margin(p_cost numeric) returns integer language plpgsql stable security definer set search_path='' as $$
      declare s saas_ugc.studio_pricing_settings%rowtype; v_price numeric; v_credits integer;
      begin
        select * into s from saas_ugc.studio_pricing_settings where id;
        if p_cost is null or p_cost < 0 or p_cost > 1000 then raise exception 'cost_invalid'; end if;
        if p_cost = 0 then return 0; end if;
        v_price := (p_cost + s.processing_cost_usd) * s.usd_to_xof / (1 - s.margin_target);
        v_credits := ceil(v_price / s.credit_value_xof)::integer;
        return greatest(v_credits, 1);
      end $$;
    create function ugc_private.studio_billing_mode() returns text language sql stable set search_path='' as $$
      select coalesce((select s.setting_value->>'mode' from saas_ugc.ugc_app_settings s where s.setting_key='studio_billing_mode'), 'credits') $$;
    create function ugc_private.studio_endpoint_resolution(p jsonb) returns jsonb language plpgsql immutable set search_path='' as $$
      begin
        if p is null or jsonb_typeof(p) is distinct from 'object' then return null; end if;
        if p->>'status' is distinct from 'resolved' then raise exception 'invalid_report'; end if;
        return jsonb_build_object('status','resolved','path',p->>'path','resolution',p->>'resolution',
          'operation_id',nullif(p->>'operation_id',''),'contract_fingerprint',coalesce(p->>'contract_fingerprint',''),
          'document_sha256',nullif(p->>'document_sha256',''),'declared_paths',p->'declared_paths',
          'documented_paths',coalesce(p->'documented_paths','[]'::jsonb));
      end $$;
  `);
  await db.exec(migration);
  await db.exec(migrationResolution);
  await db.exec(`
    insert into saas_ugc.studio_ai_models(id,provider_key,provider_model_id,category,input_schema,output_schema,endpoint_evidence,provider_pricing,metadata)
    values
      ('${FLUX}','muapi','flux-3-video-extend','Video to Video','${JSON.stringify(schema('flux-3-video-extend', 'initial'))}'::jsonb,
       '{"schemas":{"properties":{"output":{"type":"array","items":{"type":"string","format":"uri"}}}}}'::jsonb,
       '{"endpoint":"/api/v1/flux-3-video-extend","endpoint_url":"flux-3-video-extend","resolution":${JSON.stringify(resolution('flux-3-video-extend', 'a'.repeat(64)))}}'::jsonb,
       '${JSON.stringify(pricing('flux-3-video-extend', 0.25))}'::jsonb, '{"family":"flux-3","group_of":"video"}'::jsonb),
      ('${DRAFT}','muapi','flux-3-video-extend-draft','Video to Video','${JSON.stringify(schema('flux-3-video-extend-draft', 'initial'))}'::jsonb,
       '{"schemas":{"properties":{"output":{"type":"object","properties":{"id":{"type":"string"},"status":{"type":"string"},"outputs":{"type":"array","items":{"type":"string","format":"uri"}}}}}}}'::jsonb,
       '{"endpoint":"/api/v1/flux-3-video-extend-draft","endpoint_url":"flux-3-video-extend-draft","resolution":${JSON.stringify(resolution('flux-3-video-extend-draft', 'b'.repeat(64)))}}'::jsonb,
       '${JSON.stringify(pricing('flux-3-video-extend-draft', 0.45))}'::jsonb, '{"family":"flux-3","group_of":"video"}'::jsonb);
    insert into saas_ugc.studio_model_integrations(model_id,spec_hash,family,protocol,adapter_version,status,stages,blockers,result_field)
    select id, ugc_private.studio_spec_hash(id), 'video-to-video',
      case when provider_model_id='flux-3-video-extend-draft' then 'muapi_output_envelope_v1' else 'muapi_output_media_v1' end,
      'muapi-families-7', 'integration_prepared', '{"endpoint_confirmed":true}'::jsonb, '[]'::jsonb, null
    from saas_ugc.studio_ai_models;
    insert into saas_ugc.studio_runtime_configs(model_id,credits,max_cost_usd,quota_kind,output_kind,billing,adapter,estimate_path,enabled,revision,verified_hash,verified_at,credit_pricing)
    select id,
      case when provider_model_id='flux-3-video-extend-draft' then 6 else 16 end,
      case when provider_model_id='flux-3-video-extend-draft' then 1.8 else 8.4 end,
      'video','media','metered','muapi_prediction_v1',
      '/api/v1/models/'||provider_model_id||'/estimate-cost', true, 12,
      case when provider_model_id='flux-3-video-extend-draft' then null else ugc_private.studio_spec_hash(id) end,
      case when provider_model_id='flux-3-video-extend-draft' then null else '2026-12-16 15:12:00+00'::timestamptz end,
      case when provider_model_id='flux-3-video-extend-draft' then '{"min_cost_usd":0.45,"max_cost_usd":1.8}'::jsonb else '{"min_cost_usd":1.25,"max_cost_usd":8.4}'::jsonb end
    from saas_ugc.studio_ai_models;
    insert into saas_ugc.studio_commercial_catalog_v select id, 'published' from saas_ugc.studio_ai_models;
    set test.role='service_role';
  `);
  return db;
}

const hashOf = async (db: PGlite, id: string) =>
  (await db.query<{ hash: string }>('select ugc_private.studio_spec_hash($1) as hash', [id])).rows[0].hash;
const configOf = async (db: PGlite, id: string) =>
  (await db.query<Record<string, any>>('select * from saas_ugc.studio_runtime_configs where model_id=$1', [id])).rows[0];
const prepare = async (db: PGlite, id: string) =>
  (await db.query<{ result: Record<string, any> }>('select public.studio_prepare_runtime($1) as result', [id])).rows[0].result;
const prepareBatch = (db: PGlite) =>
  db.query<{ result: Record<string, any> }>('select public.studio_prepare_runtime_batch(100) as result');

/** Simule une synchronisation `details` : nouvelle fiche, recalcul, préparation. */
async function detailsSync(db: PGlite, id: string, model: string, docSha: string, note: string, over: Record<string, unknown> = {}) {
  const nextSchema = schema(model, note);
  const nextResolution = resolution(model, docSha);
  await db.query(
    `update saas_ugc.studio_ai_models
        set input_schema=$2::jsonb,
            endpoint_evidence=jsonb_set(jsonb_set(coalesce(endpoint_evidence,'{}'::jsonb),'{endpoint}',to_jsonb($3::text),true),'{resolution}',$4::jsonb,true),
            updated_at=now()
      where id=$1`,
    [id, JSON.stringify(nextSchema), `/api/v1/${model}`, JSON.stringify(nextResolution)],
  );
  const hash = await hashOf(db, id);
  const saved = await db.query<{ saved: boolean }>(
    'select public.studio_save_integration($1,$2,$3::jsonb) as saved',
    [id, hash, JSON.stringify(report(model, {
      openapi_evidence: { source: 'https://api.muapi.ai/openapi.json', document_sha256: docSha },
      endpoint_resolution: nextResolution, ...over,
    }))],
  );
  expect(saved.rows[0].saved).toBe(true);
  return prepareBatch(db);
}

describe('stabilité des synchronisations details', () => {
  it('conserve état, tarif, révision et verified_at sur plusieurs synchronisations successives', async () => {
    const db = await database();
    try {
      const before = await configOf(db, FLUX);
      for (let i = 1; i <= 4; i++) {
        const batch = await detailsSync(db, FLUX, 'flux-3-video-extend', String(i).repeat(64), `sync-${i}`);
        expect((batch.rows[0].result as Record<string, number>).enabled).toBe(2);
        const after = await configOf(db, FLUX);
        expect(after).toMatchObject({
          enabled: true, credits: 16, max_cost_usd: '8.4', revision: before.revision,
          verified_at: before.verified_at, verified_hash: before.verified_hash,
          credit_pricing: before.credit_pricing, estimate_path: before.estimate_path,
        });
      }
      const events = await db.query<{ n: number }>('select count(*)::int as n from saas_ugc.studio_runtime_config_events where model_id=$1', [FLUX]);
      expect(events.rows[0].n).toBe(0);
    } finally { await db.close(); }
  });

  it('ne désactive pas quand l’empreinte d’intégration est temporairement périmée', async () => {
    const db = await database();
    try {
      const before = await configOf(db, FLUX);
      await db.query(
        `update saas_ugc.studio_ai_models set input_schema=$2::jsonb where id=$1`,
        [FLUX, JSON.stringify(schema('flux-3-video-extend', 'fiche en cours'))],
      );
      const pending = await prepare(db, FLUX);
      expect(pending).toMatchObject({
        enabled: true, changed: false, pending_recalibration: true, reason: 'integration_recalibration_pending',
      });
      expect(pending.remaining).toContain('INTEGRATION_RECALIBRATION_PENDING');
      const during = await configOf(db, FLUX);
      expect(during).toMatchObject({ enabled: true, credits: before.credits, max_cost_usd: before.max_cost_usd, verified_at: before.verified_at });
      const events = await db.query<{ n: number }>('select count(*)::int as n from saas_ugc.studio_runtime_config_events where model_id=$1', [FLUX]);
      expect(events.rows[0].n).toBe(0);
      // Le recalcul suivant répare sans avoir désactivé le modèle.
      const hash = await hashOf(db, FLUX);
      await db.query('select public.studio_save_integration($1,$2,$3::jsonb)',
        [FLUX, hash, JSON.stringify(report('flux-3-video-extend', { endpoint_resolution: resolution('flux-3-video-extend', 'c'.repeat(64)) }))]);
      await prepareBatch(db);
      expect(await configOf(db, FLUX)).toMatchObject({ enabled: true, credits: before.credits, verified_at: before.verified_at });
    } finally { await db.close(); }
  });

  it('active un modèle prêt même avec verified_at nul, sans exiger de génération réelle', async () => {
    const db = await database();
    try {
      // Le modèle draft a verified_at nul : une préparation normale doit l'activer.
      await db.exec(`update saas_ugc.studio_runtime_configs set enabled=false where model_id='${DRAFT}';
        delete from saas_ugc.studio_runtime_config_events where model_id='${DRAFT}';`);
      const enabled = await prepare(db, DRAFT);
      expect(enabled).toMatchObject({ enabled: true, verified: false, reason: 'technical_ready', changed: true });
      const cfg = await configOf(db, DRAFT);
      expect(cfg.verified_at).toBeNull();
      const events = await db.query<{ old_enabled: boolean; new_enabled: boolean; reason: string; details: Record<string, unknown> }>(
        'select old_enabled,new_enabled,reason,details from saas_ugc.studio_runtime_config_events where model_id=$1 order by seq', [DRAFT]);
      expect(events.rows).toHaveLength(1);
      expect(events.rows[0]).toMatchObject({ old_enabled: false, new_enabled: true, reason: 'technical_ready' });
      expect(events.rows[0].details).toMatchObject({ source: 'studio_prepare_runtime', verified: false });
      // Une synchronisation répétée garde le modèle actif et verified_at nul.
      await detailsSync(db, DRAFT, 'flux-3-video-extend-draft', 'd'.repeat(64), 'sync-draft', { protocol: 'muapi_output_envelope_v1' });
      expect(await configOf(db, DRAFT)).toMatchObject({ enabled: true, verified_at: null });
    } finally { await db.close(); }
  });

  it('enregistre une résolution d’endpoint manquante sans désactiver un modèle prêt', async () => {
    const db = await database();
    try {
      const before = await configOf(db, FLUX);
      await db.exec(`update saas_ugc.studio_ai_models set endpoint_evidence = endpoint_evidence - 'resolution' where id='${FLUX}'`);
      const batch = await detailsSync(db, FLUX, 'flux-3-video-extend', 'e'.repeat(64), 'resolution-retrouvee');
      expect((batch.rows[0].result as Record<string, number>).enabled).toBe(2);
      expect(await configOf(db, FLUX)).toMatchObject({
        enabled: true, credits: before.credits, max_cost_usd: before.max_cost_usd,
        revision: before.revision, verified_at: before.verified_at,
      });
      const events = await db.query<{ n: number }>('select count(*)::int as n from saas_ugc.studio_runtime_config_events where model_id=$1', [FLUX]);
      expect(events.rows[0].n).toBe(0);
      const model = await db.query<{ resolution: Record<string, unknown> | null }>(
        `select endpoint_evidence->'resolution' as resolution from saas_ugc.studio_ai_models where id='${FLUX}'`);
      expect(model.rows[0].resolution).toMatchObject({ status: 'resolved', path: 'flux-3-video-extend' });
    } finally { await db.close(); }
  });

  it('ne désactive que sur un changement matériel démontré et trace le motif', async () => {
    const db = await database();
    try {
      const before = await configOf(db, FLUX);
      const hash = await hashOf(db, FLUX);
      const changed = report('flux-3-video-extend', { protocol: 'muapi_output_envelope_v1' });
      await db.query('select public.studio_save_integration($1,$2,$3::jsonb)', [FLUX, hash, JSON.stringify(changed)]);
      expect(await configOf(db, FLUX)).toMatchObject({
        enabled: false, verified_hash: null, verified_at: null, revision: before.revision + 1,
        credits: before.credits, max_cost_usd: before.max_cost_usd,
      });
      const afterDisable = await db.query<{ old_enabled: boolean; new_enabled: boolean; reason: string; details: Record<string, unknown> }>(
        'select old_enabled,new_enabled,reason,details from saas_ugc.studio_runtime_config_events where model_id=$1 order by seq', [FLUX]);
      expect(afterDisable.rows).toHaveLength(1);
      expect(afterDisable.rows[0]).toMatchObject({ old_enabled: true, new_enabled: false, reason: 'integration_protocol_changed' });
      expect(afterDisable.rows[0].details).toMatchObject({ source: 'studio_save_integration' });
      // Le modèle reste prêt techniquement : la préparation suivante le réactive et trace le motif.
      const reenabled = await prepare(db, FLUX);
      expect(reenabled).toMatchObject({ enabled: true, reason: 'technical_ready' });
      const events = await db.query<{ old_enabled: boolean; new_enabled: boolean; reason: string }>(
        'select old_enabled,new_enabled,reason from saas_ugc.studio_runtime_config_events where model_id=$1 order by seq', [FLUX]);
      expect(events.rows.map(e => [e.old_enabled, e.new_enabled, e.reason])).toEqual([
        [true, false, 'integration_protocol_changed'], [false, true, 'technical_ready'],
      ]);
    } finally { await db.close(); }
  });

  it('désactive sur un blocage technique réel avec un motif explicite', async () => {
    const db = await database();
    try {
      await db.exec(`update saas_ugc.studio_ai_models set account_access='unverified' where id='${FLUX}'`);
      const result = await prepare(db, FLUX);
      expect(result).toMatchObject({ enabled: false, reason: 'access_unconfirmed', changed: true, pending_recalibration: false });
      expect(result.remaining).toContain('ACCESS_UNCONFIRMED');
      const events = await db.query<{ reason: string; new_enabled: boolean }>(
        'select reason,new_enabled from saas_ugc.studio_runtime_config_events where model_id=$1 order by seq', [FLUX]);
      expect(events.rows).toEqual([{ reason: 'access_unconfirmed', new_enabled: false }]);
      await db.exec(`update saas_ugc.studio_ai_models set account_access='available' where id='${FLUX}'`);
      expect(await prepare(db, FLUX)).toMatchObject({ enabled: true, reason: 'technical_ready' });
    } finally { await db.close(); }
  });
});
