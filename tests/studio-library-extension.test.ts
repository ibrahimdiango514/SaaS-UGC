import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Bibliothèque médias et extension vidéo — migrations `20261209120100` et
 * `20261209120200` exécutées pour de vrai sur PGlite.
 *
 * Ce que ce fichier prouve :
 *   * un résultat n'est enregistré que si l'objet existe réellement dans
 *     Storage, avec la bonne taille et le bon chemin ;
 *   * l'enregistrement est idempotent (un second passage ne duplique rien) ;
 *   * une tâche d'extension produit une ligne `origin='extension'` reliée à sa
 *     vidéo source ;
 *   * une extension refuse une source qui n'est pas une vidéo ;
 *   * une extension réserve ses propres crédits et garde son lien de source.
 *
 * Limite assumée : PGlite n'applique pas la RLS ni les rôles Supabase. Les
 * fonctions `security invoker` (liste, réutilisation, suppression) sont donc
 * testées pour leur forme, pas pour leur isolation.
 */

const lire = (nom: string) => readFileSync(`supabase/migrations/${nom}.sql`, 'utf8');

const MODEL = '11111111-1111-4111-8111-111111111111';
const USER = '22222222-2222-4222-8222-222222222222';
const USER2 = '22222222-2222-4222-8222-222222222223';
const WS = '44444444-4444-4444-8444-444444444444';
const WS2 = '44444444-4444-4444-8444-444444444445';
const JOB = '55555555-5555-4555-8555-555555555555';

async function base(): Promise<PGlite> {
  const db = new PGlite();
  await db.exec(`
    create schema saas_ugc; create schema ugc_private; create schema auth; create schema storage;
    create role anon; create role authenticated; create role service_role;
    create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
    create function auth.role() returns text language sql as $$select nullif(current_setting('test.role',true),'')$$;
    create function ugc_private.reelora_assert_active() returns void language plpgsql as $$
      begin if auth.uid() is null then raise exception 'not_authenticated'; end if; end$$;
    create function ugc_private.reelora_assert_admin() returns void language plpgsql as $$begin end$$;
    create function ugc_private.can_edit_workspace(p uuid) returns boolean language sql as
      $$select current_setting('test.editable_ws',true) is null or p::text = current_setting('test.editable_ws',true)$$;
    create function ugc_private.is_workspace_member(p uuid) returns boolean language sql as
      $$select current_setting('test.editable_ws',true) is null or p::text = current_setting('test.editable_ws',true)$$;
    create function ugc_private.studio_spec_hash(p uuid) returns text language sql as $$select 'hash-'||p::text$$;
    create function saas_ugc.ugc_ensure_my_workspace() returns uuid language sql as $$select '${WS}'::uuid$$;

    create table storage.objects(bucket_id text, name text, metadata jsonb default '{}'::jsonb, created_at timestamptz default now());

    create table public.vyora_files(
      id uuid primary key default gen_random_uuid(),
      workspace_id uuid not null,
      owner_id uuid not null default auth.uid(),
      project_id uuid, conversation_id uuid,
      original_name text not null, storage_path text not null unique,
      mime_type text not null, extension text not null, size_bytes bigint not null,
      kind text not null, reference_role text, preview_kind text, checksum_sha256 text,
      created_at timestamptz not null default now(), updated_at timestamptz not null default now());

    create table saas_ugc.ugc_plans(plan_key text primary key, display_name text, active boolean default true);
    create table saas_ugc.ugc_subscriptions(user_id uuid, plan_key text, status text);
    create table saas_ugc.ugc_app_settings(setting_key text primary key, setting_value jsonb, updated_at timestamptz default now());
    create table saas_ugc.ugc_wallets(user_id uuid primary key, available_balance bigint default 0, reserved_balance bigint default 0);
    insert into saas_ugc.ugc_wallets values ('${USER}',100,0);
    create table saas_ugc.ugc_credit_ledger(
      id uuid primary key default gen_random_uuid(), user_id uuid, operation_type text,
      available_delta bigint, reserved_delta bigint, idempotency_key text, description text,
      metadata jsonb default '{}'::jsonb, created_at timestamptz default now(), unique(user_id, idempotency_key));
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

    create table saas_ugc.ugc_usage_events(id uuid default gen_random_uuid(), user_id uuid, event_kind text,
      reference_id uuid, quantity integer default 1, period_key text default '2026-12', metadata jsonb default '{}'::jsonb);
    create table saas_ugc.studio_quota_families(family text primary key, display_name text, generator text, active boolean default true);
    create table saas_ugc.studio_plan_quotas(plan_key text, family text, monthly_limit integer, enabled boolean default false,
      approved boolean default false, primary key (plan_key, family));
    create function public.reelora_consume_quota(p_kind text, p_reference_id uuid default null, p_metadata jsonb default '{}'::jsonb)
      returns jsonb language plpgsql as $$begin raise exception 'monthly_quota_must_not_be_used'; end$$;

    create table saas_ugc.studio_ai_models(
      id uuid primary key default gen_random_uuid(), provider_key text, provider_model_id text unique,
      display_name text, category text, provider_enabled boolean default true, coming_soon boolean default false,
      public_catalog_present boolean default true, account_access text default 'available',
      metadata jsonb default '{}'::jsonb, updated_at timestamptz default now());
    insert into saas_ugc.studio_ai_models(id,provider_key,provider_model_id,display_name,category)
      values ('${MODEL}','muapi','veo-test','Modèle test','Video to Video');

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
      quota_kind text, output_kind text, outputs jsonb, provider_id text, error_code text,
      created_at timestamptz default now(), updated_at timestamptz default now(),
      reservation_deadline timestamptz default now()+interval '20 minutes', unique(user_id,request_key));
  `);
  return db;
}

async function prete(): Promise<PGlite> {
  const db = await base();
  await db.exec(lire('20261209120000_studio_credits_access'));
  await db.exec(lire('20261209120100_studio_library_files'));
  await db.exec(lire('20261209120200_studio_extension_jobs'));
  await db.exec(lire('20261218140000_studio_library_source_archive'));
  await db.exec(`create trigger studio_runtime_config_guard
    before update of enabled on saas_ugc.studio_runtime_configs
    for each row execute function ugc_private.studio_runtime_config_guard()`);
  return db;
}

async function echec(db: PGlite, sql: string, params: unknown[] = []): Promise<string> {
  try { await db.query(sql, params); return ''; } catch (error) { return String(error); }
}

/** Objet réellement présent dans le bucket, comme après un envoi réussi. */
async function objet(db: PGlite, path: string, size: number, mime: string) {
  await db.query(
    `insert into storage.objects(bucket_id,name,metadata) values ('ugc-assets',$1,$2::jsonb)`,
    [path, JSON.stringify({ size: String(size), mimetype: mime })],
  );
}

async function jobEnCours(db: PGlite, sourceFileId: string | null = null): Promise<string> {
  const row = await db.query<{ id: string }>(
    `insert into saas_ugc.studio_runtime_jobs(user_id,workspace_id,model_id,status,credits,estimated_usd,source_file_id)
     values ($1,$2,$3,'processing',60,1.00,$4) returning id`,
    [USER, WS, MODEL, sourceFileId],
  );
  return row.rows[0].id;
}

async function fichierVideo(db: PGlite): Promise<string> {
  const row = await db.query<{ id: string }>(
    `insert into public.vyora_files(workspace_id,owner_id,original_name,storage_path,mime_type,extension,size_bytes,kind,origin,job_id)
     values ($1,$2,'source.mp4',$3,'video/mp4','mp4',2048,'video','generation',$4) returning id`,
    [WS, USER, `${WS}/studio-results/${JOB}/0.mp4`, JOB],
  );
  return row.rows[0].id;
}

/** Source vidéo avec objet Storage réel, dans le workspace et pour le propriétaire demandés. */
async function sourceComplete(db: PGlite, ws = WS, owner = USER): Promise<{ id: string; path: string }> {
  const path = `${ws}/studio-inputs/source-${crypto.randomUUID()}.mp4`;
  await objet(db, path, 4096, 'video/mp4');
  const row = await db.query<{ id: string }>(
    `insert into public.vyora_files(workspace_id,owner_id,original_name,storage_path,mime_type,extension,size_bytes,kind,origin)
     values ($1,$2,'source.mp4',$3,'video/mp4','mp4',4096,'video','upload') returning id`,
    [ws, owner, path],
  );
  return { id: row.rows[0].id, path };
}

/** Prolongement d'une source : ligne `extension` reliée par `parent_file_id` + objet Storage. */
async function prolongement(db: PGlite, parentId: string, index: number, ws = WS, owner = USER): Promise<{ id: string; path: string }> {
  const path = `${ws}/studio-results/ext-${index}-${crypto.randomUUID()}.mp4`;
  await objet(db, path, 8192, 'video/mp4');
  const row = await db.query<{ id: string }>(
    `insert into public.vyora_files(workspace_id,owner_id,original_name,storage_path,mime_type,extension,size_bytes,kind,origin,parent_file_id)
     values ($1,$2,$3,$4,'video/mp4','mp4',8192,'video','extension',$5) returning id`,
    [ws, owner, `prolongement-${index}.mp4`, path, parentId],
  );
  return { id: row.rows[0].id, path };
}

async function compter(db: PGlite, table: 'files' | 'objects'): Promise<number> {
  const sql = table === 'files'
    ? `select count(*)::int n from public.vyora_files`
    : `select count(*)::int n from storage.objects where bucket_id='ugc-assets'`;
  return (await db.query<{ n: number }>(sql)).rows[0].n;
}

describe('bibliothèque médias — enregistrement des résultats', () => {
  it('refuse un résultat dont l’objet est absent du stockage', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    const message = await echec(db,
      `select public.studio_library_register_result($1,0,$2,'video/mp4',1024)`,
      [job, `${WS}/studio-results/${job}/0.mp4`]);
    expect(message).toContain('object_missing');
    const lignes = await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files`);
    expect(lignes.rows[0].n).toBe(0);
    await db.close();
  });

  it('refuse un chemin qui n’appartient pas à la tâche', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    await objet(db, `${WS}/studio-results/${JOB}/0.mp4`, 1024, 'video/mp4');
    const message = await echec(db,
      `select public.studio_library_register_result($1,0,$2,'video/mp4',1024)`,
      [job, `${WS}/studio-results/${JOB}/0.mp4`]);
    expect(message).toContain('invalid_path');
    await db.close();
  });

  it('enregistre une vidéo générée avec son origine et sa tâche', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    const path = `${WS}/studio-results/${job}/0.mp4`;
    await objet(db, path, 4096, 'video/mp4');
    const row = (await db.query<{ r: Record<string, unknown> }>(
      `select public.studio_library_register_result($1,0,$2,'video/mp4',4096) r`, [job, path])).rows[0].r;
    expect(row.origin).toBe('generation');
    expect(row.kind).toBe('video');
    expect(row.job_id).toBe(job);
    expect(Number(row.size_bytes)).toBe(4096);
    expect(row.preview_kind).toBe('video');
    await db.close();
  });

  it('est idempotent : un second passage ne duplique pas la ligne', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    const path = `${WS}/studio-results/${job}/0.mp4`;
    await objet(db, path, 4096, 'video/mp4');
    await db.query(`select public.studio_library_register_result($1,0,$2,'video/mp4',4096)`, [job, path]);
    await db.query(`select public.studio_library_register_result($1,0,$2,'video/mp4',4096)`, [job, path]);
    const lignes = await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files`);
    expect(lignes.rows[0].n).toBe(1);
    await db.close();
  });

  it('refuse une taille qui ne correspond pas à l’objet stocké', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    const path = `${WS}/studio-results/${job}/0.mp4`;
    await objet(db, path, 4096, 'video/mp4');
    const message = await echec(db,
      `select public.studio_library_register_result($1,0,$2,'video/mp4',999)`, [job, path]);
    expect(message).toContain('object_size_mismatch');
    await db.close();
  });

  it('une tâche d’extension produit une ligne reliée à sa vidéo source', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const source = await fichierVideo(db);
    const job = await jobEnCours(db, source);
    const path = `${WS}/studio-results/${job}/0.mp4`;
    await objet(db, path, 8192, 'video/mp4');
    const row = (await db.query<{ r: Record<string, unknown> }>(
      `select public.studio_library_register_result($1,0,$2,'video/mp4',8192) r`, [job, path])).rows[0].r;
    expect(row.origin).toBe('extension');
    expect(row.parent_file_id).toBe(source);
    await db.close();
  });
});

describe('bibliothèque médias — lecture et suppression', () => {
  it('liste les fichiers et les filtre par origine', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    const path = `${WS}/studio-results/${job}/0.mp4`;
    await objet(db, path, 4096, 'video/mp4');
    await db.query(`select public.studio_library_register_result($1,0,$2,'video/mp4',4096)`, [job, path]);
    const tous = (await db.query<{ r: unknown[] }>(`select public.studio_library_list() r`)).rows[0].r;
    expect(tous).toHaveLength(1);
    const aucune = (await db.query<{ r: unknown[] }>(
      `select public.studio_library_list(null,'upload') r`)).rows[0].r;
    expect(aucune).toHaveLength(0);
    await db.close();
  });

  it('supprime la ligne et renvoie les chemins à effacer', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    const path = `${WS}/studio-results/${job}/0.mp4`;
    await objet(db, path, 4096, 'video/mp4');
    const row = (await db.query<{ r: { id: string } }>(
      `select public.studio_library_register_result($1,0,$2,'video/mp4',4096) r`, [job, path])).rows[0].r;
    const removed = (await db.query<{ r: { storage_path: string } }>(
      `select public.studio_library_delete($1) r`, [row.id])).rows[0].r;
    expect(removed.storage_path).toBe(path);
    const restants = await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files`);
    expect(restants.rows[0].n).toBe(0);
    await db.close();
  });

  it('refuse de supprimer un fichier inconnu', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const message = await echec(db, `select public.studio_library_delete(gen_random_uuid())`);
    expect(message).toContain('file_not_found');
    await db.close();
  });
});

describe('extension vidéo — préparation et réservation', () => {
  it('refuse une source qui n’est pas une vidéo', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${USER}'`);
    await db.exec(`set test.role='service_role'`);
    const image = (await db.query<{ id: string }>(
      `insert into public.vyora_files(workspace_id,owner_id,original_name,storage_path,mime_type,extension,size_bytes,kind)
       values ($1,$2,'photo.png',$3,'image/png','png',1024,'image') returning id`,
      [WS, USER, `${WS}/studio-inputs/${crypto.randomUUID()}.png`])).rows[0].id;
    await db.query(`select public.studio_extension_capability_save($1,'continuation',array['video_url'],'prompt','duration')`, [MODEL]);
    const message = await echec(db, `select public.studio_extension_prepare($1,$2)`, [image, MODEL]);
    expect(message).toContain('source_not_video');
    await db.close();
  });

  it('refuse un modèle sans capacité d’extension prouvée', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${USER}'`);
    const source = await fichierVideo(db);
    const message = await echec(db, `select public.studio_extension_prepare($1,$2)`, [source, MODEL]);
    expect(message).toContain('extension_not_supported');
    await db.close();
  });

  it('renvoie les champs à remplir pour une vidéo acceptée', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${USER}'`);
    await db.exec(`set test.role='service_role'`);
    const source = await fichierVideo(db);
    await db.query(`select public.studio_extension_capability_save($1,'continuation',array['video_url'],'prompt','duration',array['last_frame'])`, [MODEL]);
    const prep = (await db.query<{ r: Record<string, unknown> }>(
      `select public.studio_extension_prepare($1,$2) r`, [source, MODEL])).rows[0].r;
    expect(prep.extension_kind).toBe('continuation');
    expect(prep.video_fields).toEqual(['video_url']);
    expect(prep.prompt_field).toBe('prompt');
    expect(prep.duration_field).toBe('duration');
    expect(prep.last_frame_fields).toEqual(['last_frame']);
    expect(Number(prep.max_extension_seconds)).toBe(360);
    await db.close();
  });

  it('réserve ses propres crédits et conserve le lien vers la source', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${USER}'`);
    await db.exec(`set test.role='service_role'`);
    const source = await fichierVideo(db);
    await db.query(`select public.studio_extension_capability_save($1,'continuation',array['video_url'],'prompt','duration')`, [MODEL]);
    const quote = (await db.query<{ id: string }>(
      `insert into saas_ugc.studio_runtime_quotes(user_id,model_id,spec_hash,config_revision,credits,estimated_usd)
       values ($1,$2,'hash-${MODEL}',1,60,1.00) returning id`, [USER, MODEL])).rows[0].id;
    const started = (await db.query<{ r: { id: string; new: boolean } }>(
      `select public.studio_extension_start($1,gen_random_uuid(),$2,8) r`, [quote, source])).rows[0].r;
    expect(started.new).toBe(true);

    const job = (await db.query<Record<string, unknown>>(
      `select source_file_id, parent_job_id, extension_seconds, extension_kind, credits
         from saas_ugc.studio_runtime_jobs where id=$1`, [started.id])).rows[0];
    expect(job.source_file_id).toBe(source);
    expect(job.parent_job_id).toBe(JOB);
    expect(Number(job.extension_seconds)).toBe(8);
    expect(job.extension_kind).toBe('continuation');

    const wallet = (await db.query<{ available_balance: number; reserved_balance: number }>(
      `select available_balance, reserved_balance from saas_ugc.ugc_wallets where user_id=$1`, [USER])).rows[0];
    expect(Number(wallet.available_balance)).toBe(40);
    expect(Number(wallet.reserved_balance)).toBe(60);
    await db.close();
  });

  it('refuse une durée d’extension hors bornes', async () => {
    const db = await prete();
    await db.exec(`set test.uid='${USER}'`);
    const source = await fichierVideo(db);
    const message = await echec(db,
      `select public.studio_extension_start(gen_random_uuid(),gen_random_uuid(),$1,999)`, [source]);
    expect(message).toContain('invalid_extension_seconds');
    await db.close();
  });
});

describe('bibliothèque médias — réutilisation et orphelins', () => {
  it('réutilise un média connu et refuse un identifiant inconnu', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const job = await jobEnCours(db);
    const path = `${WS}/studio-results/${job}/0.png`;
    await objet(db, path, 1024, 'image/png');
    const row = (await db.query<{ r: { id: string } }>(
      `select public.studio_library_register_result($1,0,$2,'image/png',1024) r`, [job, path])).rows[0].r;
    const reuse = (await db.query<{ r: Record<string, unknown> | null }>(
      `select public.studio_library_reuse($1) r`, [row.id])).rows[0].r;
    expect(reuse?.storage_path).toBe(path);
    expect(reuse?.kind).toBe('image');
    const absent = (await db.query<{ r: unknown }>(
      `select public.studio_library_reuse(gen_random_uuid()) r`)).rows[0].r;
    expect(absent).toBeNull();
    await db.close();
  });

  it('refuse de réutiliser un fichier qui n’est pas un média', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    const row = (await db.query<{ id: string }>(
      `insert into public.vyora_files(workspace_id,owner_id,original_name,storage_path,mime_type,extension,size_bytes,kind)
       values ($1,$2,'archive.zip',$3,'application/zip','zip',1024,'other') returning id`,
      [WS, USER, `${WS}/studio-inputs/${crypto.randomUUID()}.zip`])).rows[0].id;
    const reuse = (await db.query<{ r: unknown }>(
      `select public.studio_library_reuse($1) r`, [row])).rows[0].r;
    expect(reuse).toBeNull();
    await db.close();
  });

  it('signale une ligne sans objet et un objet sans ligne', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role'`);
    // Ligne dont l'objet a disparu du bucket.
    await db.query(
      `insert into public.vyora_files(workspace_id,owner_id,original_name,storage_path,mime_type,extension,size_bytes,kind)
       values ($1,$2,'perdu.mp4',$3,'video/mp4','mp4',2048,'video')`,
      [WS, USER, `${WS}/studio-results/${JOB}/perdu.mp4`],
    );
    // Objet ancien, jamais enregistré en base.
    await db.query(
      `insert into storage.objects(bucket_id,name,metadata,created_at)
       values ('ugc-assets',$1,$2::jsonb, now() - interval '30 days')`,
      [`${WS}/studio-results/${JOB}/orphelin.mp4`, JSON.stringify({ size: '4096', mimetype: 'video/mp4' })],
    );
    const rapport = (await db.query<{ r: { rows_without_object: unknown[]; objects_without_row: unknown[] } }>(
      `select public.studio_library_orphans(7) r`)).rows[0].r;
    expect(rapport.rows_without_object).toHaveLength(1);
    expect(rapport.objects_without_row).toHaveLength(1);
    // Lecture seule : aucune ligne n'est supprimée par le rapport.
    const lignes = await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files`);
    expect(lignes.rows[0].n).toBe(1);
    await db.close();
  });
});

describe('bibliothèque médias — archivage et intégrité des prolongements', () => {
  it('supprime physiquement une source sans prolongement', async () => {
    const db = await prete();
    await db.exec(`set test.role='authenticated'; set test.uid='${USER}';`);
    const source = await sourceComplete(db);
    const removed = (await db.query<{ r: { storage_path: string } }>(
      `select public.studio_library_delete($1) r`, [source.id])).rows[0].r;
    expect(removed.storage_path).toBe(source.path);
    expect(await compter(db, 'files')).toBe(0);
    await db.close();
  });

  it('refuse la suppression physique d’une source avec un prolongement et conserve les fichiers', async () => {
    const db = await prete();
    await db.exec(`set test.role='authenticated'; set test.uid='${USER}';`);
    const source = await sourceComplete(db);
    const child = await prolongement(db, source.id, 1);
    const message = await echec(db, `select public.studio_library_delete($1)`, [source.id]);
    expect(message).toContain('source_has_extensions:1');
    expect(await compter(db, 'files')).toBe(2);
    expect(await compter(db, 'objects')).toBe(2);
    const parent = (await db.query<{ parent_file_id: string }>(
      `select parent_file_id from public.vyora_files where id=$1`, [child.id])).rows[0];
    expect(parent.parent_file_id).toBe(source.id);
    const objects = (await db.query<{ name: string }>(
      `select name from storage.objects where bucket_id='ugc-assets' order by name`)).rows.map((r) => r.name);
    expect(objects).toEqual(expect.arrayContaining([source.path, child.path]));
    await db.close();
  });

  it('refuse la suppression physique d’une source avec plusieurs prolongements sans cascade', async () => {
    const db = await prete();
    await db.exec(`set test.role='authenticated'; set test.uid='${USER}';`);
    const source = await sourceComplete(db);
    const first = await prolongement(db, source.id, 1);
    const second = await prolongement(db, source.id, 2);
    const message = await echec(db, `select public.studio_library_delete($1)`, [source.id]);
    expect(message).toContain('source_has_extensions:2');
    expect(await compter(db, 'files')).toBe(3);
    expect(await compter(db, 'objects')).toBe(3);
    const children = (await db.query<{ id: string; parent_file_id: string }>(
      `select id, parent_file_id from public.vyora_files where origin='extension' order by id`)).rows;
    expect(children.map((c) => c.id)).toEqual(expect.arrayContaining([first.id, second.id]));
    expect(children.every((c) => c.parent_file_id === source.id)).toBe(true);
    await db.close();
  });

  it('archive logiquement une source avec prolongements sans toucher aux médias', async () => {
    const db = await prete();
    await db.exec(`set test.role='authenticated'; set test.uid='${USER}';`);
    const source = await sourceComplete(db);
    await prolongement(db, source.id, 1);
    await prolongement(db, source.id, 2);
    const archived = (await db.query<{ r: Record<string, unknown> }>(
      `select public.studio_library_archive($1) r`, [source.id])).rows[0].r;
    expect(archived.file_id).toBe(source.id);
    expect(archived.workspace_id).toBe(WS);
    expect(archived.extension_count).toBe(2);
    expect(archived.archived_at).toBeTruthy();
    const parent = (await db.query<{ archived_at: string | null; archived_by: string | null }>(
      `select archived_at, archived_by from public.vyora_files where id=$1`, [source.id])).rows[0];
    expect(parent.archived_at).toBeTruthy();
    expect(parent.archived_by).toBe(USER);
    const children = (await db.query<{ archived_at: string | null }>(
      `select archived_at from public.vyora_files where parent_file_id=$1`, [source.id])).rows;
    expect(children).toHaveLength(2);
    expect(children.every((c) => c.archived_at === null)).toBe(true);
    expect(await compter(db, 'files')).toBe(3);
    expect(await compter(db, 'objects')).toBe(3);
    const list = (await db.query<{ r: Array<Record<string, unknown>> }>(
      `select public.studio_library_list() r`)).rows[0].r;
    expect(list).toHaveLength(2);
    expect(list.every((item) => item.origin === 'extension' && item.parent_file_id === source.id)).toBe(true);
    expect(list.every((item) => item.extension_count === 0)).toBe(true);
    const again = await echec(db, `select public.studio_library_delete($1)`, [source.id]);
    expect(again).toContain('source_has_extensions:2');
    await db.close();
  });

  it('conserve la consultation et la réutilisation des prolongements après archivage', async () => {
    const db = await prete();
    await db.exec(`set test.role='authenticated'; set test.uid='${USER}';`);
    const source = await sourceComplete(db);
    const child = await prolongement(db, source.id, 1);
    await db.query(`select public.studio_library_archive($1)`, [source.id]);
    const byExtension = (await db.query<{ r: Array<Record<string, unknown>> }>(
      `select public.studio_library_list(null,'extension') r`)).rows[0].r;
    expect(byExtension).toHaveLength(1);
    expect(byExtension[0].id).toBe(child.id);
    const reuseChild = (await db.query<{ r: Record<string, unknown> | null }>(
      `select public.studio_library_reuse($1) r`, [child.id])).rows[0].r;
    expect(reuseChild?.storage_path).toBe(child.path);
    expect(reuseChild?.kind).toBe('video');
    const reuseSource = (await db.query<{ r: unknown }>(
      `select public.studio_library_reuse($1) r`, [source.id])).rows[0].r;
    expect(reuseSource).toBeNull();
    const objects = (await db.query<{ name: string }>(
      `select name from storage.objects where bucket_id='ugc-assets'`)).rows.map((r) => r.name);
    expect(objects).toEqual(expect.arrayContaining([source.path, child.path]));
    await db.close();
  });

  it('isole deux workspaces : aucune suppression ni archivage d’un fichier étranger', async () => {
    const db = await prete();
    await db.exec(`set test.role='authenticated'; set test.uid='${USER}'; set test.editable_ws='${WS}';`);
    const foreign = await sourceComplete(db, WS2, USER2);
    const foreignChild = await prolongement(db, foreign.id, 1, WS2, USER2);
    const deniedDelete = await echec(db, `select public.studio_library_delete($1)`, [foreignChild.id]);
    expect(deniedDelete).toContain('file_not_found');
    const deniedArchive = await echec(db, `select public.studio_library_archive($1)`, [foreign.id]);
    expect(deniedArchive).toContain('file_not_found');
    const still = (await db.query<{ archived_at: string | null }>(
      `select archived_at from public.vyora_files where id=$1`, [foreign.id])).rows[0];
    expect(still.archived_at).toBeNull();
    expect(await compter(db, 'files')).toBe(2);
    expect(await compter(db, 'objects')).toBe(2);
    await db.close();
  });

  it('gère les suppressions concurrentes sans perte ni référence invalide', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role';`);
    const source = await sourceComplete(db);
    const child = await prolongement(db, source.id, 1);
    const [first, second] = await Promise.all([
      echec(db, `select public.studio_library_delete($1)`, [source.id]),
      echec(db, `select public.studio_library_delete($1)`, [source.id]),
    ]);
    expect(first).toContain('source_has_extensions:1');
    expect(second).toContain('source_has_extensions:1');
    expect(await compter(db, 'files')).toBe(2);
    expect(await compter(db, 'objects')).toBe(2);
    const [deleted, archived] = await Promise.all([
      echec(db, `select public.studio_library_delete($1)`, [source.id]),
      db.query<{ r: Record<string, unknown> }>(`select public.studio_library_archive($1) r`, [source.id]),
    ]);
    expect(deleted).toContain('source_has_extensions:1');
    expect(archived.rows[0].r.extension_count).toBe(1);
    const parent = (await db.query<{ archived_at: string | null }>(
      `select archived_at from public.vyora_files where id=$1`, [source.id])).rows[0];
    expect(parent.archived_at).toBeTruthy();
    const remaining = (await db.query<{ parent_file_id: string }>(
      `select parent_file_id from public.vyora_files where id=$1`, [child.id])).rows[0];
    expect(remaining.parent_file_id).toBe(source.id);

    const orphanSource = await sourceComplete(db);
    const results = await Promise.all([
      echec(db, `select public.studio_library_delete($1)`, [orphanSource.id]),
      echec(db, `select public.studio_library_delete($1)`, [orphanSource.id]),
    ]);
    expect(results.filter((r) => r === '')).toHaveLength(1);
    expect(results.filter((r) => r.includes('file_not_found'))).toHaveLength(1);
    const gone = (await db.query<{ n: number }>(
      `select count(*)::int n from public.vyora_files where id=$1`, [orphanSource.id])).rows[0].n;
    expect(gone).toBe(0);
    await db.close();
  });

  it('garantit l’intégrité parent-enfant : FK, trigger et extension active', async () => {
    const db = await prete();
    await db.exec(`set test.role='service_role';`);
    const source = await sourceComplete(db);
    const child = await prolongement(db, source.id, 1);
    const orphan = await echec(db,
      `insert into public.vyora_files(workspace_id,owner_id,original_name,storage_path,mime_type,extension,size_bytes,kind,origin,parent_file_id)
       values ($1,$2,'orphelin.mp4',$3,'video/mp4','mp4',1024,'video','extension',gen_random_uuid())`,
      [WS, USER, `${WS}/studio-results/${crypto.randomUUID()}.mp4`]);
    expect(orphan.toLowerCase()).toContain('foreign key');
    const direct = await echec(db, `delete from public.vyora_files where id=$1`, [source.id]);
    expect(direct).toContain('source_has_extensions:1');
    const parent = (await db.query<{ parent_file_id: string }>(
      `select parent_file_id from public.vyora_files where id=$1`, [child.id])).rows[0];
    expect(parent.parent_file_id).toBe(source.id);
    const constraint = (await db.query<{ convalidated: boolean }>(
      `select convalidated from pg_constraint where conname='vyora_files_parent_file_id_fkey'`)).rows[0];
    expect(constraint?.convalidated).toBe(true);

    const busySource = await sourceComplete(db);
    const job = await jobEnCours(db, busySource.id);
    const busy = await echec(db, `select public.studio_library_delete($1)`, [busySource.id]);
    expect(busy).toContain('source_extension_in_progress');
    expect((await db.query<{ n: number }>(`select count(*)::int n from public.vyora_files where id=$1`, [busySource.id])).rows[0].n).toBe(1);
    await db.query(`update saas_ugc.studio_runtime_jobs set status='failed' where id=$1`, [job]);
    const done = (await db.query<{ r: { storage_path: string } }>(
      `select public.studio_library_delete($1) r`, [busySource.id])).rows[0].r;
    expect(done.storage_path).toBe(busySource.path);
    expect(await compter(db, 'files')).toBe(2);
    await db.close();
  });
});

describe('bibliothèque médias — miniatures et fin d’enregistrement', () => {
  const handler = readFileSync('supabase/functions/studio-runtime/handler.ts', 'utf8');

  it('une image reçoit une miniature redimensionnée, avec repli sur l’origine', () => {
    expect(handler).toContain('async function signImage');
    expect(handler).toContain("resize:'cover'");
    expect(handler).toContain("else if(row.kind==='image')row.thumbnail_url=await signImage(row.storage_path)");
  });

  it('un résultat est enregistré avant que la tâche soit terminée', () => {
    const enregistrement = handler.indexOf("rpc('studio_library_register_result'");
    const fin = handler.indexOf("rpc('studio_runtime_finish'", enregistrement);
    expect(enregistrement).toBeGreaterThan(-1);
    expect(fin).toBeGreaterThan(enregistrement);
  });
});
