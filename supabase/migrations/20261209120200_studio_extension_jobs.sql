-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — EXTENSION VIDÉO (prolonger une vidéo existante)
--
-- Principe : une extension n'est PAS une génération vidéo indépendante. C'est
-- une tâche qui part d'un fichier vidéo de la bibliothèque, avec son propre
-- devis, sa propre réservation de crédits et son propre résultat relié à la
-- vidéo source.
--
-- Ce que cette migration ajoute (additif) :
--   1. des colonnes d'extension sur `saas_ugc.studio_runtime_jobs` ;
--   2. `saas_ugc.studio_extension_capabilities` : preuve, modèle par modèle,
--      que la fiche accepte réellement une vidéo d'entrée et un contrôle de
--      durée ou de prompt. Aucune activation n'est décidée ici ;
--   3. `studio_extension_capability_save` : enregistre une preuve observée
--      (service_role uniquement) ;
--   4. `studio_extension_candidates` : liste les modèles dont la capacité est
--      prouvée, avec leur tarif runtime — lecture seule ;
--   5. `studio_extension_prepare` : vérifie le fichier source (appartenance,
--      type vidéo) et la capacité du modèle avant tout devis ;
--   6. `studio_extension_start` : réutilise `studio_runtime_start` (un seul
--      moteur, une seule réservation) puis relie la tâche à sa vidéo source.
--
-- Ce que cette migration NE fait PAS :
--   * aucun modèle activé, aucun crédit modifié, aucun prix modifié ;
--   * aucune seconde réservation : les crédits sont réservés par
--     `studio_runtime_start`, comme pour toute génération ;
--   * aucune donnée supprimée.
--
-- Migration PRÉPARÉE, NON APPLIQUÉE en production.
-- -----------------------------------------------------------------------------

begin;

-- 1. Colonnes d'extension sur la tâche ------------------------------------------
alter table saas_ugc.studio_runtime_jobs
  add column if not exists parent_job_id uuid,
  add column if not exists source_file_id uuid,
  add column if not exists extension_seconds integer,
  add column if not exists extension_kind text;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'studio_runtime_jobs_extension_kind_check') then
    alter table saas_ugc.studio_runtime_jobs add constraint studio_runtime_jobs_extension_kind_check
      check (extension_kind is null or extension_kind in ('continuation', 'scene_supplementaire', 'reprise_derniere_image'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studio_runtime_jobs_extension_seconds_check') then
    alter table saas_ugc.studio_runtime_jobs add constraint studio_runtime_jobs_extension_seconds_check
      check (extension_seconds is null or extension_seconds between 1 and 360);
  end if;
end $$;

create index if not exists studio_runtime_jobs_parent_idx
  on saas_ugc.studio_runtime_jobs (parent_job_id) where parent_job_id is not null;
create index if not exists studio_runtime_jobs_source_file_idx
  on saas_ugc.studio_runtime_jobs (source_file_id) where source_file_id is not null;

comment on column saas_ugc.studio_runtime_jobs.parent_job_id is
  'Tâche qui a produit la vidéo source, quand elle vient du Studio.';
comment on column saas_ugc.studio_runtime_jobs.source_file_id is
  'Fichier vidéo de la bibliothèque utilisé comme entrée d''extension.';

-- 2. Capacités d'extension prouvées, modèle par modèle --------------------------
create table if not exists saas_ugc.studio_extension_capabilities (
  model_id uuid primary key references saas_ugc.studio_ai_models(id) on delete cascade,
  extension_kind text not null,
  video_fields text[] not null,
  prompt_field text,
  duration_field text,
  last_frame_fields text[] not null default '{}',
  evidence jsonb not null default '{}'::jsonb,
  observed_at timestamptz not null default now(),
  constraint studio_extension_capabilities_kind_check
    check (extension_kind in ('continuation', 'scene_supplementaire', 'reprise_derniere_image')),
  constraint studio_extension_capabilities_video_fields_check
    check (array_length(video_fields, 1) between 1 and 8)
);

comment on table saas_ugc.studio_extension_capabilities is
  'Preuve qu''un modèle accepte une vidéo d''entrée et permet de la prolonger. Remplie par observation de la fiche publique ; ne vaut pas activation.';

-- 3. Enregistrement d'une preuve (service_role) --------------------------------
create or replace function public.studio_extension_capability_save(
  p_model_id uuid,
  p_extension_kind text,
  p_video_fields text[],
  p_prompt_field text default null,
  p_duration_field text default null,
  p_last_frame_fields text[] default '{}',
  p_evidence jsonb default '{}'::jsonb
)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  if p_extension_kind not in ('continuation', 'scene_supplementaire', 'reprise_derniere_image') then
    raise exception 'invalid_extension_kind';
  end if;
  if p_video_fields is null or array_length(p_video_fields, 1) is null then
    raise exception 'video_fields_required';
  end if;
  if not exists (select 1 from saas_ugc.studio_ai_models where id = p_model_id) then
    raise exception 'model_not_found';
  end if;

  insert into saas_ugc.studio_extension_capabilities
    (model_id, extension_kind, video_fields, prompt_field, duration_field, last_frame_fields, evidence, observed_at)
  values
    (p_model_id, p_extension_kind, p_video_fields, p_prompt_field, p_duration_field,
     coalesce(p_last_frame_fields, '{}'), coalesce(p_evidence, '{}'::jsonb), now())
  on conflict (model_id) do update
    set extension_kind = excluded.extension_kind,
        video_fields = excluded.video_fields,
        prompt_field = excluded.prompt_field,
        duration_field = excluded.duration_field,
        last_frame_fields = excluded.last_frame_fields,
        evidence = excluded.evidence,
        observed_at = excluded.observed_at;

  return true;
end $$;
revoke all on function public.studio_extension_capability_save(uuid, text, text[], text, text, text[], jsonb) from public, anon, authenticated;
grant execute on function public.studio_extension_capability_save(uuid, text, text[], text, text, text[], jsonb) to service_role;

-- 4. Modèles d'extension proposables (lecture seule) ---------------------------
create or replace function public.studio_extension_candidates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  perform ugc_private.reelora_assert_active();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'model_id', m.id,
      'provider_model_id', m.provider_model_id,
      'display_name', m.display_name,
      'category', m.category,
      'extension_kind', cap.extension_kind,
      'video_fields', cap.video_fields,
      'prompt_field', cap.prompt_field,
      'duration_field', cap.duration_field,
      'last_frame_fields', cap.last_frame_fields,
      'credits', c.credits,
      'enabled', coalesce(c.enabled, false),
      'access_confirmed', m.account_access = 'available',
      'observed_at', cap.observed_at
    ) order by m.display_name)
    from saas_ugc.studio_extension_capabilities cap
    join saas_ugc.studio_ai_models m on m.id = cap.model_id
    left join saas_ugc.studio_runtime_configs c on c.model_id = m.id
    -- Une capacité DÉMONTRÉE ne suffit pas : le modèle doit aussi être activé,
    -- vérifié et accessible. Sinon l'écran proposerait un modèle qui ne peut pas
    -- démarrer, ce qui revient à publier une capacité non utilisable.
    where m.public_catalog_present and m.provider_enabled is true and m.coming_soon is not true
      and m.account_access = 'available'
      and coalesce(c.enabled, false)
      and c.verified_at is not null
      and c.verified_hash is not distinct from ugc_private.studio_spec_hash(m.id)
  ), '[]'::jsonb);
end $$;
revoke all on function public.studio_extension_candidates() from public, anon;
grant execute on function public.studio_extension_candidates() to authenticated, service_role;

-- 5. Préparation d'un devis d'extension ----------------------------------------
-- Vérifie, AVANT tout appel fournisseur : le fichier existe, il appartient à
-- l'utilisateur, c'est une VIDÉO, et le modèle a une capacité d'extension
-- prouvée. Renvoie les champs à remplir pour construire le devis.
create or replace function public.studio_extension_prepare(
  p_source_file_id uuid,
  p_model_id uuid
)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  f public.vyora_files%rowtype;
  cap saas_ugc.studio_extension_capabilities%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
begin
  perform ugc_private.reelora_assert_active();

  select * into f from public.vyora_files where id = p_source_file_id;
  if not found then raise exception 'file_not_found'; end if;
  if f.owner_id <> uid and not ugc_private.can_edit_workspace(f.workspace_id) then
    raise exception 'file_forbidden';
  end if;
  if f.kind <> 'video' or f.mime_type not like 'video/%' then
    raise exception 'source_not_video';
  end if;

  select * into cap from saas_ugc.studio_extension_capabilities where model_id = p_model_id;
  if not found then raise exception 'extension_not_supported'; end if;

  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  if not found or not c.enabled or c.credits is null or c.verified_at is null
     or c.verified_hash is distinct from ugc_private.studio_spec_hash(p_model_id)
  then raise exception 'model_unavailable'; end if;

  return jsonb_build_object(
    'file_id', f.id,
    'workspace_id', f.workspace_id,
    'storage_path', f.storage_path,
    'mime_type', f.mime_type,
    'size_bytes', f.size_bytes,
    'duration_s', f.duration_s,
    'job_id', f.job_id,
    'extension_kind', cap.extension_kind,
    'video_fields', cap.video_fields,
    'prompt_field', cap.prompt_field,
    'duration_field', cap.duration_field,
    'last_frame_fields', cap.last_frame_fields,
    'credits', c.credits,
    'max_extension_seconds', 360
  );
end $$;
revoke all on function public.studio_extension_prepare(uuid, uuid) from public, anon;
grant execute on function public.studio_extension_prepare(uuid, uuid) to authenticated, service_role;

-- 6. Démarrage d'une extension : un seul moteur, une seule réservation ----------
-- `studio_runtime_start` fait le contrôle de solde, la réservation et la limite
-- de concurrence. On ajoute seulement le lien vers la vidéo source, dans la
-- même transaction : une extension ne peut pas exister sans sa source.
create or replace function public.studio_extension_start(
  p_quote_id uuid,
  p_request_key uuid,
  p_source_file_id uuid,
  p_extension_seconds integer default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  started jsonb;
  jid uuid;
  f public.vyora_files%rowtype;
  cap saas_ugc.studio_extension_capabilities%rowtype;
  q saas_ugc.studio_runtime_quotes%rowtype;
begin
  if p_extension_seconds is not null and (p_extension_seconds < 1 or p_extension_seconds > 360) then
    raise exception 'invalid_extension_seconds';
  end if;

  select * into f from public.vyora_files where id = p_source_file_id;
  if not found then raise exception 'file_not_found'; end if;
  if f.owner_id <> uid and not ugc_private.can_edit_workspace(f.workspace_id) then
    raise exception 'file_forbidden';
  end if;
  if f.kind <> 'video' or f.mime_type not like 'video/%' then
    raise exception 'source_not_video';
  end if;

  select * into q from saas_ugc.studio_runtime_quotes where id = p_quote_id and user_id = uid;
  if not found then raise exception 'quote_expired'; end if;
  select * into cap from saas_ugc.studio_extension_capabilities where model_id = q.model_id;
  if not found then raise exception 'extension_not_supported'; end if;

  started := public.studio_runtime_start(p_quote_id, p_request_key);
  jid := (started->>'id')::uuid;

  if coalesce((started->>'new')::boolean, false) then
    update saas_ugc.studio_runtime_jobs
       set source_file_id = f.id,
           parent_job_id = f.job_id,
           extension_seconds = p_extension_seconds,
           extension_kind = cap.extension_kind,
           updated_at = now()
     where id = jid and user_id = uid;
  end if;

  return started;
end $$;
revoke all on function public.studio_extension_start(uuid, uuid, uuid, integer) from public, anon;
grant execute on function public.studio_extension_start(uuid, uuid, uuid, integer) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
