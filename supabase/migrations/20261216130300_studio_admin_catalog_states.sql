-- SORAHNEX Studio — administration du catalogue par états de disponibilité.
--
-- La publication `published` exige : accès API, endpoint + schéma + protocole
-- prêts, tarif fournisseur et devis estimate-cost configurés, activation
-- runtime. Elle n'exige plus de génération payante : `generation_tested` reste
-- une information de fiabilité.

begin;

create or replace function public.studio_admin_catalog_list(
  p_query text default '', p_category text default '', p_tier text default '',
  p_visibility text default '', p_after text default '', p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform ugc_private.reelora_assert_admin();
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'invalid_limit'; end if;
  if p_visibility is null or p_visibility not in ('', 'draft', 'listed', 'published', 'hidden') then raise exception 'invalid_visibility'; end if;
  if p_tier is null or p_tier not in ('', 'economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_query is null or length(p_query) > 200 or p_after is null or length(p_after) > 160 then raise exception 'invalid_filter'; end if;
  with rows as (
    select v.* from saas_ugc.studio_commercial_catalog_v v
    where (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id || ' ' || v.provider_category), lower(p_query)) > 0)
      and (p_category = '' or v.category_key = p_category)
      and (p_tier = '' or v.tier = p_tier)
      and (p_visibility = '' or v.visibility = p_visibility)
      and v.provider_model_id collate "C" > p_after collate "C"
    order by v.provider_model_id collate "C" limit p_limit
  ), counts as (
    select
      count(*) filter (where visibility = 'draft') as draft,
      count(*) filter (where visibility = 'listed') as listed,
      count(*) filter (where visibility = 'published') as published,
      count(*) filter (where visibility = 'hidden') as hidden,
      count(*) filter (where operational) as operational,
      count(*) filter (where priced) as priced,
      count(*) filter (where technical_available) as technical_ready,
      count(*) filter (where pricing_available) as pricing_available,
      count(*) filter (where availability_state = 'available') as available,
      count(*) filter (where availability_state = 'configured') as configured,
      count(*) filter (where availability_state = 'discovered') as discovered,
      count(*) filter (where availability_state = 'unavailable') as unavailable,
      count(*) filter (where availability_state = 'pricing_unavailable') as pricing_unavailable,
      count(*) filter (where availability_state = 'configuration_error') as configuration_error,
      count(*) filter (where generation_tested) as generation_tested,
      count(*) as total
    from saas_ugc.studio_commercial_catalog_v
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'provider_model_id', r.provider_model_id, 'display_name', r.display_name,
      'provider_name', r.provider_name, 'provider_category', r.provider_category,
      'category_key', r.category_key, 'tier', r.tier, 'visibility', r.visibility,
      'description', r.description, 'priced', r.priced, 'verified', r.verified,
      'generation_tested', r.generation_tested, 'enabled', r.enabled,
      'integration_prepared', r.integration_prepared,
      'api_available', r.api_available, 'technical_available', r.technical_available,
      'pricing_available', r.pricing_available, 'configured', r.configured,
      'operational', r.operational, 'availability_state', r.availability_state,
      'credits', r.credits,
      'credits_from', case when r.billing = 'free' then 0 when r.priced then ugc_private.studio_credits_for_margin(r.max_cost_usd) else null end,
      'output_kind', r.output_kind, 'billing', r.billing, 'max_cost_usd', r.max_cost_usd,
      'margin_target', coalesce(r.margin_target, s.margin_target),
      'extendable', exists (select 1 from saas_ugc.studio_extension_capabilities ec where ec.model_id = r.id)
    ) order by r.provider_model_id collate "C") from rows r cross join saas_ugc.studio_pricing_settings s), '[]'::jsonb),
    'counts', to_jsonb((select c from counts c)),
    'pricing', (select jsonb_build_object('margin_target', s.margin_target, 'usd_to_xof', s.usd_to_xof,
      'credit_value_xof', s.credit_value_xof, 'processing_cost_usd', s.processing_cost_usd,
      'updated_at', s.updated_at) from saas_ugc.studio_pricing_settings s),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('category_key', c.category_key,
      'label', c.label_fr, 'open', c.is_open) order by c.sort_order)
      from saas_ugc.studio_commercial_categories c), '[]'::jsonb)
  ) into result;
  return result;
end $$;
revoke all on function public.studio_admin_catalog_list(text, text, text, text, text, integer) from public, anon;
grant execute on function public.studio_admin_catalog_list(text, text, text, text, text, integer) to authenticated, service_role;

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
  if p_tier not in ('economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_visibility not in ('draft', 'listed', 'published', 'hidden') then raise exception 'invalid_visibility'; end if;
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
          if not coalesce(v_row.technical_available, false) then v_reason := 'model_not_configured';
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

create or replace function public.studio_admin_price_simulation(p_cost_usd numeric)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s saas_ugc.studio_pricing_settings%rowtype; v_cost_xof numeric; v_price numeric; v_credits integer;
begin
  perform ugc_private.reelora_assert_admin();
  if p_cost_usd is null or p_cost_usd < 0 or p_cost_usd > 1000 then raise exception 'cost_invalid'; end if;
  select * into s from saas_ugc.studio_pricing_settings where id;
  v_cost_xof := (p_cost_usd + s.processing_cost_usd) * s.usd_to_xof;
  v_price := case when p_cost_usd = 0 then 0 else v_cost_xof / (1 - s.margin_target) end;
  v_credits := case when p_cost_usd = 0 then 0 else greatest(1, ceil(v_price / s.credit_value_xof)::integer) end;
  return jsonb_build_object('cost_usd', p_cost_usd, 'cost_xof', round(v_cost_xof, 2),
    'price_xof', round(v_price, 2), 'credits', v_credits,
    'charged_xof', v_credits * s.credit_value_xof,
    'markup_percent', case when s.margin_target >= 1 then null else round(s.margin_target / (1 - s.margin_target) * 100, 2) end,
    'margin_target', s.margin_target,
    'margin_before_fees', case when v_credits = 0 then null else round(1 - v_cost_xof / (v_credits * s.credit_value_xof), 4) end,
    'pricing_version', 'marge-majoration-v3');
end $$;
revoke all on function public.studio_admin_price_simulation(numeric) from public, anon;
grant execute on function public.studio_admin_price_simulation(numeric) to authenticated;

notify pgrst, 'reload schema';
commit;
