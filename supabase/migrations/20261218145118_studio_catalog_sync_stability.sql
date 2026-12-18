-- SORAHNEX Studio — stabilité du catalogue face aux synchronisations `details`.
--
-- Cause observée : une fiche détaillée modifie `input_schema` et donc
-- `studio_spec_hash`. `studio_save_integration` invalidait alors la
-- configuration (`enabled=false`, `verified_at=null`) même quand le contrat
-- technique (protocole, endpoint, sortie) n'avait pas changé. Si l'OpenAPI
-- était momentanément indisponible, le recalcul était ignoré et le lot
-- `prepare_runtime` suivant désactivait le modèle tant que le worker
-- d'intégrations horaire ne l'avait pas recalculé.
--
-- Correctifs :
--   1. `studio_save_integration` ne désactive plus une configuration pour un
--      simple changement d'empreinte/schéma/OpenAPI quando le contrat technique
--      reste identique et préparé ; il ne préserve que les invalidations
--      matérielles (protocole, sortie, adaptateur, résolution d'endpoint,
--      régression d'état), avec un motif explicite.
--   2. `studio_prepare_runtime` ne désactive jamais un modèle uniquement parce
--      que `verified_at` est nul, et attend un recalcul d'intégration au lieu
--      de désactiver sur une empreinte temporairement périmée.
--   3. Chaque changement de `enabled` est tracé dans
--      `saas_ugc.studio_runtime_config_events` avec un motif lisible.

begin;

-- 1. Journal des changements d'état runtime ------------------------------------
create table if not exists saas_ugc.studio_runtime_config_events (
  id uuid primary key default gen_random_uuid(),
  seq bigserial not null unique,
  model_id uuid not null references saas_ugc.studio_ai_models(id) on delete cascade,
  old_enabled boolean not null,
  new_enabled boolean not null,
  reason text not null,
  changed_at timestamptz not null default now(),
  revision integer,
  details jsonb not null default '{}'::jsonb
);
create index if not exists studio_runtime_config_events_model_idx
  on saas_ugc.studio_runtime_config_events(model_id, changed_at desc);
alter table saas_ugc.studio_runtime_config_events enable row level security;
revoke all on saas_ugc.studio_runtime_config_events from public, anon, authenticated;
grant select on saas_ugc.studio_runtime_config_events to service_role;

create or replace function ugc_private.studio_runtime_config_audit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare v_reason text; v_source text;
begin
  if old.enabled is distinct from new.enabled then
    v_reason := nullif(current_setting('saas_ugc.runtime_change_reason', true), '');
    v_source := nullif(current_setting('saas_ugc.runtime_change_source', true), '');
    insert into saas_ugc.studio_runtime_config_events
      (model_id, old_enabled, new_enabled, reason, revision, details)
    values
      (new.model_id, old.enabled, new.enabled, coalesce(v_reason, 'unspecified'), new.revision,
       jsonb_build_object(
         'source', coalesce(v_source, 'direct_sql'),
         'credits', new.credits,
         'max_cost_usd', new.max_cost_usd,
         'estimate_path', new.estimate_path,
         'verified', new.verified_at is not null,
         'verified_at_preserved', new.verified_at is not distinct from old.verified_at
       ));
  end if;
  return new;
end $$;
revoke all on function ugc_private.studio_runtime_config_audit() from public, anon, authenticated;
drop trigger if exists studio_runtime_config_audit on saas_ugc.studio_runtime_configs;
create trigger studio_runtime_config_audit
  after update of enabled on saas_ugc.studio_runtime_configs
  for each row execute function ugc_private.studio_runtime_config_audit();

-- 2. Sauvegarde d'intégration : invalider seulement un changement matériel ----
create or replace function public.studio_save_integration(p_model_id uuid, p_hash text, p_report jsonb)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_evidence jsonb; v_resolution jsonb; v_previous jsonb; v_new text;
  v_old saas_ugc.studio_model_integrations%rowtype; v_old_found boolean;
  v_prepared boolean; v_reason text;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  select m.endpoint_evidence, m.endpoint_evidence->'resolution'
    into v_evidence, v_previous
    from saas_ugc.studio_ai_models m
    where m.id=p_model_id and m.provider_key='muapi' for update;
  if not found or p_hash is distinct from ugc_private.studio_spec_hash(p_model_id) then return false; end if;
  if coalesce(p_report->>'version','') not in ('muapi-families-2','muapi-families-3','muapi-families-4','muapi-families-5','muapi-families-6','muapi-families-7')
   or jsonb_typeof(p_report->'stages') is distinct from 'object'
   or jsonb_typeof(p_report->'blockers') is distinct from 'array' then raise exception 'invalid_report'; end if;

  v_resolution:=ugc_private.studio_endpoint_resolution(
    coalesce(p_report->'endpoint_resolution', p_report->'openapi_evidence'->'endpoint_resolution')
  );
  if v_resolution is null then
    v_evidence:=coalesce(v_evidence,'{}'::jsonb) - 'resolution';
  else
    v_evidence:=jsonb_set(coalesce(v_evidence,'{}'::jsonb),'{resolution}',v_resolution,true);
  end if;

  v_prepared := coalesce(p_report->>'status','') = 'integration_prepared'
    and p_report->>'protocol' is not null
    and coalesce((p_report->'stages'->>'endpoint_confirmed')::boolean, false);

  select * into v_old from saas_ugc.studio_model_integrations i where i.model_id=p_model_id;
  v_old_found := found;
  v_reason := null;

  if v_old_found then
    if v_old.protocol is distinct from p_report->>'protocol' then
      v_reason := 'integration_protocol_changed';
    elsif v_old.result_field is distinct from p_report->>'result_field' then
      v_reason := 'integration_result_field_changed';
    elsif v_old.adapter_version is distinct from p_report->>'version' then
      v_reason := 'integration_adapter_changed';
    elsif v_old.status = 'integration_prepared' and not v_prepared then
      v_reason := 'integration_not_prepared';
    elsif (v_previous is null) is distinct from (v_resolution is null)
       or coalesce(v_previous->>'status','') is distinct from coalesce(v_resolution->>'status','')
       or coalesce(v_previous->>'path','') is distinct from coalesce(v_resolution->>'path','')
       or coalesce(v_previous->>'contract_fingerprint','') is distinct from coalesce(v_resolution->>'contract_fingerprint','') then
      v_reason := 'integration_endpoint_resolution_changed';
    elsif not v_prepared then
      v_reason := 'integration_not_prepared';
    end if;
  elsif not v_prepared then
    v_reason := 'integration_not_prepared';
  end if;

  -- Un simple changement de schéma/empreinte/OpenAPI ne touche ni la
  -- configuration, ni le tarif, ni `verified_at`. Seul un changement matériel
  -- démontré invalide la configuration ; le motif est journalisé par le trigger.
  if v_reason is not null then
    perform set_config('saas_ugc.runtime_change_reason', v_reason, true);
    perform set_config('saas_ugc.runtime_change_source', 'studio_save_integration', true);
    update saas_ugc.studio_runtime_configs
       set enabled=false, verified_hash=null, verified_at=null,
           revision=revision+1, updated_at=now()
     where model_id=p_model_id
       and (enabled or verified_hash is not null or verified_at is not null);
  end if;

  if v_evidence is distinct from coalesce((select endpoint_evidence from saas_ugc.studio_ai_models where id=p_model_id),'{}'::jsonb) then
    update saas_ugc.studio_ai_models set endpoint_evidence=v_evidence, updated_at=now() where id=p_model_id;
  end if;

  v_new:=ugc_private.studio_spec_hash(p_model_id);
  insert into saas_ugc.studio_model_integrations(model_id,spec_hash,family,protocol,adapter_version,status,stages,blockers,input_signature)
  values(p_model_id,v_new,p_report->>'family',p_report->>'protocol',p_report->>'version',p_report->>'status',p_report->'stages',p_report->'blockers',p_report->>'input_signature')
  on conflict(model_id) do update set spec_hash=excluded.spec_hash,family=excluded.family,protocol=excluded.protocol,adapter_version=excluded.adapter_version,status=excluded.status,stages=excluded.stages,blockers=excluded.blockers,input_signature=excluded.input_signature,checked_at=now();
  update saas_ugc.studio_model_integrations set result_field=p_report->>'result_field',openapi_evidence=coalesce(p_report->'openapi_evidence','{}'::jsonb) where model_id=p_model_id;
  return true;
end $function$;

-- 3. Préparation runtime : pas de désactivation sur empreinte en attente ou
--    simple absence de `verified_at` ; motif journalisé ------------------------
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
  v_cap numeric; v_min_cost numeric; v_hash_ok boolean; v_reason text;
  v_pending boolean := false;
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

  v_hash_ok := (i.spec_hash = ugc_private.studio_spec_hash(p_model_id));
  v_ready := m.account_access = 'available' and m.public_catalog_present
    and m.provider_enabled is true and m.coming_soon is not true
    and i.status = 'integration_prepared' and v_hash_ok
    and v_estimate = v_expected and (v_billing = 'free' or coalesce(v_cost, 0) > 0)
    and (ugc_private.studio_billing_mode() = 'credits' or coalesce(array_length(c.allowed_plans, 1), 0) > 0)
    and exists (select 1 from saas_ugc.studio_runtime_limits where id and enabled);

  -- Empreinte d'intégration temporairement périmée (fiche en cours de
  -- synchronisation) : ne rien casser, signaler l'attente de recalcul.
  if not v_hash_ok then
    v_pending := true;
    v_reason := 'integration_recalibration_pending';
  else
    v_reason := case
      when v_ready then 'technical_ready'
      when m.account_access is distinct from 'available' then 'access_unconfirmed'
      when m.public_catalog_present is not true then 'catalog_absent'
      when m.provider_enabled is not true then 'provider_disabled'
      when m.coming_soon is true then 'coming_soon'
      when v_billing <> 'free' and coalesce(v_cost, 0) <= 0 then 'cost_invalid'
      when ugc_private.studio_billing_mode() <> 'credits' and coalesce(array_length(c.allowed_plans, 1), 0) = 0 then 'plans_required'
      when not exists (select 1 from saas_ugc.studio_runtime_limits where id and enabled) then 'runtime_disabled'
      else 'configuration_incomplete' end;
  end if;

  if v_pending then
    -- Aucune modification : la configuration, le tarif et `verified_at` restent intacts.
    null;
  elsif c.credits is distinct from v_credits or c.max_cost_usd is distinct from v_cap
     or c.quota_kind is distinct from v_quota or c.output_kind is distinct from v_output
     or c.estimate_path is distinct from v_estimate or c.billing is distinct from v_billing
     or c.adapter is distinct from 'muapi_prediction_v1' or (v_ready and not c.enabled) then
    perform set_config('saas_ugc.runtime_change_reason', v_reason, true);
    perform set_config('saas_ugc.runtime_change_source', 'studio_prepare_runtime', true);
    update saas_ugc.studio_runtime_configs set
      credits = v_credits, max_cost_usd = v_cap, quota_kind = v_quota, output_kind = v_output,
      estimate_path = v_estimate, billing = v_billing, adapter = 'muapi_prediction_v1',
      enabled = v_ready, revision = revision + 1, updated_at = now()
    where model_id = p_model_id;
    v_changed := true;
  elsif not v_ready and c.enabled then
    perform set_config('saas_ugc.runtime_change_reason', v_reason, true);
    perform set_config('saas_ugc.runtime_change_source', 'studio_prepare_runtime', true);
    update saas_ugc.studio_runtime_configs set enabled = false, revision = revision + 1, updated_at = now() where model_id = p_model_id;
    v_changed := true;
  end if;
  select * into c from saas_ugc.studio_runtime_configs where model_id = p_model_id;
  if m.account_access is distinct from 'available' then v_missing := array_append(v_missing, 'ACCESS_UNCONFIRMED'); end if;
  if not v_ready then v_missing := array_append(v_missing, 'CONFIGURATION_INCOMPLETE'); end if;
  if v_pending then v_missing := array_append(v_missing, 'INTEGRATION_RECALIBRATION_PENDING'); end if;
  if c.verified_at is null then v_missing := array_append(v_missing, 'PAID_VALIDATION_NOT_PERFORMED'); end if;
  select availability_state into v_state from saas_ugc.studio_commercial_catalog_v where id = p_model_id;
  return jsonb_build_object('model_id', p_model_id, 'changed', v_changed, 'credits', c.credits, 'max_cost_usd', c.max_cost_usd,
    'quota_kind', c.quota_kind, 'output_kind', c.output_kind, 'estimate_path', c.estimate_path,
    'revision', c.revision, 'enabled', c.enabled, 'verified', c.verified_at is not null,
    'access_confirmed', m.account_access = 'available', 'estimate_declared', c.estimate_path is not null,
    'state', v_state, 'remaining', to_jsonb(v_missing),
    'pending_recalibration', v_pending, 'reason', v_reason);
end $function$;

create or replace function public.studio_prepare_runtime_batch(p_limit integer default 500)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare r record; v_configured integer := 0; v_enabled integer := 0; v_reasons jsonb := '{}'::jsonb;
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
end $function$;

commit;
