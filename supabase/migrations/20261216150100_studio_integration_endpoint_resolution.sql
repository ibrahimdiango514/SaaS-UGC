-- Le rapport d'intégration porte la résolution d'endpoint dans
-- `openapi_evidence.endpoint_resolution`. La sauvegarde ne lisait que la clé
-- racine `endpoint_resolution`, donc la preuve n'était jamais persistée et le
-- moteur refusait ensuite les modèles à déclarations multiples (par exemple
-- seedance-2-extend et seedance-2-vip-extend) avec ENDPOINT_UNVERIFIED.
create or replace function public.studio_save_integration(p_model_id uuid, p_hash text, p_report jsonb)
returns boolean
language plpgsql
security definer
set search_path to ''
as $function$
declare v_evidence jsonb; v_resolution jsonb; v_previous jsonb; v_new text; v_changed boolean:=false;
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

 if exists(select 1 from saas_ugc.studio_model_integrations i where i.model_id=p_model_id
   and (i.openapi_evidence is distinct from coalesce(p_report->'openapi_evidence','{}'::jsonb)
     or i.protocol is distinct from p_report->>'protocol'
     or i.result_field is distinct from p_report->>'result_field'
     or i.adapter_version is distinct from p_report->>'version'
     or i.spec_hash is distinct from ugc_private.studio_spec_hash(p_model_id)))
  or v_previous is distinct from v_resolution then
  update saas_ugc.studio_runtime_configs set enabled=false,verified_hash=null,verified_at=null,revision=revision+1 where model_id=p_model_id;
  v_changed:=true;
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
