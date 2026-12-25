-- SORAHNEX Studio — cohérence de l'administration du catalogue avec la règle
-- de vérification.
--
-- Un modèle ne peut être publié (`published`) que s'il possède une
-- vérification réelle réussie : `verified_at` non nul et `verified_hash` égal
-- au hash de spécification courant. Sans vérification, il peut seulement être
-- listé « bientôt » (`listed`), masqué ou retiré.
--
-- Cette migration remplace les fonctions d'administration qui contournaient
-- encore cette règle (save, bulk) et corrige la sélection automatique qui
-- tentait d'activer et publier des modèles non vérifiés.
--
-- Périmètre : `saas_ugc.*` uniquement. Aucun solde, prix ou historique n'est
-- modifié. Additif et rejouable.

begin;

-- 1. Enregistrement manuel : publication conditionnée à la vérification -------
create or replace function public.studio_admin_catalog_save(
  p_provider_model_id text, p_category_key text, p_tier text, p_visibility text,
  p_commercial_name text default null, p_description text default null, p_sort_order integer default 100)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m saas_ugc.studio_ai_models%rowtype; v_row saas_ugc.studio_commercial_catalog_v%rowtype;
  before_row jsonb; after_row jsonb;
begin
  perform ugc_private.reelora_assert_admin();
  if p_provider_model_id is null or length(p_provider_model_id) > 160 then raise exception 'invalid_model'; end if;
  if p_tier is null or p_tier not in ('economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_visibility is null or p_visibility not in ('draft', 'listed', 'published', 'hidden') then raise exception 'invalid_visibility'; end if;
  if p_sort_order is null or p_sort_order < 0 or p_sort_order > 10000 then raise exception 'invalid_sort'; end if;
  if p_commercial_name is not null and length(p_commercial_name) > 120 then raise exception 'invalid_name'; end if;
  if p_description is not null and length(p_description) > 1000 then raise exception 'invalid_description'; end if;
  select * into m from saas_ugc.studio_ai_models where provider_key = 'muapi' and provider_model_id = p_provider_model_id;
  if not found then raise exception 'model_not_found'; end if;
  if not exists (select 1 from saas_ugc.studio_commercial_categories where category_key = p_category_key) then raise exception 'invalid_category'; end if;
  select * into v_row from saas_ugc.studio_commercial_catalog_v where id = m.id;

  if p_visibility = 'listed' and not coalesce(v_row.technical_available, false) then
    raise exception 'model_not_configured';
  end if;
  if p_visibility = 'published' then
    if not coalesce(v_row.verified, false) then raise exception 'model_not_verified'; end if;
    if not coalesce(v_row.technical_available, false) then raise exception 'model_not_configured'; end if;
    if not coalesce(v_row.pricing_available, false) then raise exception 'model_not_priced'; end if;
    if not coalesce(v_row.enabled, false) then
      update saas_ugc.studio_runtime_configs set enabled = true, updated_at = now()
       where model_id = m.id and not enabled;
    end if;
  end if;

  select to_jsonb(cm) into before_row from saas_ugc.studio_commercial_models cm where cm.model_id = m.id;
  insert into saas_ugc.studio_commercial_models
    (model_id, category_key, tier, visibility, commercial_name, commercial_description, sort_order, updated_at, updated_by)
  values (m.id, p_category_key, p_tier, p_visibility, nullif(trim(coalesce(p_commercial_name, '')), ''),
    nullif(trim(coalesce(p_description, '')), ''), p_sort_order, now(), auth.uid())
  on conflict (model_id) do update set
    category_key = excluded.category_key, tier = excluded.tier, visibility = excluded.visibility,
    commercial_name = excluded.commercial_name, commercial_description = excluded.commercial_description,
    sort_order = excluded.sort_order, updated_at = now(), updated_by = auth.uid();
  select to_jsonb(cm) into after_row from saas_ugc.studio_commercial_models cm where cm.model_id = m.id;
  insert into saas_ugc.studio_commercial_history (model_id, action, before, after, actor)
  values (m.id, case when p_visibility = 'published' then 'catalog_publish' else 'catalog_update' end, before_row, after_row, auth.uid());
  return jsonb_build_object('model_id', m.id, 'provider_model_id', m.provider_model_id, 'saved', true,
    'availability_state', (select availability_state from saas_ugc.studio_commercial_catalog_v where id = m.id),
    'before', before_row, 'after', after_row);
end $$;
revoke all on function public.studio_admin_catalog_save(text, text, text, text, text, text, integer) from public, anon;
grant execute on function public.studio_admin_catalog_save(text, text, text, text, text, text, integer) to authenticated, service_role;

-- 2. Mise à jour par lot : les non-vérifiés sont refusés et comptés ------------
create or replace function public.studio_admin_catalog_bulk(p_provider_model_ids text[], p_visibility text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_saved integer := 0; v_skipped integer := 0; v_id text; v_mid uuid;
  v_row saas_ugc.studio_commercial_catalog_v%rowtype; v_before jsonb; v_after jsonb;
  v_reasons jsonb := '{}'::jsonb; v_reason text;
begin
  perform ugc_private.reelora_assert_admin();
  if p_visibility not in ('draft', 'listed', 'published', 'hidden') then raise exception 'invalid_visibility'; end if;
  if p_provider_model_ids is null or cardinality(p_provider_model_ids) < 1 or cardinality(p_provider_model_ids) > 200 then raise exception 'invalid_selection'; end if;
  foreach v_id in array p_provider_model_ids loop
    v_reason := null;
    begin
      select id into v_mid from saas_ugc.studio_ai_models where provider_key = 'muapi' and provider_model_id = v_id;
      if v_mid is null then v_reason := 'model_not_found'; end if;
      if v_reason is null then
        select * into v_row from saas_ugc.studio_commercial_catalog_v where id = v_mid;
        if p_visibility = 'listed' and not coalesce(v_row.technical_available, false) then v_reason := 'model_not_configured'; end if;
        if p_visibility = 'published' then
          if not coalesce(v_row.verified, false) then v_reason := 'model_not_verified';
          elsif not coalesce(v_row.technical_available, false) then v_reason := 'model_not_configured';
          elsif not coalesce(v_row.pricing_available, false) then v_reason := 'model_not_priced'; end if;
        end if;
      end if;
      if v_reason is null and p_visibility = 'published' then
        if not coalesce(v_row.enabled, false) then
          update saas_ugc.studio_runtime_configs set enabled = true, updated_at = now()
           where model_id = v_mid and not enabled;
        end if;
      end if;
      if v_reason is null then
        select to_jsonb(cm) into v_before from saas_ugc.studio_commercial_models cm where cm.model_id = v_mid;
        insert into saas_ugc.studio_commercial_models (model_id, category_key, tier, visibility)
        select v_mid, ugc_private.studio_commercial_category_for(m), 'standard', p_visibility
        from saas_ugc.studio_ai_models m where m.id = v_mid
        on conflict (model_id) do update set visibility = excluded.visibility, updated_at = now(), updated_by = auth.uid();
        select to_jsonb(cm) into v_after from saas_ugc.studio_commercial_models cm where cm.model_id = v_mid;
        insert into saas_ugc.studio_commercial_history (model_id, action, before, after, actor)
        values (v_mid, case when p_visibility = 'published' then 'catalog_bulk_publish' else 'catalog_bulk_update' end, v_before, v_after, auth.uid());
        v_saved := v_saved + 1;
      else
        v_skipped := v_skipped + 1;
        v_reasons := jsonb_set(v_reasons, array[v_reason], to_jsonb(coalesce((v_reasons->>v_reason)::integer, 0) + 1));
      end if;
    exception when others then
      v_reason := sqlerrm;
      v_skipped := v_skipped + 1;
      v_reasons := jsonb_set(v_reasons, array[v_reason], to_jsonb(coalesce((v_reasons->>v_reason)::integer, 0) + 1));
    end;
  end loop;
  return jsonb_build_object('saved', v_saved, 'skipped', v_skipped, 'reasons', v_reasons);
end $$;
revoke all on function public.studio_admin_catalog_bulk(text[], text) from public, anon;
grant execute on function public.studio_admin_catalog_bulk(text[], text) to authenticated, service_role;

-- 3. Sélection automatique : liste les non-vérifiés, ne publie que les vérifiés -
create or replace function ugc_private.studio_catalog_autoselect(p_per_category integer default 16, p_publish boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record; v_before jsonb; v_after jsonb; v_count integer := 0; v_published integer := 0;
  v_not_verified integer := 0; v_total integer := 0; v_can_publish boolean;
  chosen jsonb := '{}'::jsonb;
begin
  if coalesce(auth.role(), '') <> 'service_role' and not saas_ugc.ugc_is_admin() then raise exception 'forbidden'; end if;
  if p_per_category is null or p_per_category < 1 or p_per_category > 40 then raise exception 'invalid_limit'; end if;
  for r in
    with candidates as (
      select v.id, v.provider_model_id, v.category_key, v.max_cost_usd, v.verified, v.priced,
        (v.verified and v.enabled and v.billing = 'metered'
         and coalesce(v.max_cost_usd, 0) > 0
         and m.account_access = 'available' and m.provider_enabled is true
         and m.coming_soon is not true and m.public_catalog_present is true
         and exists (select 1 from saas_ugc.studio_commercial_categories cat
                      where cat.category_key = v.category_key and cat.is_open)) as publishable,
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
    v_can_publish := coalesce(p_publish, false) and coalesce(r.publishable, false);
    v_before := null;
    select to_jsonb(cm) into v_before from saas_ugc.studio_commercial_models cm where cm.model_id = r.id;
    update saas_ugc.studio_commercial_models
       set category_key = r.category_key, tier = r.tier,
           visibility = case when v_can_publish then 'published' else 'listed' end,
           sort_order = r.rn, updated_at = now(), updated_by = auth.uid()
     where model_id = r.id;
    if v_can_publish then
      update saas_ugc.studio_runtime_configs set enabled = true
       where model_id = r.id and not enabled;
      v_published := v_published + 1;
    elsif coalesce(p_publish, false) then
      v_not_verified := v_not_verified + 1;
    end if;
    select to_jsonb(cm) into v_after from saas_ugc.studio_commercial_models cm where cm.model_id = r.id;
    insert into saas_ugc.studio_commercial_history (model_id, action, before, after, actor)
    values (r.id, case when v_can_publish then 'autoselect_publish' else 'autoselect_list' end, v_before, v_after, auth.uid());
    v_count := v_count + 1;
    chosen := jsonb_set(chosen, array[r.category_key], to_jsonb(coalesce((chosen->>r.category_key)::integer, 0) + 1));
  end loop;
  select count(*) into v_total from saas_ugc.studio_commercial_models where visibility = 'published';
  return jsonb_build_object('selected', v_count, 'published', v_published,
    'not_verified', v_not_verified, 'total_published', v_total, 'by_category', chosen);
end $$;
revoke all on function ugc_private.studio_catalog_autoselect(integer, boolean) from public, anon, authenticated;

create or replace function public.studio_admin_catalog_autoselect(p_per_category integer default 16, p_publish boolean default true)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return ugc_private.studio_catalog_autoselect(coalesce(p_per_category, 16), coalesce(p_publish, true));
end $$;
revoke all on function public.studio_admin_catalog_autoselect(integer, boolean) from public, anon;
grant execute on function public.studio_admin_catalog_autoselect(integer, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
