-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — protections financières et verrou d'activation
--
-- Les mécanismes existants sont conservés (devis serveur, réservation,
-- restitution, idempotence du grand livre). Cette migration ajoute ce qui
-- manquait pour qu'ils soient infalsifiables :
--
--   1. un VERROU D'ACTIVATION en base : aucune configuration ne peut passer à
--      `enabled = true` sans accès fournisseur attesté ET validation technique
--      à jour. Le contrôle ne dépend plus d'un seul chemin applicatif ;
--   2. des LECTURES de contrôle : dépense du jour, état financier d'une tâche,
--      anomalies de grand livre (double capture, double restitution, tâche
--      terminale sans mouvement) ;
--   3. des contraintes de bornes sur la limite globale.
--
-- Aucun plafond n'est modifié, aucune configuration n'est activée, aucun crédit
-- n'est touché. `studio_runtime_limits` reste `enabled = false`, `daily_usd = 0`.
-- -----------------------------------------------------------------------------

-- 1. Bornes de la limite globale ------------------------------------------------
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'studio_runtime_limits_daily_usd_bounds') then
    alter table saas_ugc.studio_runtime_limits
      add constraint studio_runtime_limits_daily_usd_bounds
      check (daily_usd >= 0 and daily_usd <= 10000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'studio_runtime_limits_enabled_needs_budget') then
    alter table saas_ugc.studio_runtime_limits
      add constraint studio_runtime_limits_enabled_needs_budget
      check (not enabled or daily_usd > 0);
  end if;
end $$;

-- 2. Verrou d'activation --------------------------------------------------------
-- Une configuration ne s'ouvre que sur preuve d'accès et validation à jour.
-- Le déclencheur s'applique à TOUS les rôles, y compris une correction manuelle.
create or replace function ugc_private.studio_runtime_config_guard()
returns trigger language plpgsql set search_path = '' as $$
declare v_access text; v_hash text;
begin
  if new.enabled and not coalesce(old.enabled, false) then
    select m.account_access into v_access
      from saas_ugc.studio_ai_models m where m.id = new.model_id;
    if v_access is distinct from 'available' then
      raise exception 'access_unconfirmed';
    end if;
    if new.verified_at is null then
      raise exception 'verification_required';
    end if;
    v_hash := ugc_private.studio_spec_hash(new.model_id);
    if new.verified_hash is distinct from v_hash then
      raise exception 'verification_stale';
    end if;
    if new.credits is null or new.credits < 0 or new.max_cost_usd is null or new.max_cost_usd <= 0 then
      raise exception 'pricing_required';
    end if;
    if coalesce(array_length(new.allowed_plans, 1), 0) = 0 then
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

-- 3. Dépense et quotas du jour (administration) ---------------------------------
create or replace function public.studio_runtime_spend_snapshot()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return (
    select jsonb_build_object(
      'limits', (select jsonb_build_object('enabled', enabled, 'daily_usd', daily_usd)
                   from saas_ugc.studio_runtime_limits where id),
      'used_usd_today', coalesce(sum(greatest(estimated_usd, coalesce(actual_usd, 0)))
        filter (where created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'), 0),
      'reserved_usd_open', coalesce(sum(estimated_usd)
        filter (where status in ('submitting','processing','uncertain')), 0),
      'jobs_today', count(*) filter (where created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'),
      'succeeded_today', count(*) filter (where status = 'succeeded'
        and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'),
      'failed_today', count(*) filter (where status in ('failed','expired')
        and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'),
      'credits_reserved_open', coalesce(sum(credits)
        filter (where status in ('submitting','processing','uncertain')), 0),
      'credits_captured_today', coalesce(sum(credits) filter (where status = 'succeeded'
        and created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC'), 0)
    ) from saas_ugc.studio_runtime_jobs
  );
end $$;
revoke all on function public.studio_runtime_spend_snapshot() from public, anon;
grant execute on function public.studio_runtime_spend_snapshot() to authenticated, service_role;

-- 4. État financier d'une tâche (client propriétaire ou administration) ----------
create or replace function public.studio_runtime_financial_state(p_job_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_uid uuid := auth.uid(); v_job saas_ugc.studio_runtime_jobs%rowtype; v_entries jsonb;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  select * into v_job from saas_ugc.studio_runtime_jobs where id = p_job_id;
  if not found then raise exception 'job_not_found'; end if;
  if v_job.user_id <> v_uid then
    if not saas_ugc.ugc_is_admin() then raise exception 'forbidden'; end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'operation', l.operation_type, 'available_delta', l.available_delta,
           'reserved_delta', l.reserved_delta, 'key', l.idempotency_key, 'at', l.created_at)
           order by l.created_at), '[]'::jsonb) into v_entries
    from saas_ugc.ugc_credit_ledger l
   where l.metadata->>'studio_job_id' = p_job_id::text;
  return jsonb_build_object(
    'job_id', v_job.id, 'status', v_job.status, 'credits', v_job.credits,
    'estimated_usd', v_job.estimated_usd, 'actual_usd', v_job.actual_usd,
    'ledger_entries', v_entries,
    'movements', jsonb_array_length(v_entries),
    'captured', exists (select 1 from jsonb_array_elements(v_entries) e where e->>'operation' = 'capture'),
    'released', exists (select 1 from jsonb_array_elements(v_entries) e where e->>'operation' = 'release')
  );
end $$;
revoke all on function public.studio_runtime_financial_state(uuid) from public, anon;
grant execute on function public.studio_runtime_financial_state(uuid) to authenticated, service_role;

-- 5. Anomalies de grand livre (administration) -----------------------------------
-- Détecte les cas qui coûteraient de l'argent : capture ET restitution sur la
-- même tâche, tâche réussie sans capture, tâche échouée sans restitution,
-- plusieurs mouvements du même type.
create or replace function public.studio_runtime_financial_anomalies()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform ugc_private.reelora_assert_admin();
  return coalesce((
    select jsonb_agg(x order by x->>'job_id')
    from (
      select jsonb_build_object(
        'job_id', j.id, 'status', j.status, 'credits', j.credits,
        'captures', count(*) filter (where l.operation_type = 'capture'),
        'releases', count(*) filter (where l.operation_type = 'release'),
        'reserves', count(*) filter (where l.operation_type = 'reserve'),
        'reason', case
          when count(*) filter (where l.operation_type = 'capture') > 0
           and count(*) filter (where l.operation_type = 'release') > 0 then 'CAPTURE_AND_RELEASE'
          when j.status = 'succeeded' and count(*) filter (where l.operation_type = 'capture') = 0 then 'SUCCEEDED_WITHOUT_CAPTURE'
          when j.status in ('failed','expired') and count(*) filter (where l.operation_type = 'release') = 0 then 'FAILED_WITHOUT_RELEASE'
          when count(*) filter (where l.operation_type = 'capture') > 1 then 'MULTIPLE_CAPTURES'
          when count(*) filter (where l.operation_type = 'release') > 1 then 'MULTIPLE_RELEASES'
          else null end
      ) x
      from saas_ugc.studio_runtime_jobs j
      left join saas_ugc.ugc_credit_ledger l on l.metadata->>'studio_job_id' = j.id::text
      group by j.id, j.status, j.credits
      having (
        count(*) filter (where l.operation_type = 'capture') > 1
        or count(*) filter (where l.operation_type = 'release') > 1
        or (count(*) filter (where l.operation_type = 'capture') > 0
            and count(*) filter (where l.operation_type = 'release') > 0)
        or (j.status = 'succeeded' and count(*) filter (where l.operation_type = 'capture') = 0)
        or (j.status in ('failed','expired') and count(*) filter (where l.operation_type = 'release') = 0)
      )
    ) s), '[]'::jsonb);
end $$;
revoke all on function public.studio_runtime_financial_anomalies() from public, anon;
grant execute on function public.studio_runtime_financial_anomalies() to authenticated, service_role;

notify pgrst, 'reload schema';
