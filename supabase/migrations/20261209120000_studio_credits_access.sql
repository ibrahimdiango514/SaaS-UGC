-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — accès et génération sur SOLDE DE CRÉDITS
--
-- Décision commerciale : Studio ne dépend plus d'un abonnement mensuel. L'accès
-- et la génération reposent sur le portefeuille de crédits achetés à l'avance.
--
-- Ce que cette migration change (et seulement cela) :
--   1. `studio_runtime_access()` ne lève plus `subscription_required` : elle
--      renvoie l'utilisateur, son espace de travail, son solde disponible et le
--      mode de facturation (`credits`).
--   2. `studio_runtime_start()` ne consomme plus de quota mensuel
--      (`reelora_consume_quota`) et n'impose plus `allowed_plans` en mode
--      crédits. Elle refuse explicitement si le solde ne couvre pas le devis.
--   3. `studio_runtime_quotas()` renvoie le solde et la règle de recharge, au
--      lieu de quotas mensuels par famille.
--   4. Le verrou d'activation n'exige plus `allowed_plans` en mode crédits.
--
-- Ce que cette migration NE change PAS :
--   * aucun prix, aucun pack, aucun crédit par modèle ;
--   * `reelora_consume_quota` reste intacte (utilisée par `vyora-ai`, hors Studio) ;
--   * les tables d'abonnement, les plans et les identifiants historiques
--     `reelora_*` restent en place ;
--   * la facturation globale et SASPay ne sont pas touchés ;
--   * aucune donnée n'est supprimée, aucun modèle n'est activé.
--
-- Le mode se lit dans `saas_ugc.ugc_app_settings` (`studio_billing_mode`). Il vaut
-- `credits` par défaut. Passer la valeur à `subscription` rétablit l'ancien
-- comportement sans nouvelle migration, ce qui rend le changement réversible.
--
-- Migration PRÉPARÉE, NON APPLIQUÉE en production.
-- -----------------------------------------------------------------------------

begin;

-- 1. Mode de facturation du Studio (lecture seule, aucun semis) ----------------
create or replace function ugc_private.studio_billing_mode()
returns text language sql stable set search_path = '' as $$
  select coalesce(
    (select s.setting_value->>'mode'
       from saas_ugc.ugc_app_settings s
      where s.setting_key = 'studio_billing_mode'),
    'credits')
$$;
revoke all on function ugc_private.studio_billing_mode() from public, anon, authenticated;

-- 2. Accès : authentification + compte actif + portefeuille, sans abonnement ----
create or replace function public.studio_runtime_access()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  ws uuid;
  v_mode text := ugc_private.studio_billing_mode();
  v_plan text;
  v_credits bigint;
  v_reserved bigint;
begin
  perform ugc_private.reelora_assert_active();

  v_credits := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
  v_reserved := coalesce((select w.reserved_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);

  if v_mode = 'subscription' then
    -- Ancien mode, conservé pour la réversibilité.
    select p.plan_key into v_plan
      from saas_ugc.ugc_subscriptions s
      join saas_ugc.ugc_plans p on p.plan_key = s.plan_key and p.active and p.plan_key <> 'free'
     where s.user_id = uid and s.status = 'active';
    if v_plan is null then raise exception 'subscription_required'; end if;
  else
    -- Mode crédits : le plan commercial n'est plus une condition d'accès.
    v_plan := 'credits';
  end if;

  ws := saas_ugc.ugc_ensure_my_workspace();
  return jsonb_build_object(
    'user_id', uid,
    'workspace_id', ws,
    'credits', v_credits,
    'reserved_credits', v_reserved,
    'mode', v_mode,
    'credit_value_xof', 100,
    'plan', v_plan
  );
end $$;
revoke all on function public.studio_runtime_access() from public, anon;
grant execute on function public.studio_runtime_access() to authenticated, service_role;

-- 3. Quotas : en mode crédits, le solde remplace le quota mensuel ----------------
create or replace function public.studio_runtime_quotas()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_mode text := ugc_private.studio_billing_mode();
  v_plan text;
  v_period text := to_char((now() at time zone 'UTC'), 'YYYY-MM');
  v_credits bigint;
  v_reserved bigint;
begin
  perform ugc_private.reelora_assert_active();

  if v_mode = 'subscription' then
    select p.plan_key into v_plan
      from saas_ugc.ugc_subscriptions s
      join saas_ugc.ugc_plans p on p.plan_key = s.plan_key and p.active and p.plan_key <> 'free'
     where s.user_id = uid and s.status = 'active';
    if v_plan is null then raise exception 'subscription_required'; end if;
    return jsonb_build_object('mode', 'subscription', 'plan', v_plan, 'period', v_period,
      'credits', coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0),
      'items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'family', f.family, 'display_name', f.display_name, 'generator', f.generator,
          'limit', q.monthly_limit, 'used', coalesce(u.used, 0),
          'remaining', case when q.monthly_limit is null then null
                            else greatest(q.monthly_limit - coalesce(u.used, 0), 0) end,
          'policy', case when q.family is null then 'missing'
                         when not q.approved then 'pending_approval'
                         when not q.enabled then 'disabled'
                         else 'active' end)
          order by f.family)
        from saas_ugc.studio_quota_families f
        left join saas_ugc.studio_plan_quotas q on q.plan_key = v_plan and q.family = f.family
        left join (select event_kind, sum(quantity) as used
                     from saas_ugc.ugc_usage_events
                    where user_id = uid and period_key = v_period
                    group by event_kind) u on u.event_kind = f.family
        where f.active), '[]'::jsonb));
  end if;

  v_credits := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
  v_reserved := coalesce((select w.reserved_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
  return jsonb_build_object(
    'mode', 'credits',
    'plan', 'credits',
    'period', v_period,
    'credits', v_credits,
    'reserved_credits', v_reserved,
    'credit_value_xof', 100,
    'credits_expire', false,
    'recharge', jsonb_build_object('min_xof', 5000, 'max_xof', 350000, 'step_xof', 1000, 'credit_value_xof', 100),
    'items', '[]'::jsonb
  );
end $$;
revoke all on function public.studio_runtime_quotas() from public, anon;
grant execute on function public.studio_runtime_quotas() to authenticated, service_role;

-- 4. Démarrage : solde de crédits, sans quota mensuel ni verrou de plan ----------
-- Identique à la version 20261121000000, sauf trois points :
--   * contrôle `insufficient_credits` avant toute écriture ;
--   * plus d'appel à `reelora_consume_quota` en mode crédits ;
--   * `allowed_plans` n'est plus une condition en mode crédits.
-- L'idempotence, le verrou de concurrence, le budget USD et les mouvements de
-- portefeuille (réserve / capture / restitution) sont inchangés.
create or replace function public.studio_runtime_start(p_quote_id uuid, p_request_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  q saas_ugc.studio_runtime_quotes%rowtype;
  c saas_ugc.studio_runtime_configs%rowtype;
  j saas_ugc.studio_runtime_jobs%rowtype;
  lim saas_ugc.studio_runtime_limits%rowtype;
  ctx jsonb;
  used numeric;
  jid uuid := gen_random_uuid();
  v_mode text := ugc_private.studio_billing_mode();
  v_available bigint;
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
  if not found or not c.enabled or c.credits is null or c.credits <> q.credits or c.verified_at is null
     or c.verified_hash is distinct from ugc_private.studio_spec_hash(q.model_id)
     or c.verified_hash is distinct from q.spec_hash
     or c.revision <> q.config_revision
     or (v_mode <> 'credits' and not ((ctx->>'plan') = any (c.allowed_plans)))
  then raise exception 'model_unavailable'; end if;

  if not exists (select 1 from saas_ugc.studio_ai_models
                  where id = q.model_id and account_access = 'available'
                    and public_catalog_present and provider_enabled is true
                    and coming_soon is not true)
  then raise exception 'model_unavailable'; end if;

  select * into lim from saas_ugc.studio_runtime_limits where id for update;
  if not lim.enabled or q.estimated_usd > c.max_cost_usd then raise exception 'runtime_disabled'; end if;

  select coalesce(sum(greatest(estimated_usd, coalesce(actual_usd, 0))), 0) into used
    from saas_ugc.studio_runtime_jobs
   where created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if used + q.estimated_usd > lim.daily_usd then raise exception 'daily_budget_exceeded'; end if;

  if (select count(*) from saas_ugc.studio_runtime_jobs
       where user_id = uid and status in ('submitting', 'processing', 'uncertain')) >= 3
  then raise exception 'concurrency_limit'; end if;

  -- Solde suffisant : refus explicite AVANT toute réservation ou appel fournisseur.
  if q.credits > 0 then
    v_available := coalesce((select w.available_balance from saas_ugc.ugc_wallets w where w.user_id = uid), 0);
    if v_available < q.credits then raise exception 'insufficient_credits'; end if;
  end if;

  -- Mode crédits : aucun décompte de quota mensuel. Le débit est la réservation.
  if v_mode <> 'credits' then
    perform public.reelora_consume_quota(c.quota_kind, jid, '{"source":"studio_universal"}'::jsonb);
  end if;

  if q.credits > 0 then
    perform ugc_private.apply_wallet_delta(uid, 'reserve', -q.credits::bigint, q.credits::bigint,
      'studio:reserve:' || jid::text, 'Réservation Studio universel',
      jsonb_build_object('studio_job_id', jid));
  end if;

  insert into saas_ugc.studio_runtime_jobs
    (id, user_id, workspace_id, quote_id, request_key, model_id, status, credits, estimated_usd, quota_kind)
  values
    (jid, uid, (ctx->>'workspace_id')::uuid, q.id, p_request_key, q.model_id, 'submitting',
     q.credits, q.estimated_usd, c.quota_kind);
  update saas_ugc.studio_runtime_jobs set output_kind = c.output_kind where id = jid;
  return jsonb_build_object('id', jid, 'new', true);
end $$;
revoke all on function public.studio_runtime_start(uuid, uuid) from public, anon;
grant execute on function public.studio_runtime_start(uuid, uuid) to authenticated, service_role;

-- 5. Verrou d'activation : `allowed_plans` n'est exigé qu'en mode abonnement -----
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
    -- En mode crédits, la liste de plans n'a plus de sens commercial.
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

notify pgrst, 'reload schema';

commit;
