-- SORAHNEX Studio — audit d'activation du moteur unique (LECTURE SEULE)
--
-- Ce fichier ne modifie RIEN : uniquement des SELECT. Il sert à décider, modèle
-- par modèle, ce qui peut être ouvert sans activer aveuglément les 858
-- configurations. À exécuter dans l'éditeur SQL (rôle postgres) avant toute
-- migration d'activation.
--
-- Les conditions reproduisent celles du serveur (`studio-runtime/core.ts`,
-- `assessment()` et `studio_runtime_start`) : un modèle n'est activable que si
-- TOUTES les colonnes de la dernière requête valent vrai. L'activation reste un
-- acte séparé, autorisé, et journalisé.
--
-- NOTE : `ugc_private.studio_spec_hash` n'est PAS exécutable par le rôle de
-- l'éditeur SQL en lecture seule (permission denied). Les requêtes ci-dessous
-- n'en dépendent donc pas ; l'égalité d'empreinte (verified_hash) se vérifie
-- avec le rôle postgres, ou via la fonction serveur `studio_runtime_model`.

-- 1. Répartition des configurations et des verrous.
with assessed as (
  select
    m.id,
    m.provider_model_id,
    m.category,
    c.credits,
    c.max_cost_usd,
    c.enabled,
    c.verified_at,
    c.verified_hash is not null as hash_ok,
    c.adapter = 'muapi_prediction_v1' as adapter_ok,
    c.estimate_path ~ '^/api/v1/models/[A-Za-z0-9._~-]{1,160}/estimate-cost$' as estimate_ok,
    c.quota_kind is not null and c.quota_kind <> '' as quota_ok,
    coalesce(array_length(c.allowed_plans, 1), 0) > 0 as plans_ok,
    m.account_access = 'available' as access_ok,
    m.public_catalog_present and m.provider_enabled is true and m.coming_soon is not true as provider_ok,
    (c.credits is null or c.credits <= 0) as credit_missing
  from saas_ugc.studio_ai_models m
  join saas_ugc.studio_runtime_configs c on c.model_id = m.id
  where m.provider_key = 'muapi'
)
select
  count(*) as configurations,
  count(*) filter (where enabled) as actives,
  count(*) filter (where verified_at is not null) as verifiees,
  count(*) filter (where hash_ok) as empreinte_presente,
  count(*) filter (where credit_missing) as sans_credit,
  count(*) filter (where plans_ok) as avec_plan_autorise,
  count(*) filter (where not provider_ok) as fournisseur_non_disponible,
  count(*) filter (where not access_ok) as acces_non_confirme
from assessed;

-- 2. Modèles techniquement prêts mais désactivés (candidats à une activation
--    contrôlée, après revue de leur catégorie et de leur coût).
with assessed as (
  select
    m.provider_model_id, m.category, c.credits, c.max_cost_usd, c.enabled,
    c.verified_at, c.verified_hash is not null as hash_ok,
    c.adapter = 'muapi_prediction_v1' as adapter_ok,
    c.estimate_path ~ '^/api/v1/models/[A-Za-z0-9._~-]{1,160}/estimate-cost$' as estimate_ok,
    c.quota_kind is not null and c.quota_kind <> '' as quota_ok,
    coalesce(array_length(c.allowed_plans, 1), 0) > 0 as plans_ok,
    m.account_access = 'available' as access_ok,
    m.public_catalog_present and m.provider_enabled is true and m.coming_soon is not true as provider_ok
  from saas_ugc.studio_ai_models m
  join saas_ugc.studio_runtime_configs c on c.model_id = m.id
  where m.provider_key = 'muapi'
)
select provider_model_id, category, credits, max_cost_usd
from assessed
where hash_ok and adapter_ok and estimate_ok and quota_ok and plans_ok
  and access_ok and provider_ok and not enabled
order by category, credits
limit 100;

-- 3. Pourquoi les autres sont bloqués (une ligne par cause dominante).
with assessed as (
  select
    m.provider_model_id,
    case
      when c.credits is null or c.credits <= 0 then 'PRICING_REQUIRED'
      when c.verified_at is null then 'PAID_VALIDATION_PENDING'
      when c.verified_hash is null then 'VERIFIED_HASH_STALE'
      when c.adapter <> 'muapi_prediction_v1' then 'ADAPTER_UNVERIFIED'
      when c.estimate_path is null then 'ESTIMATE_ENDPOINT_UNVERIFIED'
      when c.quota_kind is null then 'QUOTA_POLICY_MISSING'
      when coalesce(array_length(c.allowed_plans, 1), 0) = 0 then 'PLAN_UNAVAILABLE'
      when m.account_access <> 'available' then 'ACCESS_UNCONFIRMED'
      when not (m.public_catalog_present and m.provider_enabled is true and m.coming_soon is not true) then 'PROVIDER_UNAVAILABLE'
      when not c.enabled then 'ADMIN_DISABLED'
      else 'READY'
    end as cause
  from saas_ugc.studio_ai_models m
  join saas_ugc.studio_runtime_configs c on c.model_id = m.id
  where m.provider_key = 'muapi'
)
select cause, count(*) from assessed group by cause order by count(*) desc;

-- 4. Limites globales (à décider avant activation).
select * from saas_ugc.studio_runtime_limits;

-- 5. Droit par abonnement : `allowed_plans` est vide sur toutes les
--    configurations en production, ce qui suffit à refuser `studio_runtime_start`
--    (`not ((ctx->>'plan') = any(c.allowed_plans))`). Aucune activation n'est
--    possible avant d'avoir arrêté cette liste par plan.
select p.plan_key, count(c.model_id) filter (where c.allowed_plans @> array[p.plan_key]) as modeles_autorises
from saas_ugc.ugc_plans p
left join saas_ugc.studio_runtime_configs c on true
group by p.plan_key
order by p.plan_key;
