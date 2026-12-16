-- SORAHNEX Studio — disponibilité sans génération payante préalable.
--
-- La publication repose sur l'accès API attesté, l'endpoint déclaré, le schéma
-- et l'adaptateur validés, le coût fournisseur et le devis estimate-cost.
-- `verified_at` / `verified_hash` restent enregistrés quand une génération réelle
-- a été testée : c'est une information de fiabilité, plus un verrou.

begin;

-- 1. Activation : preuves techniques et tarifaires, sans test payant -----------
create or replace function ugc_private.studio_runtime_config_guard()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_access text; v_present boolean; v_enabled boolean; v_soon boolean;
  v_integration boolean; v_protocol text; v_quota text; v_output text;
  v_billing text; v_expected text;
  m saas_ugc.studio_ai_models%rowtype;
begin
  if new.enabled and not coalesce(old.enabled, false) then
    select * into m from saas_ugc.studio_ai_models where id = new.model_id;
    if not found then raise exception 'model_not_found'; end if;
    if m.account_access is distinct from 'available' then raise exception 'access_unconfirmed'; end if;
    if m.public_catalog_present is not true or m.provider_enabled is not true or m.coming_soon is true then
      raise exception 'provider_unavailable';
    end if;
    select (i.status = 'integration_prepared' and i.spec_hash = ugc_private.studio_spec_hash(new.model_id)
              and coalesce((i.stages->>'endpoint_confirmed')::boolean, false)),
           i.protocol
      into v_integration, v_protocol
      from saas_ugc.studio_model_integrations i where i.model_id = new.model_id;
    if coalesce(v_integration, false) is not true or v_protocol is null then
      raise exception 'integration_not_prepared';
    end if;
    v_expected := '/api/v1/models/' || m.provider_model_id || '/estimate-cost';
    if new.estimate_path is distinct from v_expected then raise exception 'estimate_endpoint_unverified'; end if;
    if new.adapter is distinct from 'muapi_prediction_v1' then raise exception 'adapter_unverified'; end if;
    if new.quota_kind is null or new.output_kind is null then raise exception 'configuration_incomplete'; end if;
    if new.billing = 'free' then
      if new.max_cost_usd is distinct from 0 then raise exception 'pricing_required'; end if;
    else
      if new.max_cost_usd is null or new.max_cost_usd <= 0 then raise exception 'pricing_required'; end if;
    end if;
    if ugc_private.studio_billing_mode() <> 'credits'
       and coalesce(array_length(new.allowed_plans, 1), 0) = 0 then
      raise exception 'plans_required';
    end if;
    if not exists (select 1 from saas_ugc.studio_runtime_limits where id and enabled) then
      raise exception 'runtime_disabled';
    end if;
  end if;
  return new;
end $$;
revoke all on function ugc_private.studio_runtime_config_guard() from public, anon, authenticated;
drop trigger if exists studio_runtime_config_guard on saas_ugc.studio_runtime_configs;
create trigger studio_runtime_config_guard
  before update of enabled on saas_ugc.studio_runtime_configs
  for each row execute function ugc_private.studio_runtime_config_guard();

-- 2. Préparation runtime : configure, tarife et active si prêt -----------------
create or replace function public.studio_prepare_runtime(p_model_id uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  m saas_ugc.studio_ai_models%rowtype;
  i saas_ugc.studio_model_integrations%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  v_cost numeric; v_billing text; v_credits integer; v_quota text; v_output text;
  v_estimate text; v_changed boolean := false; v_ready boolean := false;
  v_state text; v_missing text[] := '{}'; v_expected text;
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
  v_output := case when i.protocol = 'muapi_output_text_v1' or i.protocol = 'muapi_output_json_v1' then 'text' else 'media' end;
  v_credits := case when v_billing = 'free' then 0 else ugc_private.studio_credits_for_margin(v_cost) end;

  insert into saas_ugc.studio_runtime_configs(model_id) values (p_model_id) on conflict do nothing;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id for update;

  v_ready := m.account_access = 'available' and m.public_catalog_present
    and m.provider_enabled is true and m.coming_soon is not true
    and i.status = 'integration_prepared' and i.spec_hash = ugc_private.studio_spec_hash(p_model_id)
    and v_estimate = v_expected and (v_billing = 'free' or coalesce(v_cost, 0) > 0)
    and (ugc_private.studio_billing_mode() = 'credits' or coalesce(array_length(c.allowed_plans, 1), 0) > 0)
    and exists (select 1 from saas_ugc.studio_runtime_limits where id and enabled);

  if c.credits is distinct from v_credits or c.max_cost_usd is distinct from v_cost
     or c.quota_kind is distinct from v_quota or c.output_kind is distinct from v_output
     or c.estimate_path is distinct from v_estimate or c.billing is distinct from v_billing
     or c.adapter is distinct from 'muapi_prediction_v1'
     or (v_ready and not c.enabled) then
    update saas_ugc.studio_runtime_configs set
      credits = v_credits, max_cost_usd = v_cost, quota_kind = v_quota, output_kind = v_output,
      estimate_path = v_estimate, billing = v_billing, adapter = 'muapi_prediction_v1',
      enabled = v_ready, revision = revision + 1, updated_at = now()
    where model_id = p_model_id;
    v_changed := true;
  elsif not v_ready and c.enabled then
    update saas_ugc.studio_runtime_configs set enabled = false, revision = revision + 1, updated_at = now()
    where model_id = p_model_id;
    v_changed := true;
  end if;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;

  if m.account_access is distinct from 'available' then v_missing := array_append(v_missing, 'ACCESS_UNCONFIRMED'); end if;
  if not v_ready then v_missing := array_append(v_missing, 'CONFIGURATION_INCOMPLETE'); end if;
  if c.verified_at is null then v_missing := array_append(v_missing, 'PAID_VALIDATION_NOT_PERFORMED'); end if;
  v_state := case when c.enabled then 'priced' when v.ready then 'available' else 'configuration_error' end;

  select case
    when visibility = 'published' and enabled then 'published' else availability_state end
    into v_state from saas_ugc.studio_commercial_catalog_v where id = p_model_id;

  return jsonb_build_object(
    'model_id', p_model_id, 'changed', v_changed, 'credits', c.credits, 'max_cost_usd', c.max_cost_usd,
    'quota_kind', c.quota_kind, 'output_kind', c.output_kind, 'estimate_path', c.estimate_path,
    'revision', c.revision, 'enabled', c.enabled, 'verified', c.verified_at is not null,
    'access_confirmed', m.account_access = 'available', 'estimate_declared', c.estimate_path is not null,
    'state', v_state, 'remaining', to_jsonb(v_missing));
end $$;
revoke all on function public.studio_prepare_runtime(uuid) from public, anon;
grant execute on function public.studio_prepare_runtime(uuid) to authenticated, service_role;

create or replace function public.studio_prepare_runtime_batch(p_limit integer default 500)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record; v_configured integer := 0; v_enabled integer := 0; v_reasons jsonb := '{}'::jsonb;
  v_scanned integer := 0; v_step text;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    if not saas_ugc.ugc_is_admin() then raise exception 'forbidden'; end if;
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 5000 then raise exception 'invalid_limit'; end if;
  for r in
    select m.id from saas_ugc.studio_ai_models m
      join saas_ugc.studio_model_integrations i on i.model_id = m.id
     where i.status = 'integration_prepared'
     order by m.provider_model_id
     limit p_limit
  loop
    v_scanned := v_scanned + 1;
    begin
      perform public.studio_prepare_runtime(r.id);
      v_configured := v_configured + 1;
      if (select enabled from saas_ugc.studio_runtime_configs where model_id = r.id) then
        v_enabled := v_enabled + 1;
      end if;
    exception when others then
      get stacked diagnostics v_step = message_text;
      v_reasons := jsonb_set(v_reasons, array[v_step], to_jsonb(coalesce((v_reasons->>v_step)::integer, 0) + 1));
    end;
  end loop;
  return jsonb_build_object('scanned', v_scanned, 'configured', v_configured,
    'enabled', v_enabled, 'refused', v_scanned - v_configured, 'reasons', v_reasons);
end $$;
revoke all on function public.studio_prepare_runtime_batch(integer) from public, anon;
grant execute on function public.studio_prepare_runtime_batch(integer) to authenticated, service_role;

-- 3. Devis et démarrage : même règle de marge, plus de verrou payant -----------
create or replace function public.studio_runtime_issue_quote(
  p_user_id uuid, p_model_id uuid, p_params jsonb, p_cost numeric, p_hash text, p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare c saas_ugc.studio_runtime_configs%rowtype; q saas_ugc.studio_runtime_quotes%rowtype;
  m saas_ugc.studio_ai_models%rowtype; v_credits integer; v_expected text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  select * into m from saas_ugc.studio_ai_models where id = p_model_id;
  if not found then raise exception 'quote_unavailable'; end if;
  v_expected := '/api/v1/models/' || m.provider_model_id || '/estimate-cost';
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  if not found or not c.enabled
     or c.estimate_path is distinct from v_expected
     or c.revision is distinct from p_revision
     or p_hash is distinct from ugc_private.studio_spec_hash(p_model_id)
     or p_cost is null or p_cost < 0 or p_cost > c.max_cost_usd
     or (c.billing = 'free' and p_cost <> 0)
     or (c.billing <> 'free' and p_cost <= 0)
     or p_params is null or jsonb_typeof(p_params) <> 'object'
     or octet_length(p_params::text) > 131072
     or not exists (select 1 from saas_ugc.studio_commercial_models cm
                    where cm.model_id = p_model_id and cm.visibility = 'published')
     or not exists (select 1 from saas_ugc.studio_ai_models mm where mm.id = p_model_id
                    and mm.account_access = 'available' and mm.public_catalog_present
                    and mm.provider_enabled is true and mm.coming_soon is not true)
  then raise exception 'quote_unavailable'; end if;
  if not (select enabled from saas_ugc.studio_runtime_limits where id) then raise exception 'runtime_disabled'; end if;
  v_credits := case when c.billing = 'free' then 0 else ugc_private.studio_credits_for_margin(p_cost) end;
  insert into saas_ugc.studio_runtime_quotes
    (user_id, model_id, params, spec_hash, config_revision, credits, estimated_usd, pricing_version)
  values (p_user_id, p_model_id, p_params, p_hash, p_revision, v_credits, p_cost, 'marge50-majoration100-v3')
  returning * into q;
  return jsonb_build_object('quote_id', q.id, 'credits', q.credits, 'expires_at', q.expires_at,
    'cost_usd', q.estimated_usd, 'pricing_version', q.pricing_version);
end $$;
revoke all on function public.studio_runtime_issue_quote(uuid, uuid, jsonb, numeric, text, integer) from public, anon;
grant execute on function public.studio_runtime_issue_quote(uuid, uuid, jsonb, numeric, text, integer) to service_role;

create or replace function public.studio_runtime_start(p_quote_id uuid, p_request_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q saas_ugc.studio_runtime_quotes%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  j saas_ugc.studio_runtime_jobs%rowtype;
  lim saas_ugc.studio_runtime_limits%rowtype;
  m saas_ugc.studio_ai_models%rowtype;
  ctx jsonb; jid uuid := gen_random_uuid(); v_mode text := ugc_private.studio_billing_mode();
  v_available bigint; v_credits integer; v_expected text;
begin
  ctx := public.studio_runtime_access();
  perform pg_advisory_xact_lock(hashtext('studio-start-' || uid::text));
  select * into j from saas_ugc.studio_runtime_jobs
   where user_id = uid and (request_key = p_request_key or quote_id = p_quote_id);
  if found then return jsonb_build_object('id', j.id, 'new', false); end if;
  select * into q from saas_ugc.studio_runtime_quotes
   where id = p_quote_id and user_id = uid for update;
  if not found or q.expires_at <= now() then raise exception 'quote_expired'; end if;
  select * into c from saas_ugc.studio_runtime_configs where model_id = q.model_id for update;
  select * into m from saas_ugc.studio_ai_models where id = q.model_id;
  if not found then raise exception 'model_unavailable'; end if;
  v_expected := '/api/v1/models/' || m.provider_model_id || '/estimate-cost';
  v_credits := case when c.billing = 'free' then 0 else ugc_private.studio_credits_for_margin(q.estimated_usd) end;
  if c.model_id is null or not c.enabled
     or c.max_cost_usd is null or c.estimate_path is distinct from v_expected
     or c.revision <> q.config_revision
     or q.spec_hash is distinct from ugc_private.studio_spec_hash(q.model_id)
     or q.credits <> v_credits
     or (v_mode <> 'credits' and not ((ctx->>'plan') = any (c.allowed_plans)))
     or not exists (select 1 from saas_ugc.studio_commercial_models cm
                    where cm.model_id = q.model_id and cm.visibility = 'published')
     or m.account_access is distinct from 'available'
     or m.public_catalog_present is not true or m.provider_enabled is not true or m.coming_soon is true
  then raise exception 'model_unavailable'; end if;

  select * into lim from saas_ugc.studio_runtime_limits where id for update;
  if not lim.enabled or q.estimated_usd > c.max_cost_usd then raise exception 'runtime_disabled'; end if;
  if (select count(*) from saas_ugc.studio_runtime_jobs
       where user_id = uid and status in ('submitting', 'processing', 'uncertain')) >= 3
  then raise exception 'concurrency_limit'; end if;
  if q.credits > 0 then
    v_available := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
    if v_available < q.credits then raise exception 'insufficient_credits'; end if;
  end if;
  if v_mode <> 'credits' then
    perform public.reelora_consume_quota(c.quota_kind, jid, '{"source":"studio_universal"}'::jsonb);
  end if;
  if q.credits > 0 then
    perform ugc_private.apply_wallet_delta(uid, 'reserve', -q.credits::bigint, q.credits::bigint,
      'studio:reserve:' || jid::text, 'Réservation Studio universel', jsonb_build_object('studio_job_id', jid));
  end if;
  insert into saas_ugc.studio_runtime_jobs
    (id, user_id, workspace_id, quote_id, request_key, model_id, status, credits, estimated_usd, quota_kind)
  values (jid, uid, (ctx->>'workspace_id')::uuid, q.id, p_request_key, q.model_id, 'submitting',
     q.credits, q.estimated_usd, c.quota_kind);
  update saas_ugc.studio_runtime_jobs set output_kind = c.output_kind where id = jid;
  return jsonb_build_object('id', jid, 'new', true);
end $$;
revoke all on function public.studio_runtime_start(uuid, uuid) from public, anon;
grant execute on function public.studio_runtime_start(uuid, uuid) to authenticated, service_role;

-- 4. Modèle runtime : informations commerciales et niveau ---------------------
create or replace function public.studio_runtime_models(
  p_after text default '', p_query text default '', p_category text default '', p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
 if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
 if p_limit is null or p_limit<1 or p_limit>100 or p_after is null or p_query is null or length(p_query)>200 then raise exception 'invalid_pagination'; end if;
 return jsonb_build_object('total',(select count(*) from saas_ugc.studio_ai_models where provider_key='muapi'),
 'items',coalesce((select jsonb_agg(to_jsonb(x) order by x.provider_model_id collate "C") from (
   select m.*, to_jsonb(c) as runtime_config, ugc_private.studio_spec_hash(m.id) as spec_hash,
     (select enabled from saas_ugc.studio_runtime_limits where id) as runtime_enabled,
     (select jsonb_build_object('category_key', cm.category_key, 'tier', cm.tier, 'visibility', cm.visibility,
        'display_name', coalesce(nullif(cm.commercial_name,''), m.display_name),
        'description', coalesce(cm.commercial_description, m.description),
        'sort_order', cm.sort_order)
      from saas_ugc.studio_commercial_models cm where cm.model_id = m.id) as commercial
   from saas_ugc.studio_ai_models m left join saas_ugc.studio_runtime_configs c on c.model_id=m.id
   where m.provider_key='muapi' and m.provider_model_id collate "C">p_after collate "C"
     and (p_query='' or strpos(lower(m.provider_model_id||' '||m.display_name||' '||m.category||' muapi '||coalesce(m.description,'')),lower(p_query))>0)
     and (p_category='' or m.category=p_category)
   order by m.provider_model_id collate "C" limit p_limit
 ) x),'[]'::jsonb),
 'categories',(select jsonb_object_agg(category,n) from(select category,count(*) n from saas_ugc.studio_ai_models where provider_key='muapi' group by category)x));
end $$;
revoke all on function public.studio_runtime_models(text, text, text, integer) from public, anon;
grant execute on function public.studio_runtime_models(text, text, text, integer) to authenticated, service_role;

create or replace function public.studio_runtime_access()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid(); ws uuid; v_mode text := ugc_private.studio_billing_mode();
  v_plan text; v_credits bigint; v_reserved bigint; v_credit_value numeric := 100;
begin
  perform ugc_private.reelora_assert_active();
  v_credits := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
  v_reserved := coalesce((select w.reserved_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
  if v_mode = 'subscription' then
    select p.plan_key into v_plan from saas_ugc.ugc_subscriptions s
      join saas_ugc.ugc_plans p on p.plan_key = s.plan_key and p.active and p.plan_key <> 'free'
     where s.user_id = uid and s.status = 'active';
    if v_plan is null then raise exception 'subscription_required'; end if;
  else v_plan := 'credits'; end if;
  select credit_value_xof into v_credit_value from saas_ugc.studio_pricing_settings where id;
  ws := saas_ugc.ugc_ensure_my_workspace();
  return jsonb_build_object('user_id', uid, 'workspace_id', ws, 'credits', v_credits,
    'reserved_credits', v_reserved, 'mode', v_mode, 'credit_value_xof', coalesce(v_credit_value, 100), 'plan', v_plan);
end $$;
revoke all on function public.studio_runtime_access() from public, anon;
grant execute on function public.studio_runtime_access() to authenticated, service_role;

-- 5. Détails MuAPI : prioriser les fiches manquantes ou sans prix --------------
create or replace function public.studio_muapi_detail_candidates(p_limit integer default 5)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'forbidden'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then raise exception 'invalid_limit'; end if;
  return coalesce((select jsonb_agg(to_jsonb(q)) from (
    select m.provider_model_id from saas_ugc.studio_ai_models m
    left join saas_ugc.studio_ai_model_details d on d.model_id=m.id
    where m.provider_key='muapi' and m.public_catalog_present
    order by (d.status = 'ok' and m.provider_pricing is not null) asc, d.checked_at asc nulls first, m.provider_model_id
    limit p_limit
  ) q), '[]'::jsonb);
end $$;

commit;
