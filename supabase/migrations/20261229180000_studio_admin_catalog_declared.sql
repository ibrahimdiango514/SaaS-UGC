-- Consultation administrative complète du catalogue Studio (30 déc. 2026).
--
-- Étend `studio_admin_catalog_list` (sans changer sa signature ni ses gardes) :
--   * `ready_runtime` de la vue commerciale par modèle (prêt technique complet) ;
--   * `integration_status` et `integration_blockers` de l'évaluation
--     d'intégration (motifs précis : contrat non déclaré, opération OpenAPI non
--     confirmée, action externe, schéma non supporté…) ;
--   * `category_counts` : total et prêts techniques par catégorie commerciale
--     (les 14 catégories ouvertes + la catégorie fermée, avec leur état).
-- Aucune donnée nouvelle n'est inventée : toutes les valeurs proviennent de la
-- vue `studio_commercial_catalog_v` et de `studio_model_integrations`
-- existantes. Les capacités déclarées (entrées, durées, résolutions) sont
-- ajoutées côté Edge par le handler admin, à partir des mêmes dérivations que
-- le formulaire client et l'audit des devis.

create or replace function public.studio_admin_catalog_list(p_query text default ''::text, p_category text default ''::text, p_tier text default ''::text, p_visibility text default ''::text, p_after text default ''::text, p_limit integer default 50)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare result jsonb;
begin
  perform ugc_private.reelora_assert_admin();
  if p_limit is null or p_limit < 1 or p_limit > 100 then raise exception 'invalid_limit'; end if;
  if p_visibility is null or p_visibility not in ('', 'draft', 'listed', 'published', 'hidden') then raise exception 'invalid_visibility'; end if;
  if p_tier is null or p_tier not in ('', 'economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_query is null or length(p_query) > 200 or p_after is null or length(p_after) > 160 then raise exception 'invalid_filter'; end if;
  with rows as (
    select v.*, i.status as integration_status, i.blockers as integration_blockers
    from saas_ugc.studio_commercial_catalog_v v
    left join saas_ugc.studio_model_integrations i on i.model_id = v.id
    where (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id || ' ' || v.provider_category), lower(p_query)) > 0)
      and (p_category = '' or v.category_key = p_category) and (p_tier = '' or v.tier = p_tier)
      and (p_visibility = '' or v.visibility = p_visibility)
      and v.provider_model_id collate "C" > p_after collate "C"
    order by v.provider_model_id collate "C" limit p_limit
  ), counts as (
    select count(*) filter (where visibility = 'draft') as draft, count(*) filter (where visibility = 'listed') as listed,
      count(*) filter (where visibility = 'published') as published, count(*) filter (where visibility = 'hidden') as hidden,
      count(*) filter (where operational) as operational, count(*) filter (where priced) as priced,
      count(*) filter (where technical_available) as technical_ready, count(*) filter (where pricing_available) as pricing_available,
      count(*) filter (where availability_state = 'available') as available, count(*) filter (where availability_state = 'configured') as configured,
      count(*) filter (where availability_state = 'discovered') as discovered, count(*) filter (where availability_state = 'unavailable') as unavailable,
      count(*) filter (where availability_state = 'pricing_unavailable') as pricing_unavailable,
      count(*) filter (where availability_state = 'configuration_error') as configuration_error,
      count(*) filter (where generation_tested) as generation_tested, count(*) as total
    from saas_ugc.studio_commercial_catalog_v
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'provider_model_id', r.provider_model_id, 'display_name', r.display_name, 'provider_name', r.provider_name, 'provider_category', r.provider_category,
      'category_key', r.category_key, 'tier', r.tier, 'visibility', r.visibility, 'description', r.description, 'priced', r.priced, 'verified', r.verified,
      'generation_tested', r.generation_tested, 'enabled', r.enabled, 'integration_prepared', r.integration_prepared, 'api_available', r.api_available,
      'technical_available', r.technical_available, 'pricing_available', r.pricing_available, 'configured', r.configured, 'operational', r.operational,
      'ready_runtime', r.ready_runtime, 'integration_status', r.integration_status,
      'integration_blockers', coalesce(r.integration_blockers, '[]'::jsonb),
      'availability_state', r.availability_state, 'credits', r.credits,
      'credits_from', case when r.billing = 'free' then 0 when r.priced then ugc_private.studio_credits_for_margin(r.max_cost_usd) else null end,
      'output_kind', r.output_kind, 'billing', r.billing, 'max_cost_usd', r.max_cost_usd, 'margin_target', coalesce(r.margin_target, s.margin_target),
      'extendable', exists (select 1 from saas_ugc.studio_extension_capabilities ec where ec.model_id = r.id)
    ) order by r.provider_model_id collate "C") from rows r cross join saas_ugc.studio_pricing_settings s), '[]'::jsonb),
    'counts', to_jsonb((select c from counts c)),
    'pricing', (select jsonb_build_object('margin_target', s.margin_target, 'usd_to_xof', s.usd_to_xof, 'credit_value_xof', s.credit_value_xof, 'processing_cost_usd', s.processing_cost_usd, 'updated_at', s.updated_at) from saas_ugc.studio_pricing_settings s),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('category_key', c.category_key, 'label', c.label_fr, 'open', c.is_open) order by c.sort_order) from saas_ugc.studio_commercial_categories c), '[]'::jsonb),
    'category_counts', coalesce((select jsonb_agg(jsonb_build_object(
      'category_key', c.category_key, 'label', c.label_fr, 'open', c.is_open,
      'total', coalesce(x.total, 0), 'prepared', coalesce(x.prepared, 0), 'ready_runtime', coalesce(x.ready, 0),
      'operational', coalesce(x.operational, 0)
    ) order by c.sort_order)
    from saas_ugc.studio_commercial_categories c
    left join (
      select category_key, count(*) as total,
        count(*) filter (where integration_prepared) as prepared,
        count(*) filter (where ready_runtime) as ready,
        count(*) filter (where operational) as operational
      from saas_ugc.studio_commercial_catalog_v group by category_key
    ) x on x.category_key = c.category_key), '[]'::jsonb)
  ) into result;
  return result;
end $function$;
