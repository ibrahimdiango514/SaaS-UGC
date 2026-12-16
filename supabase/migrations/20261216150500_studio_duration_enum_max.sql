-- La durée maximale d'extension doit aussi tenir compte des schémas à `enum`
-- (ex. wan2.2-spicy-video-extend : 5 ou 8 s) et pas seulement de `maxValue`.
create or replace function ugc_private.studio_duration_max(p_schema jsonb, p_field text)
returns integer
language sql
immutable
set search_path to ''
as $function$
  select least(360, greatest(1, coalesce(
    nullif(regexp_replace(coalesce(
      p_schema->'schemas'->'input_data'->'properties'->p_field->>'maxValue',
      p_schema->'schemas'->'input_data'->'properties'->p_field->>'maximum', ''), '[^0-9]', '', 'g'), '')::integer,
    (select max(e::integer)
       from jsonb_array_elements_text(coalesce(p_schema->'schemas'->'input_data'->'properties'->p_field->'enum', '[]'::jsonb)) e
      where e ~ '^[0-9]+$'),
    360)));
$function$;

create or replace function public.studio_extension_candidates(p_source_file_id uuid DEFAULT NULL::uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v_uid uuid := auth.uid(); v_request_id text; v_parent_model text;
begin
  perform ugc_private.reelora_assert_active();
  if p_source_file_id is not null then
    if not exists (
      select 1 from public.vyora_files f
      where f.id = p_source_file_id
        and (f.owner_id = v_uid or ugc_private.can_edit_workspace(f.workspace_id))
    ) then raise exception 'file_forbidden'; end if;
    select j.provider_id, pm.provider_model_id
      into v_request_id, v_parent_model
      from public.vyora_files f
      left join saas_ugc.studio_runtime_jobs j on j.id = f.job_id
      left join saas_ugc.studio_ai_models pm on pm.id = j.model_id
     where f.id = p_source_file_id;
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('model_id', m.id, 'provider_model_id', m.provider_model_id, 'display_name', m.display_name,
      'category', m.category, 'extension_kind', cap.extension_kind, 'video_fields', cap.video_fields, 'prompt_field', cap.prompt_field,
      'duration_field', cap.duration_field, 'request_field', cap.request_field, 'last_frame_fields', cap.last_frame_fields,
      'credits', c.credits, 'enabled', coalesce(c.enabled, false),
      'access_confirmed', m.account_access = 'available',
      'source_ready', case when cap.request_field is null then true
        when p_source_file_id is null then false
        else coalesce(v_request_id is not null and v_parent_model like 'seedance-2%' and v_parent_model not like 'seedance-2.5%', false) end,
      'request_reason', case when cap.request_field is null then null
        when p_source_file_id is null then 'source_video_required'
        when v_request_id is null then 'no_seedance_request'
        when v_parent_model not like 'seedance-2%' or v_parent_model like 'seedance-2.5%' then 'not_seedance_2'
        else null end,
      'max_extension_seconds', case when cap.duration_field is null then 360
        else ugc_private.studio_duration_max(m.input_schema, cap.duration_field) end,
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
  c saas_ugc.studio_runtime_configs%rowtype; m saas_ugc.studio_ai_models%rowtype; v_max integer := 360;
  v_request_id text; v_parent_model text;
begin
  perform ugc_private.reelora_assert_active();
  select * into f from public.vyora_files where id = p_source_file_id;
  if not found then raise exception 'file_not_found'; end if;
  if f.owner_id <> uid and not ugc_private.can_edit_workspace(f.workspace_id) then raise exception 'file_forbidden'; end if;
  if f.kind <> 'video' or f.mime_type not like 'video/%' then raise exception 'source_not_video'; end if;
  select * into cap from saas_ugc.studio_extension_capabilities where model_id = p_model_id;
  if not found then raise exception 'extension_not_supported'; end if;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  select * into m from saas_ugc.studio_ai_models where id = p_model_id;
  if c.model_id is null or not c.enabled or c.estimate_path is distinct from '/api/v1/models/' || m.provider_model_id || '/estimate-cost'
     or not exists (select 1 from saas_ugc.studio_commercial_models cm where cm.model_id = p_model_id and cm.visibility = 'published')
  then raise exception 'model_unavailable'; end if;
  if cap.duration_field is not null then
    v_max := ugc_private.studio_duration_max(m.input_schema, cap.duration_field);
  end if;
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
    'last_frame_fields', cap.last_frame_fields, 'credits', c.credits, 'max_extension_seconds', v_max);
end $function$;
