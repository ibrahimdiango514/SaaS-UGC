-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-generation n°3).
-- Source des coûts : réponses `estimate-cost` pg_net ids 148047–148058. Six modèles ont
-- une configuration déclarée au-dessus du plafond historique : plafond relevé au
-- maximum mesuré, crédits alignés sur le minimum mesuré, aucun statut modifié.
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
  ('gpt4o-text-to-image', 0.04::numeric, 0.06::numeric),
  ('hidream-i1-dev', 0.02, 0.08),
  ('hidream-i1-fast', 0.008, 0.032),
  ('hidream-i1-full', 0.04, 0.16),
  ('ideogram-v3-t2i', 0.05, 0.2),
  ('kling-4.0-text-to-image', 0.063, 0.63)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
