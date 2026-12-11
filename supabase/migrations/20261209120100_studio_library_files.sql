-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — BIBLIOTHÈQUE MÉDIAS (résultats de génération inclus)
--
-- Défaut corrigé : une génération réussie n'était enregistrée que dans
-- `saas_ugc.studio_runtime_jobs.outputs`. Aucune ligne `public.vyora_files`
-- n'était créée, donc la bibliothèque ne pouvait pas afficher la vidéo produite.
--
-- Ce que cette migration ajoute (additif, aucune réécriture de données) :
--   1. des colonnes de bibliothèque sur `public.vyora_files` : origine, tâche,
--      modèle, index de sortie, dimensions, durée, miniature, nom affiché ;
--   2. un garde-fou : l'origine et le lien vers la tâche sont immuables ;
--   3. `studio_library_register_result` : enregistre un résultat APRÈS
--      vérification de l'objet réel dans Storage (taille et chemin contrôlés) ;
--   4. `studio_library_list` : galerie paginée, filtrée, soumise à la RLS ;
--   5. `studio_library_reuse` : vérifie l'appartenance et le type avant
--      réutilisation dans une génération ;
--   6. `studio_library_delete` : suppression contrôlée, renvoie les chemins
--      Storage à effacer par l'appelant ;
--   7. `studio_library_orphans` : rapport en LECTURE SEULE des incohérences
--      entre la table et le bucket (aucune suppression automatique).
--
-- Ce que cette migration NE fait PAS :
--   * aucun nouveau bucket, aucune politique Storage modifiée (on réutilise
--     `ugc-assets` et ses quatre politiques `ugc_storage_*`) ;
--   * aucun fichier rendu public ;
--   * aucune suppression de données ;
--   * aucune activation de modèle.
--
-- Migration PRÉPARÉE, NON APPLIQUÉE en production.
-- -----------------------------------------------------------------------------

begin;

-- 1. Colonnes de bibliothèque (nullables, sauf `origin` qui a un défaut) --------
alter table public.vyora_files
  add column if not exists origin text not null default 'upload',
  add column if not exists job_id uuid,
  add column if not exists parent_file_id uuid,
  add column if not exists model_id uuid,
  add column if not exists output_index integer,
  add column if not exists width integer,
  add column if not exists height integer,
  add column if not exists duration_s numeric(10,3),
  add column if not exists codec text,
  add column if not exists thumbnail_path text,
  add column if not exists display_name text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'vyora_files_origin_check') then
    alter table public.vyora_files add constraint vyora_files_origin_check
      check (origin in ('upload', 'generation', 'extension', 'thumbnail'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vyora_files_output_index_check') then
    alter table public.vyora_files add constraint vyora_files_output_index_check
      check (output_index is null or output_index between 0 and 15);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vyora_files_dimensions_check') then
    alter table public.vyora_files add constraint vyora_files_dimensions_check
      check ((width is null or width > 0) and (height is null or height > 0));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'vyora_files_duration_check') then
    alter table public.vyora_files add constraint vyora_files_duration_check
      check (duration_s is null or (duration_s > 0 and duration_s <= 3600));
  end if;
  -- La miniature vit dans le MÊME bucket, sous le préfixe de l'entreprise :
  -- une ligne ne peut pas désigner l'objet d'une autre entreprise.
  if not exists (select 1 from pg_constraint where conname = 'vyora_files_thumbnail_path_check') then
    alter table public.vyora_files add constraint vyora_files_thumbnail_path_check
      check (
        thumbnail_path is null
        or (thumbnail_path like workspace_id::text || '/%'
            and thumbnail_path like '%/studio-thumbs/%')
      );
  end if;
end $$;

create index if not exists vyora_files_library_idx
  on public.vyora_files (workspace_id, origin, created_at desc);
create index if not exists vyora_files_job_idx
  on public.vyora_files (job_id) where job_id is not null;
create index if not exists vyora_files_parent_idx
  on public.vyora_files (parent_file_id) where parent_file_id is not null;

comment on column public.vyora_files.origin is
  'Provenance : upload (import), generation (Studio), extension (vidéo prolongée), thumbnail.';
comment on column public.vyora_files.job_id is
  'Tâche Studio qui a produit le fichier. Nul pour un import.';
comment on column public.vyora_files.parent_file_id is
  'Vidéo source d''une extension. Nul hors extension.';

-- 2. Garde-fou : l'origine et le lien vers la tâche ne se réécrivent pas --------
create or replace function ugc_private.studio_library_guard_origin()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.origin is distinct from old.origin
     or new.job_id is distinct from old.job_id
     or new.model_id is distinct from old.model_id
     or new.output_index is distinct from old.output_index
     or new.storage_path is distinct from old.storage_path
  then
    raise exception 'origine du fichier immuable (origine, tâche, modèle, index, chemin)'
      using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function ugc_private.studio_library_guard_origin() from public, anon, authenticated;

drop trigger if exists vyora_files_guard_origin on public.vyora_files;
create trigger vyora_files_guard_origin
  before update on public.vyora_files
  for each row execute function ugc_private.studio_library_guard_origin();

-- 3. Enregistrement d'un résultat de génération --------------------------------
-- Appelée par le moteur (`studio-runtime`) APRÈS le téléversement réussi.
-- Elle refuse un chemin hors de la tâche, un objet absent et une taille qui ne
-- correspond pas à l'objet réellement stocké : une génération ne peut pas être
-- déclarée terminée sur un fichier qui n'existe pas.
create or replace function public.studio_library_register_result(
  p_job_id uuid,
  p_index integer,
  p_path text,
  p_mime text,
  p_size bigint
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  j saas_ugc.studio_runtime_jobs%rowtype;
  v_size bigint;
  v_mime text;
  v_ext text;
  v_kind text;
  v_origin text;
  v_row public.vyora_files;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  if p_index is null or p_index < 0 or p_index > 15 then raise exception 'invalid_index'; end if;

  select * into j from saas_ugc.studio_runtime_jobs where id = p_job_id;
  if not found then raise exception 'job_not_found'; end if;
  if j.status not in ('processing', 'succeeded') then raise exception 'job_not_ready'; end if;

  if p_path is null
     or p_path not like j.workspace_id::text || '/studio-results/' || j.id::text || '/%'
     or p_path ~ '(^|/)\.\.(/|$)'
  then raise exception 'invalid_path'; end if;

  select (o.metadata->>'size')::bigint, o.metadata->>'mimetype'
    into v_size, v_mime
  from storage.objects o
  where o.bucket_id = 'ugc-assets' and o.name = p_path;

  if v_size is null then raise exception 'object_missing'; end if;
  if v_size <= 0 or v_size > 52428800 then raise exception 'object_size_invalid'; end if;
  if p_size is not null and p_size <> v_size then raise exception 'object_size_mismatch'; end if;

  v_mime := coalesce(v_mime, p_mime, 'application/octet-stream');
  v_ext := lower(regexp_replace(p_path, '^.*\.', ''));
  if v_ext !~ '^[a-z0-9]{1,8}$' then raise exception 'invalid_extension'; end if;
  v_kind := case
    when v_mime like 'image/%' then 'image'
    when v_mime like 'video/%' then 'video'
    when v_mime like 'audio/%' then 'audio'
    else 'other' end;
  v_origin := case when j.source_file_id is not null then 'extension' else 'generation' end;

  insert into public.vyora_files (
    workspace_id, owner_id, original_name, storage_path, mime_type, extension,
    size_bytes, kind, preview_kind, origin, job_id, parent_file_id, model_id, output_index
  ) values (
    j.workspace_id, j.user_id,
    'studio-' || left(j.id::text, 8) || '-' || (p_index + 1) || '.' || v_ext,
    p_path, v_mime, v_ext, v_size, v_kind,
    case v_kind when 'image' then 'image' when 'video' then 'video' else null end,
    v_origin, j.id, j.source_file_id, j.model_id, p_index
  )
  on conflict (storage_path) do update
    set job_id = excluded.job_id,
        model_id = excluded.model_id,
        output_index = excluded.output_index,
        origin = excluded.origin,
        parent_file_id = excluded.parent_file_id
  returning * into v_row;

  return to_jsonb(v_row);
end $$;
revoke all on function public.studio_library_register_result(uuid, integer, text, text, bigint) from public, anon, authenticated;
grant execute on function public.studio_library_register_result(uuid, integer, text, text, bigint) to service_role;

comment on function public.studio_library_register_result(uuid, integer, text, text, bigint) is
  'Enregistre un résultat de génération après vérification de l''objet réel dans Storage. Refuse un chemin hors tâche, un objet absent et une taille incohérente.';

-- 4. Galerie : la RLS de `vyora_files` fait foi (fonction invoker) --------------
create or replace function public.studio_library_list(
  p_kind text default null,
  p_origin text default null,
  p_project_id uuid default null,
  p_before timestamptz default null,
  p_limit integer default 30
)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc), '[]'::jsonb)
  from (
    select f.id, f.workspace_id, f.project_id, f.original_name, f.display_name,
           f.storage_path, f.thumbnail_path, f.mime_type, f.extension, f.size_bytes,
           f.kind, f.origin, f.job_id, f.parent_file_id, f.model_id, f.output_index,
           f.width, f.height, f.duration_s, f.created_at
    from public.vyora_files f
    where (p_kind is null or f.kind = p_kind)
      and (p_origin is null or f.origin = p_origin)
      and (p_project_id is null or f.project_id = p_project_id)
      and (p_before is null or f.created_at < p_before)
    order by f.created_at desc
    limit least(coalesce(p_limit, 30), 100)
  ) f
$$;
revoke all on function public.studio_library_list(text, text, uuid, timestamptz, integer) from public, anon;
grant execute on function public.studio_library_list(text, text, uuid, timestamptz, integer) to authenticated, service_role;

-- 5. Réutilisation : appartenance et type vérifiés avant tout devis -------------
create or replace function public.studio_library_reuse(p_file_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'file_id', f.id,
    'workspace_id', f.workspace_id,
    'storage_path', f.storage_path,
    'mime_type', f.mime_type,
    'kind', f.kind,
    'size_bytes', f.size_bytes,
    'original_name', f.original_name
  )
  from public.vyora_files f
  where f.id = p_file_id
    and f.kind in ('image', 'video', 'audio')
$$;
revoke all on function public.studio_library_reuse(uuid) from public, anon;
grant execute on function public.studio_library_reuse(uuid) to authenticated, service_role;

-- 6. Suppression : la ligne d'abord, l'objet ensuite (comme `src/files/api.ts`)
--    La fonction renvoie les chemins à effacer ; l'appelant supprime les objets.
--    Si l'effacement échoue, la ligne est déjà partie : l'objet devient orphelin
--    et `studio_library_orphans` le signale. On préfère un orphelin à une
--    vignette cassée affichée comme valide.
create or replace function public.studio_library_delete(p_file_id uuid)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v_path text; v_thumb text;
begin
  delete from public.vyora_files where id = p_file_id
  returning storage_path, thumbnail_path into v_path, v_thumb;
  if v_path is null then raise exception 'file_not_found'; end if;
  return jsonb_build_object('storage_path', v_path, 'thumbnail_path', v_thumb);
end $$;
revoke all on function public.studio_library_delete(uuid) from public, anon;
grant execute on function public.studio_library_delete(uuid) to authenticated, service_role;

-- 7. Rapport d'incohérences — LECTURE SEULE, aucune suppression -----------------
create or replace function public.studio_library_orphans(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  return jsonb_build_object(
    'rows_without_object', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'path', f.storage_path, 'created_at', f.created_at))
      from public.vyora_files f
      where not exists (
        select 1 from storage.objects o
        where o.bucket_id = 'ugc-assets' and o.name = f.storage_path
      )
    ), '[]'::jsonb),
    'objects_without_row', coalesce((
      select jsonb_agg(jsonb_build_object('path', o.name, 'size', (o.metadata->>'size')::bigint, 'created_at', o.created_at))
      from storage.objects o
      where o.bucket_id = 'ugc-assets'
        and o.name like '%/studio-results/%'
        and o.created_at < now() - make_interval(days => greatest(coalesce(p_days, 7), 1))
        and not exists (select 1 from public.vyora_files f where f.storage_path = o.name)
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.studio_library_orphans(integer) from public, anon, authenticated;
grant execute on function public.studio_library_orphans(integer) to service_role;

notify pgrst, 'reload schema';

commit;
