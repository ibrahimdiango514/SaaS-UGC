-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — attestation d'accès aux modèles MuAPI
--
-- Les 896 modèles MuAPI sont `account_access = 'unverified'` : le runtime refuse
-- donc toute génération (`ACCESS_UNCONFIRMED`), à juste titre. Cette migration
-- fournit la SEULE voie permettant de déclarer un accès :
--   * une preuve serveur : catalogue AUTHENTIFIÉ renvoyé par MuAPI avec la clé
--     du compte (`GET /api/v1/models` avec `x-api-key`) ;
--   * un acte serveur unique, réservé au `service_role`, qui refuse une preuve
--     incomplète, ancienne ou incohérente ;
--   * une décision PAR MODÈLE : présent dans le catalogue authentifié =
--     `available` ; absent d'un instantané COMPLET = `unavailable` ; toute
--     erreur réseau laisse `unverified` (jamais de baisse silencieuse).
--
-- Rien n'est activé : `studio_runtime_configs.enabled` reste faux, `verified_*`
-- reste nul, aucune limite globale n'est modifiée. Aucun appel fournisseur
-- n'est effectué par cette migration.
-- -----------------------------------------------------------------------------

-- 1. Preuve conservée par modèle ------------------------------------------------
alter table saas_ugc.studio_ai_models
  add column if not exists access_checked_at timestamptz,
  add column if not exists access_evidence jsonb;

comment on column saas_ugc.studio_ai_models.access_evidence is
  'Preuve serveur de la dernière décision account_access : source, portée, instantané, horodatage. Aucune clé, aucun secret.';

-- 2. Acte d'attestation ---------------------------------------------------------
-- `p_models` : identifiants fournisseur (`provider_model_id`) réellement
-- renvoyés par le catalogue authentifié. `p_evidence` : preuve produite par
-- l'Edge Function (source, portée, total, pages, horodatage, empreinte).
create or replace function public.studio_attest_account_access(
  p_models text[], p_evidence jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
  v_total integer;
  v_observed timestamptz;
  v_available integer := 0;
  v_unavailable integer := 0;
  v_untouched integer := 0;
  v_snapshot jsonb;
begin
  if auth.role() is distinct from 'service_role' then raise exception 'forbidden'; end if;

  -- Preuve : objet, portée compte, authentifiée, complète, fraîche.
  if p_evidence is null or jsonb_typeof(p_evidence) <> 'object' then raise exception 'invalid_evidence'; end if;
  if coalesce(p_evidence->>'scope','') <> 'account' then raise exception 'invalid_evidence_scope'; end if;
  if coalesce(p_evidence->>'authenticated','') <> 'true' then raise exception 'evidence_not_authenticated'; end if;
  if coalesce(p_evidence->>'complete','') <> 'true' then raise exception 'evidence_incomplete'; end if;
  if coalesce(p_evidence->>'source','') <> 'https://api.muapi.ai/api/v1/models' then raise exception 'invalid_evidence_source'; end if;
  if jsonb_typeof(p_evidence->'http_status') <> 'number' or (p_evidence->>'http_status')::integer <> 200 then
    raise exception 'invalid_evidence_http_status';
  end if;
  v_observed := nullif(p_evidence->>'observed_at','')::timestamptz;
  if v_observed is null or v_observed < now() - interval '30 minutes' then raise exception 'stale_evidence'; end if;
  if jsonb_typeof(p_evidence->'catalog_digest') is distinct from 'string'
     or (p_evidence->>'catalog_digest') !~ '^[0-9a-f]{64}$' then raise exception 'invalid_evidence_digest'; end if;

  v_count := coalesce(array_length(p_models, 1), 0);
  if v_count < 1 or v_count > 50000 then raise exception 'invalid_snapshot_size'; end if;
  if (select count(distinct x) from unnest(p_models) x) <> v_count then raise exception 'invalid_snapshot_duplicates'; end if;
  if exists (select 1 from unnest(p_models) x where x !~ '^[A-Za-z0-9._~-]{1,160}$') then
    raise exception 'invalid_snapshot_models';
  end if;
  v_total := nullif(p_evidence->>'total','')::integer;
  if v_total is null or v_total <> v_count then raise exception 'evidence_total_mismatch'; end if;

  v_snapshot := p_evidence || jsonb_build_object('decided_at', now());

  -- Présent dans le catalogue authentifié = accès prouvé pour CE modèle.
  with decided as (
    update saas_ugc.studio_ai_models
       set account_access = 'available',
           access_checked_at = v_observed,
           access_evidence = v_snapshot || jsonb_build_object('model_in_snapshot', true),
           updated_at = now()
     where provider_key = 'muapi'
       and provider_model_id = any(p_models)
       and (account_access is distinct from 'available'
            or access_checked_at is null
            or access_checked_at < v_observed)
     returning 1
  ) select count(*) into v_available from decided;

  -- Absent d'un instantané COMPLET = accès non accordé. L'exclusion est une
  -- décision explicite, pas une supposition : elle porte sa propre preuve.
  with excluded as (
    update saas_ugc.studio_ai_models
       set account_access = 'unavailable',
           access_checked_at = v_observed,
           access_evidence = v_snapshot || jsonb_build_object('model_in_snapshot', false),
           updated_at = now()
     where provider_key = 'muapi'
       and not (provider_model_id = any(p_models))
       and (account_access is distinct from 'unavailable'
            or access_checked_at is null
            or access_checked_at < v_observed)
     returning 1
  ) select count(*) into v_unavailable from excluded;

  select count(*) into v_untouched
    from saas_ugc.studio_ai_models
   where provider_key = 'muapi' and account_access = 'unverified';

  -- Aucune configuration n'est touchée ici : l'accès n'est pas une activation.
  return jsonb_build_object(
    'snapshot_total', v_count,
    'available', v_available,
    'unavailable', v_unavailable,
    'still_unverified', v_untouched,
    'observed_at', v_observed,
    'configs_activated', 0
  );
end $$;
revoke all on function public.studio_attest_account_access(text[],jsonb) from public, anon, authenticated;
grant execute on function public.studio_attest_account_access(text[],jsonb) to service_role;

-- 3. Lecture administrateur de l'état d'accès -----------------------------------
create or replace function public.studio_access_readiness()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return (
    select jsonb_build_object(
      'models', count(*),
      'available', count(*) filter (where account_access = 'available'),
      'unavailable', count(*) filter (where account_access = 'unavailable'),
      'unverified', count(*) filter (where account_access = 'unverified'),
      'last_checked_at', max(access_checked_at),
      'fresh_24h', count(*) filter (where access_checked_at > now() - interval '24 hours'),
      'configs_total', (select count(*) from saas_ugc.studio_runtime_configs),
      'configs_enabled', (select count(*) from saas_ugc.studio_runtime_configs where enabled),
      'runtime_enabled', coalesce((select enabled from saas_ugc.studio_runtime_limits where id), false)
    )
    from saas_ugc.studio_ai_models
    where provider_key = 'muapi'
  );
end $$;
revoke all on function public.studio_access_readiness() from public, anon;
grant execute on function public.studio_access_readiness() to authenticated, service_role;

-- 4. Modèles utilisables avec le compte, pour l'administration -------------------
-- Ne renvoie que des identifiants et les preuves déjà persistées.
create or replace function public.studio_access_list(
  p_access text default 'available', p_limit integer default 100, p_after text default ''
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  if p_access not in ('available','unavailable','unverified') then raise exception 'invalid_access_filter'; end if;
  if p_limit is null or p_limit < 1 or p_limit > 200 then raise exception 'invalid_limit'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'provider_model_id', m.provider_model_id,
      'display_name', m.display_name,
      'category', m.category,
      'account_access', m.account_access,
      'access_checked_at', m.access_checked_at,
      'evidence', m.access_evidence) order by m.provider_model_id collate "C")
    from (
      select * from saas_ugc.studio_ai_models
       where provider_key = 'muapi' and account_access = p_access
         and provider_model_id collate "C" > coalesce(p_after,'') collate "C"
       order by provider_model_id collate "C"
       limit p_limit
    ) m), '[]'::jsonb);
end $$;
revoke all on function public.studio_access_list(text,integer,text) from public, anon;
grant execute on function public.studio_access_list(text,integer,text) to authenticated, service_role;

notify pgrst, 'reload schema';
