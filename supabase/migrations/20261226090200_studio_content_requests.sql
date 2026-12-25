-- SORAHNEX Studio ↔ Business Grow — demandes de contenu sécurisées.
--
-- Communication technique entre les deux espaces, sans navigation fusionnée.
-- Un utilisateur authentifié crée une demande de contenu depuis Business Grow
-- (ou depuis Studio), la consulte, la traite dans Studio puis rattache une
-- tâche de génération et des fichiers autorisés. Chaque requête est limitée
-- aux lignes dont `user_id = auth.uid()`.
--
-- Aucune génération, aucun débit et aucune dépense fournisseur ne sont
-- déclenchés par ces fonctions. Les identifiants de tâche et de fichiers sont
-- vérifiés comme appartenant au même utilisateur avant tout rattachement.

begin;

create table if not exists saas_ugc.studio_content_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workspace_id uuid not null,
  source text not null check (source in ('business_grow', 'studio')),
  brief jsonb not null check (jsonb_typeof(brief) = 'object'),
  status text not null default 'submitted'
    check (status in ('submitted', 'accepted', 'in_progress', 'completed', 'cancelled')),
  linked_job_id uuid,
  linked_file_ids uuid[] not null default '{}',
  note text check (note is null or length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists studio_content_requests_user_created
  on saas_ugc.studio_content_requests (user_id, created_at desc);

alter table saas_ugc.studio_content_requests enable row level security;
revoke all on table saas_ugc.studio_content_requests from public, anon, authenticated;

-- Projection d'une demande avec l'état de la tâche Studio liée (même owner).
create or replace function ugc_private.studio_content_request_payload(p_id uuid, p_uid uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select to_jsonb(r)
    || jsonb_build_object(
         'linked_job_status', j.status,
         'linked_outputs', coalesce(j.outputs, '[]'::jsonb)
       )
  from saas_ugc.studio_content_requests r
  left join saas_ugc.studio_runtime_jobs j
    on j.id = r.linked_job_id and j.user_id = p_uid
  where r.id = p_id and r.user_id = p_uid;
$$;
revoke all on function ugc_private.studio_content_request_payload(uuid, uuid) from public, anon, authenticated;

create or replace function public.studio_content_request_create(p_source text, p_brief jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_ws uuid;
  v_id uuid;
  v_brief jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_source is null or p_source not in ('business_grow', 'studio') then
    raise exception 'invalid_source';
  end if;
  if p_brief is null or jsonb_typeof(p_brief) <> 'object' or pg_column_size(p_brief) > 32768 then
    raise exception 'invalid_brief';
  end if;
  -- Une demande de contenu ne consomme jamais de crédits, quoi que contienne le brief.
  v_brief := p_brief || jsonb_build_object('consumesStudioCredits', false);
  v_ws := saas_ugc.ugc_ensure_my_workspace();
  insert into saas_ugc.studio_content_requests (user_id, workspace_id, source, brief)
  values (v_uid, v_ws, p_source, v_brief)
  returning id into v_id;
  return ugc_private.studio_content_request_payload(v_id, v_uid);
end $$;
revoke all on function public.studio_content_request_create(text, jsonb) from public, anon;
grant execute on function public.studio_content_request_create(text, jsonb) to authenticated, service_role;

create or replace function public.studio_content_request_list(p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'invalid_limit'; end if;
  return jsonb_build_object(
    'requests',
    coalesce((
      select jsonb_agg(ugc_private.studio_content_request_payload(r.id, v_uid) order by r.created_at desc)
      from (
        select id, created_at from saas_ugc.studio_content_requests
        where user_id = v_uid
        order by created_at desc
        limit p_limit
      ) r
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.studio_content_request_list(integer) from public, anon;
grant execute on function public.studio_content_request_list(integer) to authenticated, service_role;

create or replace function public.studio_content_request_update(
  p_request_id uuid,
  p_status text,
  p_job_id uuid default null,
  p_file_ids uuid[] default null,
  p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_request saas_ugc.studio_content_requests%rowtype;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if p_request_id is null then raise exception 'request_not_found'; end if;
  if p_status is null or p_status not in ('submitted', 'accepted', 'in_progress', 'completed', 'cancelled') then
    raise exception 'invalid_status';
  end if;
  if p_note is not null and length(p_note) > 500 then raise exception 'note_too_long'; end if;

  select * into v_request
    from saas_ugc.studio_content_requests
   where id = p_request_id and user_id = v_uid
   for update;
  if not found then raise exception 'request_not_found'; end if;

  if p_status is distinct from v_request.status then
    if not (
      (v_request.status = 'submitted' and p_status in ('accepted', 'cancelled'))
      or (v_request.status = 'accepted' and p_status in ('in_progress', 'completed', 'cancelled'))
      or (v_request.status = 'in_progress' and p_status in ('completed', 'cancelled'))
    ) then
      raise exception 'invalid_status_transition';
    end if;
  end if;

  if p_job_id is not null then
    if not exists (
      select 1 from saas_ugc.studio_runtime_jobs
       where id = p_job_id and user_id = v_uid
    ) then
      raise exception 'job_not_owned';
    end if;
  end if;

  if p_file_ids is not null then
    if cardinality(p_file_ids) > 20 then raise exception 'too_many_files'; end if;
    if exists (
      select 1 from unnest(p_file_ids) as f(id)
       where f.id is null
          or not exists (
            select 1 from public.vyora_files vf
             where vf.id = f.id and vf.owner_id = v_uid
          )
    ) then
      raise exception 'file_not_owned';
    end if;
  end if;

  update saas_ugc.studio_content_requests
     set status = p_status,
         linked_job_id = coalesce(p_job_id, linked_job_id),
         linked_file_ids = coalesce(p_file_ids, linked_file_ids),
         note = coalesce(p_note, note),
         updated_at = now()
   where id = p_request_id and user_id = v_uid;

  return ugc_private.studio_content_request_payload(p_request_id, v_uid);
end $$;
revoke all on function public.studio_content_request_update(uuid, text, uuid, uuid[], text) from public, anon;
grant execute on function public.studio_content_request_update(uuid, text, uuid, uuid[], text) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
