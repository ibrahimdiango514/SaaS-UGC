-- [ACCORD 1] du 2026-12-01 : prix, motifs et action par ligne dans la lecture admin.
-- Additif : nouvelle table de journal des devis + lecture enrichie. Aucune donnée métier
-- modifiée, aucun studio_enabled touché, aucune activation.

create table if not exists saas_ugc.studio_model_quotes (
  id uuid primary key default gen_random_uuid(),
  model_id uuid not null references saas_ugc.studio_ai_models(id) on delete cascade,
  provider_model_id text not null,
  params jsonb not null default '{}'::jsonb,
  amount_usd numeric(12,6),
  currency text,
  http_status integer,
  outcome text not null check (outcome in ('quoted','price_missing','error')),
  error_code text,
  provider_request_id text,
  read_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists studio_model_quotes_model_idx
  on saas_ugc.studio_model_quotes (model_id, read_at desc);
alter table saas_ugc.studio_model_quotes enable row level security;
revoke all on saas_ugc.studio_model_quotes from public, anon, authenticated;

create or replace function ugc_private.studio_catalog_admin_page(
  p_query text, p_category text, p_status text, p_after text, p_limit integer
) returns jsonb language sql stable security definer set search_path = '' as $$
  with base as (
    select m.provider_model_id, m.provider_key, m.display_name, m.category,
           m.public_catalog_present, m.account_access, m.integration_status,
           m.studio_enabled, m.adapter_key,
           d.status as detail_status, d.http_status as detail_http_status,
           m.coming_soon, m.last_seen_at,
           v.cost_usd, v.cost_currency, v.synced_at as price_read_at,
           (m.metadata->>'dynamic_pricing')::boolean as dynamic_pricing,
           coalesce(i.blockers, '[]'::jsonb) as blockers,
           i.status as integration_detail_status,
           q.amount_usd as quoted_amount_usd, q.read_at as quoted_at,
           (c.verified_at is not null and c.verified_hash = ugc_private.studio_spec_hash(m.id)) as tested,
           c.verified_at, c.credits, c.max_cost_usd
    from saas_ugc.studio_ai_models m
    left join saas_ugc.studio_ai_model_details d on d.model_id = m.id
    left join saas_ugc.ugc_video_models v on v.model_id = m.provider_model_id
    left join saas_ugc.studio_model_integrations i on i.model_id = m.id
    left join saas_ugc.studio_runtime_configs c on c.model_id = m.id
    left join lateral (
      select amount_usd, read_at from saas_ugc.studio_model_quotes
      where model_id = m.id and amount_usd is not null
      order by read_at desc limit 1
    ) q on true
    where m.provider_key = 'muapi'
      and (p_query = '' or strpos(lower(m.provider_model_id || ' ' || m.display_name || ' ' || m.category), lower(p_query)) > 0)
      and (p_category = '' or m.category = p_category)
      and (p_status = ''
           or m.integration_status = p_status
           or (p_status = 'enabled' and m.studio_enabled)
           or (p_status = 'disabled' and not m.studio_enabled)
           or (p_status = 'missing' and not m.public_catalog_present))
  ), with_action as (
    select b.*,
      case
        when b.coming_soon then 'coming_soon'
        when b.cost_usd is null then 'price_unpublished'
        when b.quoted_amount_usd is not null and b.tested then 'activate'
        when b.quoted_amount_usd is not null then 'real_test'
        else 'devis'
      end as action_key
    from base b
  ), labelled as (
    select w.*,
      case w.action_key
        when 'coming_soon' then 'Annoncé « bientôt disponible » : aucune action possible.'
        when 'price_unpublished' then 'Prix non publié par le fournisseur : aucun devis possible.'
        when 'activate' then 'Devis vérifié et test réel réussi : activation possible (administrateur).'
        when 'real_test' then 'Devis vérifié : lancer le test réel avant activation.'
        else 'Prix catalogue ' || to_char(w.cost_usd, 'FM999990.0000') || ' USD non vérifié : lancer le devis.'
      end as action_label
    from with_action w
  ), page as (
    select * from labelled where provider_model_id collate "C" > p_after collate "C"
    order by provider_model_id collate "C" limit p_limit
  )
  select jsonb_build_object(
    'total', (select count(*) from labelled),
    'items', coalesce((select jsonb_agg(to_jsonb(page) order by provider_model_id collate "C") from page), '[]'::jsonb),
    'next_cursor', case when (select count(*) from page) = p_limit and exists (
        select 1 from labelled where provider_model_id collate "C" > (select provider_model_id from page order by provider_model_id collate "C" desc limit 1) collate "C"
      ) then (select provider_model_id from page order by provider_model_id collate "C" desc limit 1) else null end
  );
$$;
revoke all on function ugc_private.studio_catalog_admin_page(text, text, text, text, integer) from public, anon, authenticated;

create or replace function public.studio_catalog_admin_models(
  p_query text default '', p_category text default '', p_status text default '',
  p_after text default '', p_limit integer default 50
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  if p_query is null or length(p_query) > 200 or p_category is null or length(p_category) > 100
    or p_status is null or p_status not in ('','catalog_only','partial','integrated','e2e_verified','enabled','disabled','missing')
    or p_after is null or length(p_after) > 160 or p_limit is null or p_limit < 1 or p_limit > 100 then
    raise exception 'invalid_filter';
  end if;
  return ugc_private.studio_catalog_admin_page(p_query, p_category, p_status, p_after, p_limit);
end $$;
