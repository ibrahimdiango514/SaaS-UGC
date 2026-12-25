-- SORAHNEX Studio — correctif : le compte gratuit interne n'est pas un abonnement commercial.
-- Le déclencheur de neutralisation des abonnements bloquait la création du compte
-- `free` par `reelora_bootstrap` et verrouillait les comptes existants dont la
-- ligne interne avait été annulée. Les offres payantes restent inactives.
--
-- Aucune offre d'abonnement n'est réactivée : `ugc_plans` reste intégralement
-- inactif et `studio_billing_mode` reste `credits`. Seule la ligne interne
-- `free`, qui porte l'état du compte, peut être active.
--
-- Additif et rejouable.

begin;

create or replace function ugc_private.ugc_subscription_offer_guard()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.status = 'active' and new.plan_key is distinct from 'free' then
    if not exists (
      select 1 from saas_ugc.ugc_plans p
       where p.plan_key = new.plan_key and p.active
    ) then
      raise exception 'subscription_offer_disabled';
    end if;
  end if;
  return new;
end $$;

revoke all on function ugc_private.ugc_subscription_offer_guard() from public, anon, authenticated;

-- Rétablit uniquement les lignes annulées par la migration du 25/12/2026 18:52:58 UTC.
update saas_ugc.ugc_subscriptions
   set status = 'active', updated_at = now()
 where plan_key = 'free'
   and status = 'cancelled'
   and updated_at = '2026-12-25 18:52:58.411899+00'::timestamptz;

commit;
