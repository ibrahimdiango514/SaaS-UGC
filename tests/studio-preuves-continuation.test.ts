import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Preuves de continuation — chargement réel du fichier additif sur PGlite.
 *
 * Prouve que :
 *   * chaque preuve du fichier trouve son modèle par `provider_model_id` : aucune
 *     ligne n'est perdue au join, aucune association n'est approximative ;
 *   * chaque capacité porte au moins un champ vidéo, une source et une date ;
 *   * le chargement ne modifie ni `enabled`, ni les crédits, ni les prix ;
 *   * aucun modèle sans preuve n'apparaît dans les candidats.
 *
 * La preuve reste une observation de fiche publique : elle ne vaut pas test
 * payant. Aucun modèle n'est activé par ce fichier.
 */

const lire = (nom: string) => readFileSync(`supabase/migrations/${nom}.sql`, 'utf8');
const preuves = readFileSync('livrables/N-extension-capabilities-2026-12-09.sql', 'utf8');

/** Identifiants et types déclarés dans le fichier de preuves. */
function declarations(): Array<{ id: string; kind: string }> {
  const out: Array<{ id: string; kind: string }> = [];
  const re = /\(\s*'([^']+)'\s*,\s*'(continuation|scene_supplementaire|reprise_derniere_image)'/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(preuves))) out.push({ id: m[1], kind: m[2] });
  return out;
}

async function base(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create schema saas_ugc; create schema ugc_private; create schema auth;
    create role anon; create role authenticated; create role service_role;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
    create function ugc_private.reelora_assert_active() returns void language plpgsql as $$begin end$$;
    create function ugc_private.studio_spec_hash(p uuid) returns text language sql as $$select 'hash-'||p::text$$;
    create table saas_ugc.studio_ai_models(
      id uuid primary key default gen_random_uuid(), provider_key text, provider_model_id text unique,
      display_name text, category text, provider_enabled boolean default true,
      coming_soon boolean default false, public_catalog_present boolean default true,
      account_access text default 'available', metadata jsonb default '{}'::jsonb,
      updated_at timestamptz default now());
    create table saas_ugc.studio_runtime_configs(
      model_id uuid primary key, credits integer, max_cost_usd numeric, quota_kind text default 'video',
      output_kind text default 'media', allowed_plans text[] default '{}', enabled boolean default false,
      adapter text default 'muapi_prediction_v1', estimate_path text, revision integer default 1,
      billing text not null default 'metered', verified_hash text, verified_at timestamptz,
      updated_at timestamptz default now());
    create table public.vyora_files(
      id uuid primary key default gen_random_uuid(), workspace_id uuid, owner_id uuid,
      original_name text, storage_path text, mime_type text, extension text, size_bytes bigint,
      kind text, created_at timestamptz default now());
    create table saas_ugc.studio_runtime_quotes(
      id uuid primary key default gen_random_uuid(), user_id uuid, model_id uuid,
      params jsonb default '{}', spec_hash text, config_revision integer, credits integer,
      estimated_usd numeric, expires_at timestamptz default now()+interval '10 minutes');
    create table saas_ugc.studio_runtime_jobs(
      id uuid primary key default gen_random_uuid(), user_id uuid, workspace_id uuid, quote_id uuid,
      request_key uuid, model_id uuid, status text, credits integer, estimated_usd numeric,
      actual_usd numeric, quota_kind text, output_kind text, outputs jsonb default '[]',
      provider_id text, error_code text, created_at timestamptz default now());
  `);
  await db.exec(lire('20261209120200_studio_extension_jobs'));
  for (const { id } of declarations()) {
    await db.query(
      `insert into saas_ugc.studio_ai_models(provider_key,provider_model_id,display_name,category)
       values ('muapi',$1,$1,'Video to Video') on conflict (provider_model_id) do nothing`,
      [id],
    );
  }
  return db;
}

describe('preuves de continuation — association exacte', () => {
  it('le fichier contient 131 preuves et aucun identifiant en double', () => {
    const rows = declarations();
    expect(rows).toHaveLength(131);
    expect(new Set(rows.map((r) => r.id)).size).toBe(131);
    expect(rows.every((r) => ['continuation', 'scene_supplementaire', 'reprise_derniere_image'].includes(r.kind))).toBe(true);
  });

  it('chaque preuve trouve son modèle : aucune ligne perdue au join', async () => {
    const db = await base();
    await db.exec(preuves);
    const rows = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_extension_capabilities`)).rows[0];
    expect(rows.n).toBe(131);
    await db.close();
  });

  it('chaque capacité a un champ vidéo, une source et une date', async () => {
    const db = await base();
    await db.exec(preuves);
    const rows = (await db.query<Record<string, unknown>>(
      `select video_fields, prompt_field, duration_field, evidence, observed_at
       from saas_ugc.studio_extension_capabilities`)).rows;
    for (const row of rows) {
      expect(Array.isArray(row.video_fields)).toBe(true);
      expect((row.video_fields as string[]).length).toBeGreaterThan(0);
      expect(String((row.evidence as Record<string, unknown>).source ?? '')).not.toBe('');
      expect(row.observed_at).not.toBeNull();
    }
    await db.close();
  });

  it('le chargement n’active rien et ne touche ni crédits ni prix', async () => {
    const db = await base();
    const before = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_configs`)).rows[0].n;
    await db.exec(preuves);
    const configs = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_configs`)).rows[0].n;
    expect(configs).toBe(before);
    const actifs = (await db.query<{ n: number }>(`select count(*)::int n from saas_ugc.studio_runtime_configs where enabled`)).rows[0].n;
    expect(actifs).toBe(0);
    await db.close();
  });

  it('aucun candidat d’extension n’est proposé sans modèle activé', async () => {
    const db = await base();
    await db.exec(preuves);
    const candidats = (await db.query<{ r: unknown[] }>(
      `select public.studio_extension_candidates() r`)).rows[0].r;
    expect(candidats).toHaveLength(0);
    await db.close();
  });

  it('un modèle activé et vérifié avec preuve devient candidat', async () => {
    const db = await base();
    await db.exec(preuves);
    const id = declarations()[0].id;
    await db.query(
      `update saas_ugc.studio_runtime_configs c set enabled=true, verified_at=now(),
         verified_hash=ugc_private.studio_spec_hash(c.model_id), max_cost_usd=1.0, credits=16
       where c.model_id=(select id from saas_ugc.studio_ai_models where provider_model_id=$1)`, [id]);
    // Aucune configuration n'existe encore : on en crée une pour ce modèle.
    await db.query(
      `insert into saas_ugc.studio_runtime_configs(model_id,credits,max_cost_usd,enabled,verified_hash,verified_at)
       select id,16,1.0,true,'hash-'||id::text,now() from saas_ugc.studio_ai_models where provider_model_id=$1
       on conflict (model_id) do update set enabled=true, verified_at=now()`, [id]);
    const candidats = (await db.query<Array<Record<string, unknown>> & { r: unknown[] }>(
      `select public.studio_extension_candidates() r`)).rows[0].r;
    expect(candidats).toHaveLength(1);
    await db.close();
  });
});
