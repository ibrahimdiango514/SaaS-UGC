-- SORAHNEX Studio — boutique, capacités réelles, continuation vidéo et sélection.
--
-- La boutique n'expose que le catalogue commercial publié. Chaque fiche porte
-- ses capacités déclarées (résolutions, formats, durées, entrées média) et un
-- crédit indicatif calculé par la même règle de marge. Le prix exact reste le
-- devis serveur pour les paramètres choisis.

begin;

-- 1. Capacités déduites du schéma officiel du modèle ---------------------------
create or replace function ugc_private.studio_schema_capabilities(p_schema jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  props jsonb := coalesce(p_schema->'schemas'->'input_data'->'properties', '{}'::jsonb);
  k text; v jsonb; x jsonb; vals jsonb;
  res jsonb := '[]'::jsonb; fmt jsonb := '[]'::jsonb; durs jsonb := '[]'::jsonb;
  dmin numeric; dmax numeric;
  has_img boolean := false; has_vid boolean := false; has_aud boolean := false; has_prompt boolean := false;
begin
  for k, v in select key, value from jsonb_each(props) loop
    vals := null;
    if jsonb_typeof(v->'enum') = 'array' then
      select jsonb_agg(case when jsonb_typeof(e) = 'object' then e->>'value' else e #>> '{}' end order by ord)
        into vals from jsonb_array_elements(v->'enum') with ordinality t(e, ord);
    end if;
    if k ~* '^(resolution|quality|size|image_size|output_resolution)$' and vals is not null then
      res := coalesce(res, '[]'::jsonb) || vals;
    elsif k = 'aspect_ratio' and vals is not null then
      fmt := coalesce(fmt, '[]'::jsonb) || vals;
    end if;
    if k ~* 'duration+' then
      if vals is not null then durs := coalesce(durs, '[]'::jsonb) || vals; end if;
      if (v->>'type') in ('number','float','integer','int') then
        if (v->>'minimum') is not null then dmin := coalesce(dmin, (v->>'minimum')::numeric, (v->>'minValue')::numeric); end if;
        if (v->>'minValue') is not null then dmin := coalesce(dmin, (v->>'minValue')::numeric); end if;
        if (v->>'maximum') is not null then dmax := coalesce(dmax, (v->>'maximum')::numeric); end if;
        if (v->>'maxValue') is not null then dmax := coalesce(dmax, (v->>'maxValue')::numeric); end if;
      end if;
    end if;
    if (v->>'field') in ('image','images_list') then has_img := true; end if;
    if (v->>'field') in ('video','videos_list') then has_vid := true; end if;
    if (v->>'field') in ('audio','audios_list') then has_aud := true; end if;
    if (k = 'prompt' or k like '%prompt%') and (v->>'type') in ('string','text') then has_prompt := true; end if;
  end loop;
  select coalesce(jsonb_agg(distinct value order by value), '[]'::jsonb) into res from jsonb_array_elements_text(res) t(value);
  select coalesce(jsonb_agg(distinct value order by value), '[]'::jsonb) into fmt from jsonb_array_elements_text(fmt) t(value);
  if jsonb_array_length(res) = 0 then res := '[]'::jsonb; end if;
  return jsonb_build_object(
    'resolutions', res, 'formats', fmt,
    'durations', (case when jsonb_array_length(durs) > 0 then durs
      when dmax is not null then jsonb_build_array(jsonb_build_object('min', coalesce(dmin, 1), 'max', dmax))
      else '[]'::jsonb end),
    'image_input', has_img, 'video_input', has_vid, 'audio_input', has_aud, 'prompt', has_prompt);
end $$;
revoke all on function ugc_private.studio_schema_capabilities(jsonb) from public, anon, authenticated;

-- 2. Boutique client -----------------------------------------------------------
create or replace function public.studio_shop_published_ids()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(v.provider_model_id order by v.provider_model_id)
    from saas_ugc.studio_commercial_catalog_v v
    where v.visibility = 'published' and v.operational
  ), '[]'::jsonb);
end $$;

create or replace function public.studio_shop_categories()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'category_key', c.category_key, 'label', c.label_fr, 'description', c.description,
      'icon', c.icon, 'sort_order', c.sort_order,
      'open', c.is_open and s.listed > 0, 'listed', s.listed, 'generation_ready', s.ready
    ) order by c.sort_order)
    from saas_ugc.studio_commercial_categories c
    cross join lateral (
      select
        count(*) filter (where v.visibility in ('listed', 'published')) as listed,
        count(*) filter (where v.visibility = 'published' and v.operational) as ready
      from saas_ugc.studio_commercial_catalog_v v where v.category_key = c.category_key
    ) s
  ), '[]'::jsonb);
end $$;
revoke all on function public.studio_shop_categories() from public, anon;
grant execute on function public.studio_shop_categories() to authenticated, service_role;

create or replace function public.studio_shop_models(
  p_category text default '', p_tier text default '', p_query text default '',
  p_limit integer default 24, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_credit_value numeric := 100;
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 60 or p_offset is null or p_offset < 0 or p_offset > 5000 then raise exception 'invalid_pagination'; end if;
  if p_tier is null or p_tier not in ('', 'economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_query is null or length(p_query) > 200 then raise exception 'invalid_query'; end if;
  select credit_value_xof into v_credit_value from saas_ugc.studio_pricing_settings where id;
  return jsonb_build_object(
    'total', (select count(*) from saas_ugc.studio_commercial_catalog_v v
      where v.visibility in ('listed', 'published')
        and (p_category = '' or v.category_key = p_category)
        and (p_tier = '' or v.tier = p_tier)
        and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)),
    'items', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.ready desc, x.sort_order, x.display_name) from (
        select v.provider_model_id, v.display_name, v.category_key, v.tier,
          coalesce(v.description, v.provider_description) as description,
          v.provider_category, v.output_kind, v.billing,
          v.operational as ready,
          case when v.visibility = 'published' and v.operational then 'operational'
               when v.visibility = 'published' then 'configuration_pending'
               else 'soon' end as availability,
          (v.billing = 'free') as free,
          v.availability_state,
          (case when v.billing = 'free' then 0 when v.priced then ugc_private.studio_credits_for_margin(v.max_cost_usd) else null end) as credits_from,
          (case when v.billing = 'free' then 0
                when v.priced then ugc_private.studio_credits_for_margin(v.max_cost_usd) * v_credit_value else null end) as price_from_xof,
          ugc_private.studio_schema_capabilities(m.input_schema) as capabilities,
          exists (select 1 from saas_ugc.studio_extension_capabilities ec
                  join saas_ugc.studio_runtime_configs rc on rc.model_id = ec.model_id
                  where ec.model_id = v.id and coalesce(rc.enabled, false)) as extendable,
          v.sort_order
        from saas_ugc.studio_commercial_catalog_v v
        join saas_ugc.studio_ai_models m on m.id = v.id
        where v.visibility in ('listed', 'published')
          and (p_category = '' or v.category_key = p_category)
          and (p_tier = '' or v.tier = p_tier)
          and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)
        order by v.operational desc, v.sort_order, v.display_name
        limit p_limit offset p_offset
      ) x
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.studio_shop_models(text, text, text, integer, integer) from public, anon;
grant execute on function public.studio_shop_models(text, text, text, integer, integer) to authenticated, service_role;

-- 3. Capacités de continuation (Extend) déduites des schémas publiés -----------
create or replace function public.studio_sync_extension_capabilities()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record; props jsonb; k text; v jsonb;
  v_video text[] := '{}'; v_prompt text; v_duration text;
  v_count integer := 0; v_kept uuid[] := '{}';
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if not saas_ugc.ugc_is_admin() then raise exception 'forbidden'; end if;
  end if;
  for r in
    select m.id, m.input_schema, m.category
    from saas_ugc.studio_ai_models m
    join saas_ugc.studio_model_integrations i on i.model_id = m.id
    where m.provider_key = 'muapi' and m.public_catalog_present and m.account_access = 'available'
      and i.status = 'integration_prepared' and i.spec_hash = ugc_private.studio_spec_hash(m.id)
            and m.category in ('Video to Video', 'Image to Video', 'Text to Video') and m.input_schema is not null
      -- Preuve de continuation : le nom ou la fiche déclare explicitement
      -- « extend / continue / continuation ». Un simple champ vidéo + prompt
      -- ne suffit pas : édition, motion control, reframe et animation ne sont
      -- pas des prolongements.
      and (m.provider_model_id ~* '(^|[-_])extend([-_]|$)'
        or coalesce(m.description, '') ~* '\\m(extend|extends|extended|continuation|continues|continue|prolong)\\M')
  loop
    props := coalesce(r.input_schema->'schemas'->'input_data'->'properties', '{}'::jsonb);
    v_video := '{}'; v_prompt := null; v_duration := null;
    for k, v in select key, value from jsonb_each(props) loop
      if (v->>'field') in ('video', 'videos_list')
         and coalesce(v->>'format', '') not in ('uri', 'url')
         and coalesce(v->>'description', '') !~* 'public\s+url' then
        v_video := array_append(v_video, k);
      end if;
      if v_prompt is null and (k = 'prompt' or k like '%prompt%')
         and (v->>'type') in ('string', 'text') then v_prompt := k; end if;
      if v_duration is null and k ~* 'duration'
         and (v->>'type') in ('number', 'float', 'integer', 'int') then v_duration := k; end if;
    end loop;
    if coalesce(array_length(v_video, 1), 0) > 0 and v_prompt is not null then
      insert into saas_ugc.studio_extension_capabilities
        (model_id, extension_kind, video_fields, prompt_field, duration_field, evidence, observed_at)
      values (r.id, 'continuation', v_video, v_prompt, v_duration,
        jsonb_build_object('source', 'declared_schema', 'category', r.category,
          'video_fields', to_jsonb(v_video), 'prompt_field', v_prompt, 'duration_field', v_duration), now())
      on conflict (model_id) do update set
        extension_kind = excluded.extension_kind, video_fields = excluded.video_fields,
        prompt_field = excluded.prompt_field, duration_field = excluded.duration_field,
        last_frame_fields = '{}', evidence = excluded.evidence, observed_at = now();
      v_kept := array_append(v_kept, r.id);
      v_count := v_count + 1;
    end if;
  end loop;
  delete from saas_ugc.studio_extension_capabilities where not (model_id = any (v_kept));
  return jsonb_build_object('capabilities', v_count);
end $$;
revoke all on function public.studio_sync_extension_capabilities() from public, anon;
grant execute on function public.studio_sync_extension_capabilities() to authenticated, service_role;

create or replace function public.studio_extension_candidates()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_active();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'model_id', m.id, 'provider_model_id', m.provider_model_id, 'display_name', m.display_name,
      'category', m.category, 'extension_kind', cap.extension_kind, 'video_fields', cap.video_fields,
      'prompt_field', cap.prompt_field, 'duration_field', cap.duration_field,
      'last_frame_fields', cap.last_frame_fields,
      'credits', c.credits, 'enabled', coalesce(c.enabled, false),
      'access_confirmed', m.account_access = 'available',
      'max_extension_seconds', least(360, greatest(1, coalesce(
        nullif(regexp_replace(coalesce(m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maxValue',
          m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maximum', ''), '[^0-9]', '', 'g'), '')::integer,
        360))),
      'observed_at', cap.observed_at
    ) order by m.display_name)
    from saas_ugc.studio_extension_capabilities cap
    join saas_ugc.studio_ai_models m on m.id = cap.model_id
    join saas_ugc.studio_runtime_configs c on c.model_id = m.id
    join saas_ugc.studio_commercial_models cm on cm.model_id = m.id
    where m.public_catalog_present and m.provider_enabled is true and m.coming_soon is not true
      and m.account_access = 'available' and cm.visibility = 'published'
      and coalesce(c.enabled, false)
      and c.estimate_path = '/api/v1/models/' || m.provider_model_id || '/estimate-cost'
  ), '[]'::jsonb);
end $$;
revoke all on function public.studio_extension_candidates() from public, anon;
grant execute on function public.studio_extension_candidates() to authenticated, service_role;

create or replace function public.studio_extension_prepare(p_source_file_id uuid, p_model_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); f public.vyora_files%rowtype;
  cap saas_ugc.studio_extension_capabilities%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  m saas_ugc.studio_ai_models%rowtype;
  v_max integer := 360;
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
    v_max := least(360, greatest(1, coalesce(nullif(regexp_replace(coalesce(
      m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maxValue',
      m.input_schema->'schemas'->'input_data'->'properties'->cap.duration_field->>'maximum', ''), '[^0-9]', '', 'g'), '')::integer, 360)));
  end if;
  return jsonb_build_object('file_id', f.id, 'workspace_id', f.workspace_id, 'storage_path', f.storage_path,
    'mime_type', f.mime_type, 'size_bytes', f.size_bytes, 'duration_s', f.duration_s, 'job_id', f.job_id,
    'extension_kind', cap.extension_kind, 'video_fields', cap.video_fields, 'prompt_field', cap.prompt_field,
    'duration_field', cap.duration_field, 'last_frame_fields', cap.last_frame_fields,
    'credits', c.credits, 'max_extension_seconds', v_max);
end $$;
revoke all on function public.studio_extension_prepare(uuid, uuid) from public, anon;
grant execute on function public.studio_extension_prepare(uuid, uuid) to authenticated, service_role;

-- 4. Sélection automatique des meilleurs modèles + publication ---------------
create or replace function ugc_private.studio_catalog_autoselect(p_per_category integer default 16, p_publish boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record; v_before jsonb; v_after jsonb; v_count integer := 0; v_published integer := 0;
  v_total integer := 0; v_category integer; v_enabled boolean;
  chosen jsonb := '{}'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not saas_ugc.ugc_is_admin() then raise exception 'forbidden'; end if;
  if p_per_category is null or p_per_category < 1 or p_per_category > 40 then raise exception 'invalid_limit'; end if;
  for r in
    with candidates as (
      select v.id, v.provider_model_id, v.category_key, v.max_cost_usd,
        coalesce(m.metadata->>'family', split_part(m.provider_model_id, '-', 1)) as family,
        (case when v.provider_model_id ~* '(veo|sora|kling|seedance|wan[0-9]|minimax|hailuo|runway|luma|pika|pixverse|seedream|flux|nano-banana|midjourney|gpt-image|ideogram|recraft|topaz|meshy|tripo|suno|lyria|elevenlabs|hunyuan|vidu|ltx|gemini|qwen|happy-horse|happywan)'
              then 40 else 0 end)
        + 3 * (jsonb_array_length(coalesce(ugc_private.studio_schema_capabilities(m.input_schema)->'resolutions', '[]'::jsonb)))
        + 2 * (jsonb_array_length(coalesce(ugc_private.studio_schema_capabilities(m.input_schema)->'formats', '[]'::jsonb)))
        + 2 * (case when jsonb_array_length(coalesce(ugc_private.studio_schema_capabilities(m.input_schema)->'durations', '[]'::jsonb)) > 0 then 3 else 0 end)
        + 2 * (case when (ugc_private.studio_schema_capabilities(m.input_schema)->>'image_input')::boolean then 1 else 0 end)
        + 2 * (case when (ugc_private.studio_schema_capabilities(m.input_schema)->>'video_input')::boolean then 1 else 0 end)
        + (case when exists (select 1 from saas_ugc.studio_extension_capabilities ec where ec.model_id = v.id) then 15 else 0 end)
        - (case when v.max_cost_usd > 5 then 2 when v.max_cost_usd > 20 then 6 else 0 end) as score
      from saas_ugc.studio_commercial_catalog_v v
      join saas_ugc.studio_ai_models m on m.id = v.id
      where v.availability_state in ('priced', 'published')
        and v.pricing_available and v.technical_available and coalesce(v.enabled, false)
    ), family_ranked as (
      select c.*, row_number() over (partition by category_key, family order by score desc, max_cost_usd asc nulls last, provider_model_id) as fam_rank
      from candidates c
    ), scored as (
      select f.*, (f.score - (f.fam_rank - 1) * 12) as adjusted_score from family_ranked f
    ), picked as (
      select s.*, row_number() over (partition by category_key order by adjusted_score desc, max_cost_usd asc nulls last, provider_model_id) as rn
      from scored s
    ), limited as (
      select p.* from picked p where p.rn <= p_per_category
    ), tiered as (
      select l.*, ntile(3) over (partition by category_key order by coalesce(max_cost_usd, 0) asc, provider_model_id) as tier_bucket
      from limited l
    )
    select t.*, (case t.tier_bucket when 1 then 'economy' when 3 then 'premium' else 'standard' end) as tier
    from tiered t
    order by t.category_key, t.rn
  loop
    v_before := null;
    select to_jsonb(cm) into v_before from saas_ugc.studio_commercial_models cm where cm.model_id = r.id;
    if r.category_key is distinct from (select category_key from saas_ugc.studio_commercial_catalog_v where id = r.id) then
      v_before := v_before; -- catégorie déjà alignée par la migration
    end if;
    update saas_ugc.studio_commercial_models
       set category_key = r.category_key, tier = r.tier,
           visibility = case when p_publish then 'published' else 'listed' end,
           sort_order = r.rn, updated_at = now(), updated_by = auth.uid()
     where model_id = r.id;
    if p_publish then
      update saas_ugc.studio_runtime_configs set enabled = true
       where model_id = r.id and not enabled;
      v_published := v_published + 1;
    end if;
    select to_jsonb(cm) into v_after from saas_ugc.studio_commercial_models cm where cm.model_id = r.id;
    insert into saas_ugc.studio_commercial_history (model_id, action, before, after, actor)
    values (r.id, case when p_publish then 'autoselect_publish' else 'autoselect_list' end, v_before, v_after, auth.uid());
    v_count := v_count + 1;
    chosen := jsonb_set(chosen, array[r.category_key], to_jsonb(coalesce((chosen->>r.category_key)::integer, 0) + 1));
  end loop;
  select count(*) into v_total from saas_ugc.studio_commercial_models where visibility = 'published';
  return jsonb_build_object('selected', v_count, 'published', v_published, 'total_published', v_total, 'by_category', chosen);
end $$;
revoke all on function ugc_private.studio_catalog_autoselect(integer, boolean) from public, anon, authenticated;

create or replace function public.studio_admin_catalog_autoselect(p_per_category integer default 16, p_publish boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return ugc_private.studio_catalog_autoselect(coalesce(p_per_category, 16), coalesce(p_publish, true));
end $$;
revoke all on function public.studio_admin_catalog_autoselect(integer, boolean) from public, anon;
grant execute on function public.studio_admin_catalog_autoselect(integer, boolean) to authenticated;

create or replace function public.studio_admin_gate()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return true;
end $$;
revoke all on function public.studio_admin_gate() from public, anon;
grant execute on function public.studio_admin_gate() to authenticated;

commit;
