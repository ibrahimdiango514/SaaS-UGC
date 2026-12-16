-- Le moteur résout un modèle par son identifiant fournisseur (catalogue,
-- devis, soumission) ou par son UUID interne (extension vidéo, validation
-- administrateur). Sans cette seconde forme, le devis Extend et l'estimation
-- de validation administrateur répondaient MODEL_NOT_OPERATIONAL.
create or replace function public.studio_runtime_model(p_model_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;
  return (
    select to_jsonb(m) || jsonb_build_object(
      'runtime_config', to_jsonb(c),
      'spec_hash', ugc_private.studio_spec_hash(m.id),
      'runtime_enabled', (select enabled from saas_ugc.studio_runtime_limits where id)
    )
    from saas_ugc.studio_ai_models m
    left join saas_ugc.studio_runtime_configs c on c.model_id = m.id
    where m.provider_key = 'muapi'
      and (m.provider_model_id = p_model_id or m.id::text = p_model_id)
    limit 1
  );
end
$function$;
