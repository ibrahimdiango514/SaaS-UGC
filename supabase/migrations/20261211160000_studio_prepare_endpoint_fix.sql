-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — préparation runtime : preuve d'endpoint corrigée
--
-- Constat réel : 841 intégrations sont `integration_prepared` avec un endpoint
-- confirmé par le document OpenAPI, mais `endpoint_evidence->resolution` est
-- nul lorsqu'il n'y a AUCUN conflit d'endpoint. L'ancienne condition exigeait
-- une résolution de conflit, donc refusait tous ces modèles avec
-- `endpoint_unverified`.
--
-- Correction : la preuve acceptée est celle qui existe réellement — l'étape
-- `endpoint_confirmed` de l'intégration préparée. Aucune activation n'est
-- décidée ici, aucun prix n'est inventé.
-- -----------------------------------------------------------------------------

begin;

create or replace function public.studio_prepare_runtime(p_model_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare m saas_ugc.studio_ai_models%rowtype; i saas_ugc.studio_model_integrations%rowtype;
        c saas_ugc.studio_runtime_configs%rowtype;
        v_cost numeric; v_credits integer; v_quota text; v_output text; v_estimate text;
        v_text_ok boolean; v_auth_ok boolean; v_changed boolean := false; v_missing text[] := '{}';
begin
  if coalesce(auth.role(),'') <> 'service_role' then raise exception 'forbidden'; end if;
  select * into m from saas_ugc.studio_ai_models where id = p_model_id for update;
  if not found then raise exception 'unknown_model'; end if;
  select * into i from saas_ugc.studio_model_integrations where model_id = p_model_id;
  if not found or i.status is distinct from 'integration_prepared' then raise exception 'integration_not_prepared'; end if;
  if i.protocol is null then raise exception 'protocol_missing'; end if;
  -- Preuve réelle : l'endpoint est confirmé par l'intégration préparée. Une
  -- résolution de conflit n'existe que lorsqu'il y avait un conflit.
  if coalesce(i.stages->>'endpoint_confirmed','false') <> 'true' then
    raise exception 'endpoint_unverified';
  end if;
  if m.provider_pricing is null then raise exception 'provider_pricing_missing'; end if;
  v_cost := (m.provider_pricing->>'cost_usd')::numeric;
  v_estimate := m.provider_pricing->>'estimate_path';
  if v_estimate is null or v_estimate <> '/api/v1/models/' || m.provider_model_id || '/estimate-cost' then
    raise exception 'estimate_endpoint_missing';
  end if;
  v_quota := case when lower(m.category) like '%video%' then 'video'
                  when lower(m.category) like '%image%' then 'image'
                  when lower(m.category) = 'text to text' then 'script' end;
  if v_quota is null then raise exception 'quota_policy_missing'; end if;
  v_output := case when i.protocol = 'muapi_output_text_v1' then 'text' else 'media' end;
  v_credits := ugc_private.studio_credit_price(v_cost);

  insert into saas_ugc.studio_runtime_configs(model_id) values (p_model_id) on conflict do nothing;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id for update;
  if c.credits is distinct from v_credits or c.max_cost_usd is distinct from v_cost
     or c.quota_kind is distinct from v_quota or c.output_kind is distinct from v_output
     or c.estimate_path is distinct from v_estimate then
    update saas_ugc.studio_runtime_configs set credits = v_credits, max_cost_usd = v_cost,
      quota_kind = v_quota, output_kind = v_output, estimate_path = v_estimate,
      enabled = false, verified_hash = null, verified_at = null, verification_reference = null,
      revision = revision + 1, updated_at = now()
    where model_id = p_model_id;
    v_changed := true;
  end if;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;

  if m.account_access is distinct from 'available' then v_missing := array_append(v_missing, 'ACCESS_UNCONFIRMED'); end if;
  if coalesce(array_length(c.allowed_plans, 1), 0) = 0 then v_missing := array_append(v_missing, 'PLAN_UNAVAILABLE'); end if;
  v_text_ok := c.estimate_path is not null;
  v_auth_ok := m.account_access = 'available';
  v_missing := array_append(v_missing, 'PAID_VALIDATION_PENDING');
  v_missing := array_append(v_missing, 'ADMIN_DISABLED');

  return jsonb_build_object(
    'model_id', p_model_id, 'changed', v_changed, 'credits', c.credits, 'max_cost_usd', c.max_cost_usd,
    'quota_kind', c.quota_kind, 'output_kind', c.output_kind, 'estimate_path', c.estimate_path,
    'revision', c.revision, 'enabled', c.enabled, 'verified', c.verified_at is not null,
    'access_confirmed', v_auth_ok, 'estimate_declared', v_text_ok,
    'remaining', to_jsonb(v_missing));
end $$;
revoke all on function public.studio_prepare_runtime(uuid) from public, anon, authenticated;
grant execute on function public.studio_prepare_runtime(uuid) to service_role;

notify pgrst, 'reload schema';

commit;
