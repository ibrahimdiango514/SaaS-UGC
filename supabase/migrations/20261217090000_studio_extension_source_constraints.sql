-- Contraintes de source et bornes de durée pour les modèles Extend.
-- Les bornes viennent du schéma MuAPI (minValue/maxValue ou enum) ; les
-- contraintes de source viennent uniquement des descriptions déclarées :
--   flux-3-video-extend / draft : vidéo < 50 Mo et < 15 s
--   happywan-extend / happywan-prime-extend : MP4 ou MOV

alter table saas_ugc.studio_extension_capabilities
  add column if not exists min_extension_seconds integer not null default 1,
  add column if not exists max_extension_seconds integer not null default 360,
  add column if not exists source_max_bytes bigint,
  add column if not exists source_max_seconds numeric,
  add column if not exists source_mime_types text[];

create or replace function ugc_private.studio_extension_bounds(p_schema jsonb, p_field text)
returns jsonb
language sql
immutable
set search_path to ''
as $function$
with def as (
  select coalesce(p_schema->'schemas'->'input_data'->'properties'->p_field, '{}'::jsonb) d
  where p_field is not null
), raw as (
  select
    (select min(x::numeric) from jsonb_array_elements_text(coalesce((select d->'enum' from def), '[]'::jsonb)) x where x ~ '^[0-9]+(\.[0-9]+)?$') enum_min,
    (select max(x::numeric) from jsonb_array_elements_text(coalesce((select d->'enum' from def), '[]'::jsonb)) x where x ~ '^[0-9]+(\.[0-9]+)?$') enum_max,
    (select max(x::numeric) from (values ((select d->>'minValue' from def)), ((select d->>'minimum' from def))) v(x) where x ~ '^[0-9]+(\.[0-9]+)?$') bound_min,
    (select min(x::numeric) from (values ((select d->>'maxValue' from def)), ((select d->>'maximum' from def))) v(x) where x ~ '^[0-9]+(\.[0-9]+)?$') bound_max
)
select jsonb_build_object(
  'min', least(360, greatest(1, coalesce(bound_min, enum_min, 1)))::int,
  'max', least(360, greatest(1, coalesce(bound_max, enum_max, 360)))::int)
from raw;
$function$;

create or replace function ugc_private.studio_extension_capability_defaults()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare v_schema jsonb; v_desc text; v_first text; v_bounds jsonb;
begin
  select input_schema into v_schema from saas_ugc.studio_ai_models where id = NEW.model_id;
  if NEW.duration_field is not null then
    v_bounds := ugc_private.studio_extension_bounds(v_schema, NEW.duration_field);
    NEW.min_extension_seconds := least(360, greatest(1, coalesce((v_bounds->>'min')::int, 1)));
    NEW.max_extension_seconds := least(360, greatest(1, coalesce((v_bounds->>'max')::int, 360)));
  else
    NEW.min_extension_seconds := 1;
    NEW.max_extension_seconds := 360;
  end if;
  NEW.source_max_bytes := null;
  NEW.source_max_seconds := null;
  NEW.source_mime_types := null;
  if coalesce(array_length(NEW.video_fields, 1), 0) > 0 then
    v_first := NEW.video_fields[1];
    select p.value->>'description' into v_desc
      from jsonb_each(coalesce(v_schema->'schemas'->'input_data'->'properties', '{}'::jsonb)) p(key, value)
     where p.key = v_first limit 1;
    if v_desc is not null then
      if v_desc ~* 'under\s+([0-9]+)\s*MB' then
        NEW.source_max_bytes := (regexp_match(v_desc, 'under\s+([0-9]+)\s*MB', 'i'))[1]::bigint * 1024 * 1024;
      end if;
      if v_desc ~* 'under\s+([0-9]+)\s*(seconds|second|s)\M' then
        NEW.source_max_seconds := (regexp_match(v_desc, 'under\s+([0-9]+)\s*(seconds|second|s)\M', 'i'))[1]::numeric;
      end if;
      if v_desc ~* '\mMP4\M' and v_desc ~* '\mMOV\M' then
        NEW.source_mime_types := array['video/mp4', 'video/quicktime'];
      end if;
    end if;
  end if;
  return NEW;
end $function$;

drop trigger if exists studio_extension_capability_defaults on saas_ugc.studio_extension_capabilities;
create trigger studio_extension_capability_defaults
  before insert or update on saas_ugc.studio_extension_capabilities
  for each row execute function ugc_private.studio_extension_capability_defaults();

update saas_ugc.studio_extension_capabilities set observed_at = observed_at;

create or replace function public.studio_extension_candidates(p_source_file_id uuid DEFAULT NULL::uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); v_request_id text; v_parent_model text;
  v_size bigint; v_duration numeric; v_mime text; v_found boolean := false;
begin
  perform ugc_private.reelora_assert_active();
  if p_source_file_id is not null then
    select f.size_bytes, f.duration_s, f.mime_type into v_size, v_duration, v_mime
      from public.vyora_files f
     where f.id = p_source_file_id
       and (f.owner_id = v_uid or ugc_private.can_edit_workspace(f.workspace_id));
    if not found then raise exception 'file_forbidden'; end if;
    v_found := true;
    select j.provider_id, pm.provider_model_id into v_request_id, v_parent_model
      from public.vyora_files f
      left join saas_ugc.studio_runtime_jobs j on j.id = f.job_id
      left join saas_ugc.studio_ai_models pm on pm.id = j.model_id
     where f.id = p_source_file_id;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'model_id', m.id, 'provider_model_id', m.provider_model_id, 'display_name', m.display_name,
      'category', m.category, 'extension_kind', cap.extension_kind, 'video_fields', cap.video_fields,
      'prompt_field', cap.prompt_field, 'duration_field', cap.duration_field, 'request_field', cap.request_field,
      'last_frame_fields', cap.last_frame_fields, 'credits', c.credits, 'enabled', coalesce(c.enabled, false),
      'access_confirmed', m.account_access = 'available',
      'source_ready', case
        when cap.request_field is not null then case when not v_found then false
          else coalesce(v_request_id is not null and v_parent_model like 'seedance-2%' and v_parent_model not like 'seedance-2.5%', false) end
        when not v_found then true
        when cap.source_max_bytes is not null and coalesce(v_size, 0) > cap.source_max_bytes then false
        when cap.source_max_seconds is not null and v_duration is null then false
        when cap.source_max_seconds is not null and v_duration >= cap.source_max_seconds then false
        when cap.source_mime_types is not null and not (v_mime = any(cap.source_mime_types)) then false
        else true end,
      'request_reason', case when cap.request_field is null then null
        when not v_found then 'source_video_required'
        when v_request_id is null then 'no_seedance_request'
        when v_parent_model not like 'seedance-2%' or v_parent_model like 'seedance-2.5%' then 'not_seedance_2'
        else null end,
      'source_reason', case
        when cap.request_field is not null then null
        when not v_found then null
        when cap.source_max_bytes is not null and coalesce(v_size, 0) > cap.source_max_bytes then 'source_too_large'
        when cap.source_max_seconds is not null and v_duration is null then 'source_duration_unknown'
        when cap.source_max_seconds is not null and v_duration >= cap.source_max_seconds then 'source_too_long'
        when cap.source_mime_types is not null and not (v_mime = any(cap.source_mime_types)) then 'source_format_unsupported'
        else null end,
      'min_extension_seconds', case when cap.duration_field is null then null else coalesce(cap.min_extension_seconds, 1) end,
      'max_extension_seconds', case when cap.duration_field is null then null else coalesce(cap.max_extension_seconds, 360) end,
      'source_max_bytes', cap.source_max_bytes, 'source_max_seconds', cap.source_max_seconds,
      'source_mime_types', cap.source_mime_types,
      'observed_at', cap.observed_at) order by m.display_name)
    from saas_ugc.studio_extension_capabilities cap
    join saas_ugc.studio_ai_models m on m.id = cap.model_id
    join saas_ugc.studio_runtime_configs c on c.model_id = m.id
    join saas_ugc.studio_commercial_models cm on cm.model_id = m.id
    where m.public_catalog_present and m.provider_enabled is true and m.coming_soon is not true
      and m.account_access = 'available' and cm.visibility = 'published' and coalesce(c.enabled, false)
      and c.estimate_path = '/api/v1/models/' || m.provider_model_id || '/estimate-cost'
  ), '[]'::jsonb);
end $function$;

create or replace function public.studio_extension_prepare(p_source_file_id uuid, p_model_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare uid uuid := auth.uid(); f public.vyora_files%rowtype; cap saas_ugc.studio_extension_capabilities%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype; m saas_ugc.studio_ai_models%rowtype;
  v_request_id text; v_parent_model text; v_min integer; v_max integer;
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
  select * into m from saas_ugc.studio_ai_models where id = p_model_id;
  if c.model_id is null or not c.enabled or c.estimate_path is distinct from '/api/v1/models/' || m.provider_model_id || '/estimate-cost'
     or not exists (select 1 from saas_ugc.studio_commercial_models cm where cm.model_id = p_model_id and cm.visibility = 'published')
  then raise exception 'model_unavailable'; end if;
  if cap.source_max_bytes is not null and coalesce(f.size_bytes, 0) > cap.source_max_bytes then raise exception 'source_too_large'; end if;
  if cap.source_max_seconds is not null and f.duration_s is null then raise exception 'source_duration_unknown'; end if;
  if cap.source_max_seconds is not null and f.duration_s >= cap.source_max_seconds then raise exception 'source_too_long'; end if;
  if cap.source_mime_types is not null and not (f.mime_type = any(cap.source_mime_types)) then raise exception 'source_format_unsupported'; end if;
  v_min := coalesce(cap.min_extension_seconds, 1);
  v_max := coalesce(cap.max_extension_seconds, 360);
  if cap.request_field is not null then
    select j.provider_id, pm.provider_model_id into v_request_id, v_parent_model
      from saas_ugc.studio_runtime_jobs j
      left join saas_ugc.studio_ai_models pm on pm.id = j.model_id
     where j.id = f.job_id and j.user_id = f.owner_id;
    if v_request_id is null or v_parent_model is null
       or v_parent_model not like 'seedance-2%' or v_parent_model like 'seedance-2.5%' then
      raise exception 'request_id_unavailable';
    end if;
  end if;
  return jsonb_build_object('file_id', f.id, 'workspace_id', f.workspace_id, 'storage_path', f.storage_path, 'mime_type', f.mime_type,
    'size_bytes', f.size_bytes, 'duration_s', f.duration_s, 'job_id', f.job_id, 'extension_kind', cap.extension_kind,
    'video_fields', cap.video_fields, 'prompt_field', cap.prompt_field, 'duration_field', cap.duration_field,
    'request_field', cap.request_field, 'request_id', v_request_id,
    'last_frame_fields', cap.last_frame_fields, 'credits', c.credits,
    'min_extension_seconds', v_min, 'max_extension_seconds', v_max,
    'source_max_bytes', cap.source_max_bytes, 'source_max_seconds', cap.source_max_seconds,
    'source_mime_types', cap.source_mime_types);
end $function$;

create or replace function public.studio_extension_start(
  p_quote_id uuid, p_request_key uuid, p_source_file_id uuid, p_extension_seconds integer default null
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); started jsonb; jid uuid;
  f public.vyora_files%rowtype; cap saas_ugc.studio_extension_capabilities%rowtype;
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
  if cap.source_max_bytes is not null and coalesce(f.size_bytes, 0) > cap.source_max_bytes then raise exception 'source_too_large'; end if;
  if cap.source_max_seconds is not null and f.duration_s is null then raise exception 'source_duration_unknown'; end if;
  if cap.source_max_seconds is not null and f.duration_s >= cap.source_max_seconds then raise exception 'source_too_long'; end if;
  if cap.source_mime_types is not null and not (f.mime_type = any(cap.source_mime_types)) then raise exception 'source_format_unsupported'; end if;
  if cap.duration_field is not null then
    if p_extension_seconds is null
       or p_extension_seconds < coalesce(cap.min_extension_seconds, 1)
       or p_extension_seconds > coalesce(cap.max_extension_seconds, 360) then
      raise exception 'invalid_extension_seconds';
    end if;
    if q.params ? cap.duration_field and coalesce(q.params->>cap.duration_field, '') <> p_extension_seconds::text then
      raise exception 'invalid_extension_seconds';
    end if;
  elsif p_extension_seconds is not null then
    raise exception 'invalid_extension_seconds';
  end if;
  started := public.studio_runtime_start(p_quote_id, p_request_key);
  jid := (started->>'id')::uuid;
  if coalesce((started->>'new')::boolean, false) then
    update saas_ugc.studio_runtime_jobs
       set source_file_id = f.id, parent_job_id = f.job_id,
           extension_seconds = p_extension_seconds, extension_kind = cap.extension_kind, updated_at = now()
     where id = jid and user_id = uid;
  end if;
  return started;
end $$;
revoke all on function public.studio_extension_start(uuid, uuid, uuid, integer) from public, anon;
grant execute on function public.studio_extension_start(uuid, uuid, uuid, integer) to authenticated, service_role;

notify pgrst, 'reload schema';
