-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-editing n°2).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151418–151429, variantes
-- relues. Onze modèles directs OK ; un seul corrigé ci-dessous : plafond relevé
-- au maximum mesuré, crédits statiques alignés sur le minimum mesuré, aucun
-- statut modifié ; débit dynamique inchangé (marge 50 % sur le coût estimé).
update saas_ugc.studio_runtime_configs c
set max_cost_usd = v.max_cost,
    credits = ugc_private.studio_credits_for_margin(v.min_cost),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', v.min_cost,
      'max_cost_usd', v.max_cost,
      'measured_at', now())
from saas_ugc.studio_ai_models m
join (values
  ('flux-2-klein-4b-turbo-edit', 0.0104::numeric, 0.0104::numeric)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
