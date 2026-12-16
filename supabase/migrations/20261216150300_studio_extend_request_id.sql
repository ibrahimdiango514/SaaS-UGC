-- Certains modèles Extend (Seedance 2.0) ne reprennent pas une URL vidéo :
-- ils exigent le `request_id` de la génération Seedance 2.0 d'origine.
-- La capability porte désormais `request_field`, et la préparation vérifie
-- que la vidéo de bibliothèque vient bien d'une génération Seedance 2.0.
alter table saas_ugc.studio_extension_capabilities
  add column if not exists request_field text;

create or replace function public.studio_sync_extension_capabilities()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare r record; props jsonb; k text; v jsonb; v_video text[] := '{}'; v_prompt text; v_duration text; v_request text;
  v_count integer := 0; v_kept uuid[] := '{}';
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if not saas_ugc.ugc_is_admin() then raise exception 'forbidden'; end if;
  end if;
  for r in
    select m.id, m.input_schema, m.category from saas_ugc.studio_ai_models m
    join saas_ugc.studio_model_integrations i on i.model_id = m.id
    where m.provider_key = 'muapi' and m.public_catalog_present and m.account_access = 'available'
      and i.status = 'integration_prepared' and i.spec_hash = ugc_private.studio_spec_hash(m.id)
      and m.category in ('Video to Video', 'Image to Video', 'Text to Video') and m.input_schema is not null
      and (m.provider_model_id ~* '(^|[-_])extend([-_]|$)'
        or coalesce(m.description, '') ~* '\\m(extend|extends|extended|continuation|continues|continue|prolong)\\M')
  loop
    props := coalesce(r.input_schema->'schemas'->'input_data'->'properties', '{}'::jsonb);
    v_video := '{}'; v_prompt := null; v_duration := null; v_request := null;
    for k, v in select key, value from jsonb_each(props) loop
      -- Une seule vidéo source : champ `video`. Les listes `videos_list` sont
      -- des références optionnelles, pas la vidéo à prolonger.
      if (v->>'field') = 'video' and coalesce(v->>'format', '') not in ('uri', 'url')
         and coalesce(v->>'description', '') !~* 'public\\s+url' then v_video := array_append(v_video, k); end if;
      if v_prompt is null and (k = 'prompt' or k like '%prompt%') and (v->>'type') in ('string', 'text') then v_prompt := k; end if;
      if v_duration is null and k ~* 'duration' and (v->>'type') in ('number', 'float', 'integer', 'int') then v_duration := k; end if;
    end loop;
    if coalesce(array_length(v_video, 1), 0) = 0
       and (r.input_schema->'schemas'->'input_data'->'required') ? 'request_id'
       and props ? 'request_id' then
      v_request := 'request_id';
    end if;
    if (coalesce(array_length(v_video, 1), 0) > 0 or v_request is not null) and v_prompt is not null then
      insert into saas_ugc.studio_extension_capabilities
        (model_id, extension_kind, video_fields, prompt_field, duration_field, request_field, evidence, observed_at)
      values (r.id, 'continuation',
        v_video, v_prompt, v_duration, v_request,
        jsonb_build_object('source', 'declared_schema', 'category', r.category, 'video_fields', to_jsonb(v_video),
          'prompt_field', v_prompt, 'duration_field', v_duration, 'request_field', v_request), now())
      on conflict (model_id) do update set extension_kind = excluded.extension_kind, video_fields = excluded.video_fields,
        prompt_field = excluded.prompt_field, duration_field = excluded.duration_field, request_field = excluded.request_field,
        last_frame_fields = '{}', evidence = excluded.evidence, observed_at = now();
      v_kept := array_append(v_kept, r.id); v_count := v_count + 1;
    end if;
  end loop;
  delete from saas_ugc.studio_extension_capabilities where not (model_id = any (v_kept));
  return jsonb_build_object('capabilities', v_count);
end $function$;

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
      'max_extension_seconds', least(360, greatest(1, coalesce(nullif(regexp_replace(coalesce(m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maxValue', m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maximum', ''), '[^0-9]', '', 'g'), '')::integer, 360))),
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
    v_max := least(360, greatest(1, coalesce(nullif(regexp_replace(coalesce(m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maxValue', m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maximum', ''), '[^0-9]', '', 'g'), '')::integer, 360)));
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
