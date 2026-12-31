-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-generation n°2).
-- Source des coûts : réponses `estimate-cost` pg_net ids 148021–148032 (matrice +
-- variantes déclarées). Huit modèles ont au moins une configuration déclarée
-- au-dessus du plafond historique (souvent égal au minimum) : plafond relevé au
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
  ('flux-2-klein-9b-turbo', 0.0104::numeric, 0.0104::numeric),
  ('flux-dev', 0.015, 0.06),
  ('flux-kontext-dev-t2i', 0.02, 0.08),
  ('flux-krea-dev', 0.015, 0.06),
  ('flux-schnell', 0.003, 0.012),
  ('google-imagen4', 0.04, 0.16),
  ('google-imagen4-fast', 0.02, 0.08),
  ('gpt-image-1.5', 0.014, 0.217)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
