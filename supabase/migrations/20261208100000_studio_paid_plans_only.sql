-- -----------------------------------------------------------------------------
-- SORAHNEX Studio — offres payantes uniquement
--
-- Décision commerciale : SORAHNEX ne propose AUCUN plan gratuit aux utilisateurs.
-- La production contient pourtant un plan `free` (« Découverte », 0 XOF, 9 crédits)
-- qui alimente quatre mécanismes :
--   1. une souscription `free` créée automatiquement au bootstrap ;
--   2. un bonus d'inscription de 9 crédits (`ugc_app_settings.signup_bonus`) ;
--   3. un repli `free` dans `reelora_consume_quota` ;
--   4. un repli `free` dans `studio_runtime_quotas`.
--
-- Cette migration neutralise l'ACCÈS GRATUIT sans supprimer l'historique :
--   * la ligne `ugc_plans.free` est désactivée, jamais supprimée (les clés
--     étrangères, les abonnements existants et les audits restent lisibles) ;
--   * aucune ligne `free` ne subsiste dans les tables de politique Studio, et un
--     déclencheur interdit d'en réinsérer ;
--   * le bonus d'inscription est désactivé (valeur conservée pour l'historique) ;
--   * les replis `free` sont supprimés : sans abonnement payant actif, les RPC
--     refusent explicitement au lieu d'accorder un quota gratuit.
--
-- Ce qui n'est PAS touché : prix, crédits et quotas des offres `studio`, `pro`
-- et `enterprise` ; aucune nouvelle offre, aucun nouveau quota, aucune nouvelle
-- valeur commerciale. Les identifiants techniques existants sont conservés.
-- -----------------------------------------------------------------------------

-- 1. Le plan gratuit n'est plus une offre ---------------------------------------
-- La ligne reste présente : la supprimer casserait les abonnements historiques
-- et les références d'audit. Elle est simplement fermée à la vente et à l'usage.
update saas_ugc.ugc_plans
   set active = false, updated_at = now()
 where plan_key = 'free' and active;

-- Aucun droit ni quota Studio pour ce plan, y compris si une version antérieure
-- de la migration de politique avait déjà semé des lignes.
delete from saas_ugc.studio_plan_families where plan_key = 'free';
delete from saas_ugc.studio_plan_quotas where plan_key = 'free';

create or replace function ugc_private.studio_plan_paid_only()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.plan_key = 'free' then
    raise exception 'free_plan_not_offered';
  end if;
  return new;
end $$;
revoke all on function ugc_private.studio_plan_paid_only() from public, anon, authenticated;

drop trigger if exists studio_plan_families_paid_only on saas_ugc.studio_plan_families;
create trigger studio_plan_families_paid_only
  before insert or update on saas_ugc.studio_plan_families
  for each row execute function ugc_private.studio_plan_paid_only();

drop trigger if exists studio_plan_quotas_paid_only on saas_ugc.studio_plan_quotas;
create trigger studio_plan_quotas_paid_only
  before insert or update on saas_ugc.studio_plan_quotas
  for each row execute function ugc_private.studio_plan_paid_only();

-- 2. Plus aucun crédit gratuit automatique --------------------------------------
-- On conserve la valeur `credits` pour l'historique et l'audit, mais le bonus
-- n'est plus accordé à l'inscription.
update saas_ugc.ugc_app_settings
   set setting_value = setting_value || '{"enabled": false}'::jsonb,
       updated_at = now()
 where setting_key = 'signup_bonus'
   and coalesce((setting_value->>'enabled')::boolean, false);

-- 3. Consommation de quota : abonnement payant obligatoire ----------------------
create or replace function public.reelora_consume_quota(
  p_kind text, p_reference_id uuid default null, p_metadata jsonb default '{}'::jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_uid uuid := (select auth.uid());
        v_plan saas_ugc.ugc_plans%rowtype;
        v_period text := to_char((now() at time zone 'UTC'), 'YYYY-MM');
        v_limit integer; v_used integer;
begin
  perform ugc_private.reelora_assert_active();
  perform pg_advisory_xact_lock(hashtext('vyora-quota-' || auth.uid()::text));
  if not exists (select 1 from saas_ugc.studio_quota_families f where f.family = p_kind and f.active) then
    raise exception 'invalid_quota_kind';
  end if;
  -- Aucun repli gratuit : sans abonnement payant actif, aucun quota.
  select p.* into v_plan
    from saas_ugc.ugc_subscriptions s
    join saas_ugc.ugc_plans p on p.plan_key = s.plan_key and p.active and p.plan_key <> 'free'
   where s.user_id = v_uid and s.status = 'active';
  if not found then raise exception 'subscription_required'; end if;
  select q.monthly_limit into v_limit from saas_ugc.studio_plan_quotas q
    where q.plan_key = v_plan.plan_key and q.family = p_kind and q.enabled and q.approved;
  if v_limit is null then raise exception 'quota_policy_missing:%', p_kind; end if;
  select coalesce(sum(e.quantity), 0) into v_used from saas_ugc.ugc_usage_events e
    where e.user_id = v_uid and e.period_key = v_period and e.event_kind = p_kind;
  if v_used + 1 > v_limit then
    raise exception 'quota_exceeded:%:%:%', p_kind, v_used, v_limit;
  end if;
  insert into saas_ugc.ugc_usage_events(user_id, event_kind, period_key, reference_id, metadata)
  values (v_uid, p_kind, v_period, p_reference_id, coalesce(p_metadata, '{}'::jsonb));
  return jsonb_build_object('family', p_kind, 'used', v_used + 1, 'limit', v_limit,
    'remaining', v_limit - v_used - 1, 'plan', v_plan.plan_key);
end $$;
revoke all on function public.reelora_consume_quota(text,uuid,jsonb) from public, anon;
grant execute on function public.reelora_consume_quota(text,uuid,jsonb) to authenticated, service_role;

-- 4. Quotas côté client : refus explicite, jamais un plan gratuit ----------------
create or replace function public.studio_runtime_quotas()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
        v_plan text;
        v_period text := to_char((now() at time zone 'UTC'), 'YYYY-MM');
begin
  perform ugc_private.reelora_assert_active();
  select p.plan_key into v_plan
    from saas_ugc.ugc_subscriptions s
    join saas_ugc.ugc_plans p on p.plan_key = s.plan_key and p.active and p.plan_key <> 'free'
   where s.user_id = uid and s.status = 'active';
  if v_plan is null then raise exception 'subscription_required'; end if;
  return jsonb_build_object('plan', v_plan, 'period', v_period, 'items', coalesce((
    select jsonb_agg(jsonb_build_object(
      'family', f.family, 'display_name', f.display_name, 'generator', f.generator,
      'limit', q.monthly_limit, 'used', coalesce(u.used, 0),
      'remaining', case when q.monthly_limit is null then null else greatest(q.monthly_limit - coalesce(u.used, 0), 0) end,
      'policy', case when q.family is null then 'missing'
                     when not q.approved then 'pending_approval'
                     when not q.enabled then 'disabled'
                     else 'active' end)
      order by f.family)
    from saas_ugc.studio_quota_families f
    left join saas_ugc.studio_plan_quotas q on q.plan_key = v_plan and q.family = f.family
    left join (select event_kind, sum(quantity) as used from saas_ugc.ugc_usage_events
                where user_id = uid and period_key = v_period group by event_kind) u on u.event_kind = f.family
    where f.active), '[]'::jsonb));
end $$;
revoke all on function public.studio_runtime_quotas() from public, anon;
grant execute on function public.studio_runtime_quotas() to authenticated, service_role;

-- 5. Accès Studio : abonnement payant actif uniquement ---------------------------
-- Le plan gratuit est désactivé et exclu explicitement, même si une souscription
-- `free` historique subsiste (créée par le bootstrap).
create or replace function public.studio_runtime_access()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); ws uuid; v_plan text;
begin
  perform ugc_private.reelora_assert_active();
  select p.plan_key into v_plan
    from saas_ugc.ugc_subscriptions s
    join saas_ugc.ugc_plans p on p.plan_key = s.plan_key and p.active and p.plan_key <> 'free'
   where s.user_id = uid and s.status = 'active';
  if v_plan is null then raise exception 'subscription_required'; end if;
  ws := saas_ugc.ugc_ensure_my_workspace();
  return jsonb_build_object(
    'user_id', uid,
    'workspace_id', ws,
    'credits', coalesce((select available_balance from saas_ugc.ugc_wallets where user_id = uid), 0),
    'plan', v_plan
  );
end $$;
revoke all on function public.studio_runtime_access() from public, anon;
grant execute on function public.studio_runtime_access() to authenticated, service_role;

-- 6. Matrice : seuls les plans payants actifs ------------------------------------
create or replace function public.studio_apply_plan_policy(p_plan_key text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_models integer := 0;
begin
  perform ugc_private.reelora_assert_admin();
  if p_plan_key is not null and not exists (
    select 1 from saas_ugc.ugc_plans where plan_key = p_plan_key and active and plan_key <> 'free'
  ) then raise exception 'invalid_plan'; end if;
  with desired as (
    select c.model_id,
           coalesce(array_agg(pf.plan_key order by pf.plan_key)
                    filter (where pf.allowed and pf.approved), '{}') as plans
      from saas_ugc.studio_runtime_configs c
      join saas_ugc.studio_plan_families pf on pf.family = c.quota_kind
      join saas_ugc.ugc_plans p on p.plan_key = pf.plan_key and p.active and p.plan_key <> 'free'
     where c.plans_source = 'policy'
     group by c.model_id
  ), updated as (
    update saas_ugc.studio_runtime_configs c
       set allowed_plans = d.plans, updated_at = now()
      from desired d
     where c.model_id = d.model_id and c.allowed_plans is distinct from d.plans
     returning 1
  ) select count(*) into v_models from updated;
  return jsonb_build_object('models_updated', v_models, 'activated', false, 'verification_touched', false);
end $$;
revoke all on function public.studio_apply_plan_policy(text) from public, anon;
grant execute on function public.studio_apply_plan_policy(text) to authenticated, service_role;

-- 7. Droits dérivés des quotas DÉJÀ approuvés ------------------------------------
-- Aucune valeur commerciale n'est inventée : un droit n'est approuvé que si le
-- quota correspondant existe déjà et est approuvé pour ce plan payant.
update saas_ugc.studio_plan_families pf
   set allowed = true, approved = true, updated_at = now()
  from saas_ugc.studio_plan_quotas q
  join saas_ugc.ugc_plans p on p.plan_key = q.plan_key and p.active and p.plan_key <> 'free'
 where pf.plan_key = q.plan_key
   and pf.family = q.family
   and q.approved and q.enabled and q.monthly_limit > 0;

-- 8. Préparation de `allowed_plans` sur les configurations existantes ------------
-- Même règle que la RPC d'administration : source `policy` uniquement, aucune
-- activation, aucune validation touchée, aucune révision incrémentée.
with desired as (
  select c.model_id,
         coalesce(array_agg(pf.plan_key order by pf.plan_key)
                  filter (where pf.allowed and pf.approved), '{}') as plans
    from saas_ugc.studio_runtime_configs c
    join saas_ugc.studio_plan_families pf on pf.family = c.quota_kind
    join saas_ugc.ugc_plans p on p.plan_key = pf.plan_key and p.active and p.plan_key <> 'free'
   where c.plans_source = 'policy'
   group by c.model_id
)
update saas_ugc.studio_runtime_configs c
   set allowed_plans = d.plans, updated_at = now()
  from desired d
 where c.model_id = d.model_id and c.allowed_plans is distinct from d.plans;

notify pgrst, 'reload schema';
