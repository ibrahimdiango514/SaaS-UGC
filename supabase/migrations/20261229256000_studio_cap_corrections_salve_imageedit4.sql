-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-editing n°4).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151605–151616, variantes
-- relues. Trois modèles corrigés ci-dessous : plafond relevé au maximum mesuré,
-- crédits statiques alignés sur le minimum mesuré, aucun statut modifié ; débit
-- dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   Directs OK : image-effects, kling-4.0-image-edit, kling-o1-edit-image,
--   mai-image-2.7-flash-image-edit, mai-image-2.7-image-edit, midjourney-blend,
--   midjourney-edit, midjourney-inpaint, midjourney-pan.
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
  ('ideogram-character', 0.15::numeric, 0.6::numeric),
  ('ideogram-v3-reframe', 0.05, 0.2),
  ('kling-4.0-long-image', 0.282, 0.862)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
