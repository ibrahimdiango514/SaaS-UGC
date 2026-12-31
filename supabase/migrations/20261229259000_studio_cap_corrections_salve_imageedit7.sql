-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-editing n°7).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151680–151691, variantes
-- relues. Deux modèles corrigés ci-dessous : plafond relevé au maximum mesuré,
-- crédits statiques alignés sur le minimum mesuré, aucun statut modifié ; débit
-- dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   Directs OK : qwen-image-edit-plus, qwen-text-to-image-2512,
--   qwen2-1-image-to-image, qwen3-image-to-image, qwen3-pro-image-to-image,
--   seedream-5.0-flash-edit, seedream-5.0-flash-layerize, seedream-5.5-edit,
--   seedream-5.5-layer, seedvr2-image-upscale.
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
  ('topaz-upscale-image-creative', 0.34::numeric, 0.34::numeric),
  ('topaz-upscale-image-generative', 0.11, 0.22)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
