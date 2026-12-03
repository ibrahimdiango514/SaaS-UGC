-- Affichage du catalogue complet dans le Studio (dérogation écrite du 2026-12-01 :
-- l'affichage est autorisé, la dépense ne l'est pas). Lecture seule : aucune
-- écriture, aucune activation, aucun studio_enabled touché.

create or replace function public.studio_catalogue_page(
  p_query text default '', p_category text default '', p_after text default '', p_limit integer default 200
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_total integer;
  v_items jsonb;
  v_next text;
  v_categories jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated';
  end if;
  if p_query is null or length(p_query) > 200
     or p_category is null or length(p_category) > 100
     or p_after is null or length(p_after) > 160
     or p_limit is null or p_limit < 1 or p_limit > 300 then
    raise exception 'invalid_filter';
  end if;

  with filtered as (
    select m.provider_model_id, m.display_name, m.category, m.coming_soon,
           m.public_catalog_present, m.integration_status, m.studio_enabled,
           v.cost_usd, v.cost_currency, v.synced_at as price_read_at
    from saas_ugc.studio_ai_models m
    left join saas_ugc.ugc_video_models v on v.model_id = m.provider_model_id
    where m.provider_key = 'muapi'
      and (p_query = '' or strpos(lower(m.provider_model_id || ' ' || m.display_name || ' ' || m.category), lower(p_query)) > 0)
      and (p_category = '' or m.category = p_category)
  ), page as (
    select * from filtered
    where p_after = '' or provider_model_id collate "C" > p_after collate "C"
    order by provider_model_id collate "C"
    limit p_limit
  )
  select
    (select count(*) from filtered),
    coalesce((select jsonb_agg(jsonb_build_object(
        'id', provider_model_id,
        'nom', display_name,
        'categorie', category,
        'prix_usd', cost_usd,
        'devise', coalesce(cost_currency, 'USD'),
        'prix_lu_le', price_read_at,
        'bientot', (coming_soon or not public_catalog_present or coalesce(integration_status, '') not in ('integrated', 'e2e_verified'))
      ) order by provider_model_id collate "C") from page), '[]'::jsonb),
    case when (select count(*) from page) = p_limit then (select max(provider_model_id) collate "C" from page) else null end,
    coalesce((select jsonb_agg(jsonb_build_object('categorie', category, 'total', n) order by category)
      from (select category, count(*)::int as n from filtered group by category) c), '[]'::jsonb)
  into v_total, v_items, v_next, v_categories;

  return jsonb_build_object('total', v_total, 'items', v_items, 'next_cursor', v_next, 'categories', v_categories);
end $$;

revoke all on function public.studio_catalogue_page(text, text, text, integer) from public, anon;
grant execute on function public.studio_catalogue_page(text, text, text, integer) to authenticated;
