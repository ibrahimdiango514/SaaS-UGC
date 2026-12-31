-- Corrections de plafonds sur mesures (audit devis gratuit, 30 déc. 2026, salve image-editing n°6).
-- Source des coûts : réponses `estimate-cost` pg_net ids 151658–151669, variantes
-- relues. Un modèle corrigé ci-dessous : plafond relevé au maximum mesuré,
-- crédits statiques alignés sur le minimum mesuré, aucun statut modifié ; débit
-- dynamique inchangé (marge 50 % sur le coût estimé, vérifié au max).
--   Directs OK : nano-banana-3-layer-decomposition, nano-banana-3-segment,
--   nano-banana-3-upscale, nano-banana-edit, nano-banana-effects,
--   nano-banana-pro-edit, portrait-stylist, qwen-image-2.0-edit,
--   qwen-image-2.0-pro-edit, qwen-image-edit, qwen-image-edit-2511.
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
  ('photo-pack', 0.15::numeric, 0.6::numeric)
) as v(provider_model_id, min_cost, max_cost) on v.provider_model_id = m.provider_model_id
where c.model_id = m.id
  and c.max_cost_usd < v.max_cost;
