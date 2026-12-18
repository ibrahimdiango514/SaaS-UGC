-- Certains modèles à tarification dynamique ont un coût catalogue de base
-- inférieur au coût réellement estimé par MuAPI pour les paramètres autorisés.
-- Le plafond `max_cost_usd` doit couvrir la combinaison maximale mesurée, sinon
-- tout devis valide est refusé (QUOTE_UNAVAILABLE). Le prix indicatif « Dès »
-- reste calculé sur le coût minimum mesuré, stocké dans `credit_pricing`.
--
-- Mesures MuAPI (estimate-cost, 16/12/2026) :
--   flux-3-video-extend       : 1,25 USD (5 s, 720p) -> 8,40 USD (20 s, 1080p)
--   happywan-prime-extend     : 0,375 USD (5 s, 480p) -> 13,50 USD (45 s, 1080p)
--   ltx-2.3-video-extend      : 0,13 USD (1 s) -> 2,60 USD (20 s)

create or replace function public.studio_prepare_runtime(p_model_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  m saas_ugc.studio_ai_models%rowtype; i saas_ugc.studio_model_integrations%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  v_cost numeric; v_billing text; v_credits integer; v_quota text; v_output text;
  v_estimate text; v_changed boolean := false; v_ready boolean := false;
  v_state text; v_missing text[] := '{}'; v_expected text;
  v_cap numeric; v_min_cost numeric;
begin
  if coalesce(auth.role(), '') not in ('service_role') then
    if not saas_ugc.ugc_is_admin() then raise exception 'forbidden'; end if;
  end if;
  select * into m from saas_ugc.studio_ai_models where id = p_model_id for update;
  if not found then raise exception 'unknown_model'; end if;
  select * into i from saas_ugc.studio_model_integrations where model_id = p_model_id;
  if not found or i.status is distinct from 'integration_prepared' then raise exception 'integration_not_prepared'; end if;
  if i.protocol is null then raise exception 'protocol_missing'; end if;
  if coalesce((i.stages->>'endpoint_confirmed')::boolean, false) is not true then raise exception 'endpoint_unverified'; end if;
  if m.provider_pricing is null then raise exception 'provider_pricing_missing'; end if;
  v_cost := (m.provider_pricing->>'cost_usd')::numeric;
  v_billing := coalesce(nullif(m.provider_pricing->>'billing', ''), case when v_cost = 0 then 'free' else 'metered' end);
  v_estimate := m.provider_pricing->>'estimate_path';
  v_expected := '/api/v1/models/' || m.provider_model_id || '/estimate-cost';
  if v_estimate is null or v_estimate <> v_expected then raise exception 'estimate_endpoint_missing'; end if;
  if v_billing = 'free' then
    if v_cost is distinct from 0 then raise exception 'free_cost_invalid'; end if;
  elsif v_cost is null or v_cost <= 0 then raise exception 'cost_invalid'; end if;
  v_quota := case
    when m.category in ('Video to Video', 'Image to Video', 'Text to Video', 'Audio to Video') then 'video'
    when m.category in ('Text to Image', 'Image to Image', 'Image to 3D', 'Text to 3D') then 'image'
    when m.category in ('Text to Audio', 'Audio to Audio', 'Video to Audio') then 'audio'
    when m.category = 'Text to Text' then 'script'
    when m.category in ('Lora Support', 'Training') then 'lora'
    else 'other' end;
  v_output := case when i.protocol in ('muapi_output_text_v1', 'muapi_output_json_v1') then 'text' else 'media' end;
  insert into saas_ugc.studio_runtime_configs(model_id) values (p_model_id) on conflict do nothing;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id for update;

  -- Plafond mesuré (ou coût catalogue par défaut) et coût minimum indicatif.
  v_cap := v_cost;
  v_min_cost := v_cost;
  if jsonb_typeof(c.credit_pricing) = 'object' then
    if (c.credit_pricing->>'max_cost_usd') ~ '^[0-9]+(\.[0-9]+)?$' then
      v_cap := greatest(v_cap, (c.credit_pricing->>'max_cost_usd')::numeric);
    end if;
    if (c.credit_pricing->>'min_cost_usd') ~ '^[0-9]+(\.[0-9]+)?$' then
      v_min_cost := (c.credit_pricing->>'min_cost_usd')::numeric;
    end if;
  end if;
  if v_billing = 'free' then
    v_credits := 0;
  else
    v_credits := ugc_private.studio_credits_for_margin(v_min_cost);
  end if;

  v_ready := m.account_access = 'available' and m.public_catalog_present
    and m.provider_enabled is true and m.coming_soon is not true
    and i.status = 'integration_prepared' and i.spec_hash = ugc_private.studio_spec_hash(p_model_id)
    and v_estimate = v_expected and (v_billing = 'free' or coalesce(v_cost, 0) > 0)
    and (ugc_private.studio_billing_mode() = 'credits' or coalesce(array_length(c.allowed_plans, 1), 0) > 0)
    and exists (select 1 from saas_ugc.studio_runtime_limits where id and enabled);
  if c.credits is distinct from v_credits or c.max_cost_usd is distinct from v_cap
     or c.quota_kind is distinct from v_quota or c.output_kind is distinct from v_output
     or c.estimate_path is distinct from v_estimate or c.billing is distinct from v_billing
     or c.adapter is distinct from 'muapi_prediction_v1' or (v_ready and not c.enabled) then
    update saas_ugc.studio_runtime_configs set
      credits = v_credits, max_cost_usd = v_cap, quota_kind = v_quota, output_kind = v_output,
      estimate_path = v_estimate, billing = v_billing, adapter = 'muapi_prediction_v1',
      enabled = v_ready, revision = revision + 1, updated_at = now()
    where model_id = p_model_id;
    v_changed := true;
  elsif not v_ready and c.enabled then
    update saas_ugc.studio_runtime_configs set enabled = false, revision = revision + 1, updated_at = now() where model_id = p_model_id;
    v_changed := true;
  end if;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  if m.account_access is distinct from 'available' then v_missing := array_append(v_missing, 'ACCESS_UNCONFIRMED'); end if;
  if not v_ready then v_missing := array_append(v_missing, 'CONFIGURATION_INCOMPLETE'); end if;
  if c.verified_at is null then v_missing := array_append(v_missing, 'PAID_VALIDATION_NOT_PERFORMED'); end if;
  select availability_state into v_state from saas_ugc.studio_commercial_catalog_v where id = p_model_id;
  return jsonb_build_object('model_id', p_model_id, 'changed', v_changed, 'credits', c.credits, 'max_cost_usd', c.max_cost_usd,
    'quota_kind', c.quota_kind, 'output_kind', c.output_kind, 'estimate_path', c.estimate_path,
    'revision', c.revision, 'enabled', c.enabled, 'verified', c.verified_at is not null,
    'access_confirmed', m.account_access = 'available', 'estimate_declared', c.estimate_path is not null,
    'state', v_state, 'remaining', to_jsonb(v_missing));
end $function$;

create or replace function public.studio_shop_models(p_category text DEFAULT ''::text, p_tier text DEFAULT ''::text, p_query text DEFAULT ''::text, p_limit integer DEFAULT 24, p_offset integer DEFAULT 0)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare v_credit_value numeric := 100;
begin
  if auth.role() is distinct from 'service_role' and auth.uid() is null then raise exception 'forbidden'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 60 or p_offset is null or p_offset < 0 or p_offset > 5000 then raise exception 'invalid_pagination'; end if;
  if p_tier is null or p_tier not in ('', 'economy', 'standard', 'premium') then raise exception 'invalid_tier'; end if;
  if p_query is null or length(p_query) > 200 then raise exception 'invalid_query'; end if;
  select credit_value_xof into v_credit_value from saas_ugc.studio_pricing_settings where id;
  return jsonb_build_object(
    'total', (select count(*) from saas_ugc.studio_commercial_catalog_v v where v.visibility in ('listed','published')
      and (p_category = '' or v.category_key = p_category) and (p_tier = '' or v.tier = p_tier)
      and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)),
    'items', coalesce((
      select jsonb_agg(to_jsonb(x) order by x.ready desc, x.sort_order, x.display_name) from (
        select v.provider_model_id, v.display_name, v.category_key, v.tier,
          coalesce(v.description, v.provider_description) as description, v.provider_category, v.output_kind, v.billing,
          v.operational as ready,
          case when v.visibility = 'published' and v.operational then 'operational'
               when v.visibility = 'published' then 'configuration_pending' else 'soon' end as availability,
          (v.billing = 'free') as free, v.availability_state,
          (case when v.billing = 'free' then 0 when v.priced then coalesce(v.credits, ugc_private.studio_credits_for_margin(v.max_cost_usd)) else null end) as credits_from,
          (case when v.billing = 'free' then 0 when v.priced then coalesce(v.credits, ugc_private.studio_credits_for_margin(v.max_cost_usd)) * v_credit_value else null end) as price_from_xof,
          ugc_private.studio_schema_capabilities(m.input_schema) as capabilities,
          exists (select 1 from saas_ugc.studio_extension_capabilities ec
                  join saas_ugc.studio_runtime_configs rc on rc.model_id = ec.model_id
                  where ec.model_id = v.id and coalesce(rc.enabled, false)) as extendable,
          v.sort_order
        from saas_ugc.studio_commercial_catalog_v v join saas_ugc.studio_ai_models m on m.id = v.id
        where v.visibility in ('listed','published')
          and (p_category = '' or v.category_key = p_category) and (p_tier = '' or v.tier = p_tier)
          and (p_query = '' or strpos(lower(v.display_name || ' ' || v.provider_model_id), lower(p_query)) > 0)
        order by v.operational desc, v.sort_order, v.display_name limit p_limit offset p_offset
      ) x), '[]'::jsonb));
end $function$;

-- Coûts mesurés pour les trois modèles Extend à tarification dynamique.
update saas_ugc.studio_runtime_configs c
   set credit_pricing = jsonb_build_object('min_cost_usd', x.min_cost, 'max_cost_usd', x.max_cost, 'measured_at', now()),
       max_cost_usd = x.max_cost,
       credits = ugc_private.studio_credits_for_margin(x.min_cost),
       revision = c.revision + 1,
       updated_at = now()
  from saas_ugc.studio_ai_models m,
       (values
         ('flux-3-video-extend', 1.25, 8.40),
         ('happywan-prime-extend', 0.375, 13.50),
         ('ltx-2.3-video-extend', 0.13, 2.60)
       ) as x(provider_model_id, min_cost, max_cost)
 where m.id = c.model_id and m.provider_model_id = x.provider_model_id;
