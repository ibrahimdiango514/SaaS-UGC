-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve text-assistant n°2).
-- Les coûts mesurés ci-dessous dépassent les plafonds historiques ; les plafonds sont
-- relevés au maximum mesuré et les crédits alignés sur le minimum mesuré. Aucun statut
-- n'est modifié : les modèles restent non vérifiés et leurs devis commerciaux refusés.
update saas_ugc.studio_runtime_configs c
set max_cost_usd = 1.5,
    credits = ugc_private.studio_credits_for_margin(1.5),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 1.5,
      'max_cost_usd', 1.5,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'people-rank-decision-makers'
  and c.max_cost_usd < 1.5;

update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.1,
    credits = ugc_private.studio_credits_for_margin(0.02),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.02,
      'max_cost_usd', 0.1,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'research-web-answer'
  and c.max_cost_usd < 0.1;

update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.88,
    credits = ugc_private.studio_credits_for_margin(0.88),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.88,
      'max_cost_usd', 0.88,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seo-ai-mentions'
  and c.max_cost_usd < 0.88;

update saas_ugc.studio_runtime_configs c
set max_cost_usd = 0.08,
    credits = ugc_private.studio_credits_for_margin(0.08),
    credit_pricing = jsonb_build_object(
      'source', 'estimate_cost_2026-12-30',
      'min_cost_usd', 0.08,
      'max_cost_usd', 0.08,
      'measured_at', now())
from saas_ugc.studio_ai_models m
where c.model_id = m.id
  and m.provider_model_id = 'seo-ai-mentions-metrics'
  and c.max_cost_usd < 0.08;
