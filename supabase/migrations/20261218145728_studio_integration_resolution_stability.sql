-- SORAHNEX Studio — une résolution d'endpoint nouvellement enregistrée n'est
-- pas une régression technique.
--
-- Lors d'une première synchronisation `details`, `endpoint_evidence.resolution`
-- peut être absente alors que le modèle est déjà préparé et publié. Enregistrer
-- cette preuve ne doit pas désactiver la configuration : seul un changement
-- matériel d'une résolution existante (statut, chemin, empreinte de contrat)
-- reste invalidant.

begin;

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
    elsif v_previous is not null and (
       coalesce(v_previous->>'status','') is distinct from coalesce(v_resolution->>'status','')
       or coalesce(v_previous->>'path','') is distinct from coalesce(v_resolution->>'path','')
       or coalesce(v_previous->>'contract_fingerprint','') is distinct from coalesce(v_resolution->>'contract_fingerprint','')
    ) then
      v_reason := 'integration_endpoint_resolution_changed';
    elsif not v_prepared then
      v_reason := 'integration_not_prepared';
    end if;
  elsif not v_prepared then
    v_reason := 'integration_not_prepared';
  end if;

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

commit;
