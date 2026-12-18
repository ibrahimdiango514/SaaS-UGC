-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — BIBLIOTHÈQUE : archivage des sources et intégrité Extend
--
-- Problème corrigé : supprimer une vidéo source ayant des prolongements
-- laissait les prolongements avec un `parent_file_id` pointant vers une ligne
-- supprimée. La source ne doit jamais disparaître physiquement tant que des
-- prolongements existent.
--
-- Ce que cette migration ajoute (additif, aucune donnée supprimée) :
--   1. `archived_at` / `archived_by` : archivage logique de la source ;
--   2. une clé étrangère `parent_file_id -> vyora_files(id) ON DELETE RESTRICT`
--      (les anciennes références orphelines éventuelles ne bloquent pas la
--      migration : la contrainte reste NOT VALID dans ce cas, mais protège
--      toutes les nouvelles opérations ; en production il n'y a aucun orphelin,
--      la contrainte est donc validée) ;
--   3. un trigger BEFORE DELETE qui refuse toute suppression d'une source ayant
--      des prolongements ou une tâche d'extension active ;
--   4. `studio_library_list` : masque les sources archivées et expose
--      `extension_count` (nombre de prolongements liés) ;
--   5. `studio_library_reuse` : refuse une source archivée ;
--   6. `studio_library_delete` : vérifie l'appartenance, verrouille la ligne,
--      refuse une source avec prolongements (`source_has_extensions:N`) ;
--   7. `studio_library_archive` : archivage logique contrôlé, sans toucher aux
--      médias ni aux prolongements.
--
-- Aucune politique RLS n'est affaiblie. Les fonctions `delete` et `archive`
-- sont `SECURITY DEFINER` (elles doivent verrouiller la ligne et vérifier les
-- tâches liées), avec `search_path = ''` et contrôle explicite : le rôle
-- `service_role` reste autorisé pour les traitements internes, tout autre
-- appelant doit être le propriétaire du fichier ou un éditeur de son workspace.
-- Un fichier d'un autre workspace répond `file_not_found`, sans fuite.
-- -----------------------------------------------------------------------------

begin;

-- 1. Archivage logique ---------------------------------------------------------
alter table public.vyora_files
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid;

comment on column public.vyora_files.archived_at is
  'Date d''archivage logique. Nul = média actif visible dans la bibliothèque.';
comment on column public.vyora_files.archived_by is
  'Utilisateur qui a archivé le média.';

-- 2. Intégrité parent/enfant ---------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'vyora_files_parent_file_id_fkey'
  ) then
    alter table public.vyora_files
      add constraint vyora_files_parent_file_id_fkey
      foreign key (parent_file_id) references public.vyora_files(id) on delete restrict
      not valid;
  end if;
  if exists (
    select 1 from pg_constraint
    where conname = 'vyora_files_parent_file_id_fkey' and not convalidated
  ) and not exists (
    select 1 from public.vyora_files c
    where c.parent_file_id is not null
      and not exists (select 1 from public.vyora_files p where p.id = c.parent_file_id)
  ) then
    alter table public.vyora_files validate constraint vyora_files_parent_file_id_fkey;
  end if;
end $$;

-- 3. Garde-fou de suppression (s'applique même hors RPC) -----------------------
create or replace function ugc_private.studio_library_guard_source_delete()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_children integer;
begin
  select count(*)::int into v_children
  from public.vyora_files where parent_file_id = old.id;
  if v_children > 0 then
    raise exception 'source_has_extensions:%', v_children;
  end if;
  if exists (
    select 1 from saas_ugc.studio_runtime_jobs
    where source_file_id = old.id
      and status in ('submitting', 'processing', 'uncertain')
  ) then
    raise exception 'source_extension_in_progress';
  end if;
  return old;
end $$;
revoke all on function ugc_private.studio_library_guard_source_delete() from public, anon, authenticated;

drop trigger if exists vyora_files_guard_source_delete on public.vyora_files;
create trigger vyora_files_guard_source_delete
  before delete on public.vyora_files
  for each row execute function ugc_private.studio_library_guard_source_delete();

-- 4. Galerie : sources actives, nombre de prolongements exposé -----------------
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
           f.width, f.height, f.duration_s, f.created_at,
           (select count(*)::int from public.vyora_files c where c.parent_file_id = f.id) as extension_count
    from public.vyora_files f
    where f.archived_at is null
      and (p_kind is null or f.kind = p_kind)
      and (p_origin is null or f.origin = p_origin)
      and (p_project_id is null or f.project_id = p_project_id)
      and (p_before is null or f.created_at < p_before)
    order by f.created_at desc
    limit least(coalesce(p_limit, 30), 100)
  ) f
$$;
revoke all on function public.studio_library_list(text, text, uuid, timestamptz, integer) from public, anon;
grant execute on function public.studio_library_list(text, text, uuid, timestamptz, integer) to authenticated, service_role;

-- 5. Réutilisation : une source archivée n'est plus proposée -------------------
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
    and f.archived_at is null
    and f.kind in ('image', 'video', 'audio')
$$;
revoke all on function public.studio_library_reuse(uuid) from public, anon;
grant execute on function public.studio_library_reuse(uuid) to authenticated, service_role;

-- 6. Suppression : jamais une source avec prolongements ------------------------
create or replace function public.studio_library_delete(p_file_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.vyora_files%rowtype;
  v_children integer;
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_row from public.vyora_files where id = p_file_id for update;
  if not found then raise exception 'file_not_found'; end if;
  if auth.role() is distinct from 'service_role'
     and v_row.owner_id <> auth.uid()
     and not ugc_private.can_edit_workspace(v_row.workspace_id) then
    raise exception 'file_not_found';
  end if;
  select count(*)::int into v_children
  from public.vyora_files c where c.parent_file_id = v_row.id;
  if v_children > 0 then
    raise exception 'source_has_extensions:%', v_children;
  end if;
  begin
    delete from public.vyora_files where id = v_row.id;
  exception when foreign_key_violation then
    raise exception 'source_has_extensions';
  end;
  return jsonb_build_object('storage_path', v_row.storage_path, 'thumbnail_path', v_row.thumbnail_path);
end $$;
revoke all on function public.studio_library_delete(uuid) from public, anon;
grant execute on function public.studio_library_delete(uuid) to authenticated, service_role;

-- 7. Archivage logique d'une source --------------------------------------------
create or replace function public.studio_library_archive(p_file_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_row public.vyora_files%rowtype;
  v_children integer;
  v_archived timestamptz;
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  select * into v_row from public.vyora_files where id = p_file_id for update;
  if not found then raise exception 'file_not_found'; end if;
  if auth.role() is distinct from 'service_role'
     and v_row.owner_id <> auth.uid()
     and not ugc_private.can_edit_workspace(v_row.workspace_id) then
    raise exception 'file_not_found';
  end if;
  if v_row.archived_at is not null then
    raise exception 'already_archived';
  end if;
  select count(*)::int into v_children
  from public.vyora_files c where c.parent_file_id = v_row.id;
  update public.vyora_files
     set archived_at = now(), archived_by = auth.uid()
   where id = v_row.id
  returning archived_at into v_archived;
  return jsonb_build_object(
    'file_id', v_row.id,
    'workspace_id', v_row.workspace_id,
    'archived_at', v_archived,
    'extension_count', v_children
  );
end $$;
revoke all on function public.studio_library_archive(uuid) from public, anon;
grant execute on function public.studio_library_archive(uuid) to authenticated, service_role;

comment on function public.studio_library_archive(uuid) is
  'Archive logiquement un média (archived_at) sans supprimer son objet Storage ni ses prolongements.';
comment on function public.studio_library_delete(uuid) is
  'Supprime un média sans prolongement ; refuse une source qui possède des prolongements ou une extension active.';

notify pgrst, 'reload schema';

commit;
